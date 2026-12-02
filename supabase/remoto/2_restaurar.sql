-- =====================================================================
-- Portal360 | Pruebas reales, paso 3: restaurar los datos de demostración
-- Ejecutar en el SQL Editor DESPUÉS de las pruebas. Requiere el respaldo de `1_respaldo.sql`.
--
-- Qué hace, en UNA transacción (si algo falla, no cambia nada):
--   1. Desactiva temporalmente los triggers de la aplicación (historial de solo inserción,
--      auditoría…) para poder devolver las filas a su estado anterior sin generar historial nuevo.
--   2. Devuelve las filas modificadas a sus valores del respaldo.
--   3. Borra solo las filas CREADAS después del respaldo (solicitudes de prueba, eventos, auditoría…).
--   4. Vuelve a insertar filas que se hubieran borrado (no se espera ninguna).
--   5. Reactiva los triggers y comprueba que cada tabla es idéntica al respaldo.
-- No toca `auth` (cuentas) ni las políticas, funciones o estructura. No borra el respaldo.
--
-- Supabase mostrará el aviso de «operaciones destructivas» porque hay `delete`: solo afecta a
-- filas que NO existían en el respaldo.
-- =====================================================================
begin;

do $$
declare
  t record;
  v_pk text[];
  v_cols text[];
  v_ins text[];
  v_join text;
  v_pendientes text[];
  v_siguiente text[];
  v_tabla text;
  v_pasada integer;
  v_filas integer;
begin
  if not exists (select 1 from pg_namespace where nspname = 'respaldo_pruebas') then
    raise exception 'No hay respaldo (esquema respaldo_pruebas). No se restauró nada.';
  end if;

  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' loop
    if to_regclass(format('respaldo_pruebas.%I', t.relname)) is null then
      raise exception 'Falta el respaldo de la tabla %. No se restauró nada.', t.relname;
    end if;
    execute format('alter table public.%I disable trigger user', t.relname);
  end loop;

  -- 1) Filas existentes con valores distintos: se devuelven a los del respaldo.
  for t in
    select c.oid, c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind = 'r' order by c.relname
  loop
    select array_agg(a.attname::text order by a.attnum) into v_pk
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
    where i.indrelid = t.oid and i.indisprimary;
    if v_pk is null then raise exception 'La tabla % no tiene clave primaria.', t.relname; end if;
    select array_agg(a.attname::text order by a.attnum) into v_cols
    from pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attname <> all (v_pk);
    select string_agg(format('t.%1$I = b.%1$I', k), ' and ') into v_join from unnest(v_pk) k;
    if v_cols is not null then
      execute format('update public.%I t set (%s) = row(%s) from respaldo_pruebas.%I b where %s and to_jsonb(t) is distinct from to_jsonb(b)',
        t.relname,
        (select string_agg(format('%I', c), ', ') from unnest(v_cols) c),
        (select string_agg(format('b.%I', c), ', ') from unnest(v_cols) c),
        t.relname, v_join);
    end if;
  end loop;

  -- 2) Filas nuevas: se borran. Varias pasadas para respetar las relaciones (primero las hijas).
  select array_agg(c.relname::text order by c.relname) into v_pendientes
  from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r';
  for v_pasada in 1..60 loop
    v_siguiente := '{}';
    foreach v_tabla in array v_pendientes loop
      select string_agg(format('t.%1$I = b.%1$I', a.attname), ' and ') into v_join
      from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
      where i.indrelid = format('public.%I', v_tabla)::regclass and i.indisprimary;
      begin
        execute format('delete from public.%I t where not exists (select 1 from respaldo_pruebas.%I b where %s)', v_tabla, v_tabla, v_join);
      exception when foreign_key_violation then
        v_siguiente := v_siguiente || v_tabla;
      end;
    end loop;
    v_pendientes := v_siguiente;
    exit when cardinality(v_pendientes) = 0;
  end loop;
  if cardinality(v_pendientes) > 0 then
    raise exception 'No se pudieron borrar las filas nuevas de: %. No se restauró nada.', array_to_string(v_pendientes, ', ');
  end if;

  -- 3) Filas que faltan (borradas durante las pruebas): se vuelven a insertar.
  select array_agg(c.relname::text order by c.relname) into v_pendientes
  from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r';
  for v_pasada in 1..60 loop
    v_siguiente := '{}';
    foreach v_tabla in array v_pendientes loop
      select string_agg(format('t.%1$I = b.%1$I', a.attname), ' and ') into v_join
      from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
      where i.indrelid = format('public.%I', v_tabla)::regclass and i.indisprimary;
      select array_agg(a.attname::text order by a.attnum) into v_ins
      from pg_attribute a where a.attrelid = format('public.%I', v_tabla)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
      begin
        execute format('insert into public.%I (%s) overriding system value select %s from respaldo_pruebas.%I b where not exists (select 1 from public.%I t where %s)',
          v_tabla,
          (select string_agg(format('%I', c), ', ') from unnest(v_ins) c),
          (select string_agg(format('b.%I', c), ', ') from unnest(v_ins) c),
          v_tabla, v_tabla, v_join);
      exception when foreign_key_violation then
        v_siguiente := v_siguiente || v_tabla;
      end;
    end loop;
    v_pendientes := v_siguiente;
    exit when cardinality(v_pendientes) = 0;
  end loop;
  if cardinality(v_pendientes) > 0 then
    raise exception 'No se pudieron reinsertar filas de: %. No se restauró nada.', array_to_string(v_pendientes, ', ');
  end if;

  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' loop
    execute format('alter table public.%I enable trigger user', t.relname);
  end loop;

  -- 4) Comprobación: si alguna tabla no quedó idéntica al respaldo, se deshace todo.
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' loop
    execute format('select count(*) from ((select to_jsonb(a) from public.%1$I a except all select to_jsonb(b) from respaldo_pruebas.%1$I b)
      union all (select to_jsonb(b) from respaldo_pruebas.%1$I b except all select to_jsonb(a) from public.%1$I a)) x', t.relname) into v_filas;
    if v_filas > 0 then raise exception 'La tabla % no quedó igual al respaldo (% diferencias). No se restauró nada.', t.relname, v_filas; end if;
  end loop;
end $$;

commit;

-- Resultado: una fila por tabla (todas deben decir «Igual al respaldo») y, al final, los archivos
-- subidos a Storage durante las pruebas, que se borran a mano desde el panel (ver PRUEBAS_REALES.md).
select tabla, estado from (
  select 1 as orden, c.relname::text as tabla,
    case when (xpath('/row/n/text()', query_to_xml(format(
      'select count(*) as n from ((select to_jsonb(a) from public.%1$I a except all select to_jsonb(b) from respaldo_pruebas.%1$I b) union all (select to_jsonb(b) from respaldo_pruebas.%1$I b except all select to_jsonb(a) from public.%1$I a)) x',
      c.relname), false, true, '')))[1]::text::integer = 0 then 'Igual al respaldo' else 'DIFERENTE' end as estado
  from pg_class c join pg_namespace s on s.oid = c.relnamespace
  where s.nspname = 'public' and c.relkind = 'r'
  union all
  select 2, 'Storage: ' || o.bucket_id || '/' || o.name, 'Archivo de prueba: bórralo desde Storage'
  from storage.objects o
  where o.created_at > (select creado_en from respaldo_pruebas._info)
    and o.bucket_id in ('soportes-permisos', 'evidencias-induccion', 'evidencias-desempeno', 'documentos-reconocimientos')
) r
order by orden, tabla;
