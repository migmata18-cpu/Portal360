-- =====================================================================
-- Portal360 | Fase 4: restaurar los DATOS del respaldo previo a la migración 10
-- Funciona con las dos estructuras posibles:
--   * fase 3 (después de 2_revertir.sql), o
--   * fase 4 (si se decide conservar la migración y solo devolver los datos).
-- En la fase 4 la columna empleados.acceso_activo no está en el respaldo: se conserva su valor
-- actual (las fichas que se vuelvan a insertar quedan con acceso activo, el valor por defecto).
-- En la fase 4 la separación estricta es obligatoria: configuracion.separacion_estricta sigue en true.
-- Las tablas que no existían en el respaldo (invitaciones, cambios_acceso) no se tocan, salvo las
-- filas que apunten a fichas creadas después del respaldo (que se borran junto con esas fichas).
--
-- Qué hace, en UNA transacción (si algo falla, no cambia nada):
--   1. Desactiva temporalmente los triggers de la aplicación (historial, auditoría…).
--   2. Devuelve las filas modificadas a sus valores del respaldo (solo las columnas comunes).
--   3. Borra las filas CREADAS después del respaldo y reinserta las que falten.
--   4. Reactiva los triggers y comprueba que cada tabla es igual al respaldo (columnas comunes)
--      y que queda al menos una persona de RR. HH. que puede entrar.
-- No toca `auth` (cuentas), Storage, ni la estructura. No borra ningún respaldo.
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
  v_fase4 boolean := to_regclass('public.invitaciones') is not null;
begin
  if not exists (select 1 from pg_namespace where nspname = 'respaldo_fase4') then
    raise exception 'No hay respaldo (esquema respaldo_fase4). No se restauró nada.';
  end if;
  for t in select tabla from respaldo_fase4._tablas loop
    if to_regclass(format('public.%I', t.tabla)) is null then
      raise exception 'La tabla % del respaldo ya no existe en public. No se restauró nada.', t.tabla;
    end if;
  end loop;

  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' loop
    execute format('alter table public.%I disable trigger user', t.relname);
  end loop;

  -- Filas de la fase 4 que apuntan a fichas creadas después del respaldo.
  if v_fase4 then
    delete from public.invitaciones i where not exists (select 1 from respaldo_fase4.empleados b where b.id = i.empleado_id)
      or not exists (select 1 from respaldo_fase4.empleados b where b.id = i.enviada_por);
    delete from public.cambios_acceso x where not exists (select 1 from respaldo_fase4.empleados b where b.id = x.empleado_id)
      or not exists (select 1 from respaldo_fase4.empleados b where b.id = x.actor_id);
  end if;

  -- 1) Filas existentes con valores distintos (columnas comunes al respaldo y a la tabla actual).
  for t in select c.oid, c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
           join respaldo_fase4._tablas r on r.tabla = c.relname where s.nspname = 'public' and c.relkind = 'r' order by c.relname loop
    select array_agg(a.attname::text order by a.attnum) into v_pk
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
    where i.indrelid = t.oid and i.indisprimary;
    if v_pk is null then raise exception 'La tabla % no tiene clave primaria.', t.relname; end if;
    select array_agg(a.attname::text order by a.attnum) into v_cols
    from pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attname <> all (v_pk)
      and exists (select 1 from information_schema.columns ic where ic.table_schema = 'respaldo_fase4' and ic.table_name = t.relname and ic.column_name = a.attname)
      and not (v_fase4 and t.relname = 'configuracion' and a.attname = 'separacion_estricta');
    select string_agg(format('t.%1$I = b.%1$I', k), ' and ') into v_join from unnest(v_pk) k;
    if v_cols is not null then
      execute format('update public.%I t set (%s) = row(%s) from respaldo_fase4.%I b where %s and jsonb_build_array(%s) is distinct from jsonb_build_array(%s)',
        t.relname,
        (select string_agg(format('%I', c), ', ') from unnest(v_cols) c),
        (select string_agg(format('b.%I', c), ', ') from unnest(v_cols) c),
        t.relname, v_join,
        (select string_agg(format('t.%I', c), ', ') from unnest(v_cols) c),
        (select string_agg(format('b.%I', c), ', ') from unnest(v_cols) c));
    end if;
  end loop;

  -- 2) Filas nuevas: se borran (varias pasadas para respetar las relaciones).
  select array_agg(tabla order by tabla) into v_pendientes from respaldo_fase4._tablas;
  for v_pasada in 1..60 loop
    v_siguiente := '{}';
    foreach v_tabla in array v_pendientes loop
      select string_agg(format('t.%1$I = b.%1$I', a.attname), ' and ') into v_join
      from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
      where i.indrelid = format('public.%I', v_tabla)::regclass and i.indisprimary;
      begin
        execute format('delete from public.%I t where not exists (select 1 from respaldo_fase4.%I b where %s)', v_tabla, v_tabla, v_join);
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

  -- 3) Filas que faltan: se vuelven a insertar (columnas comunes).
  select array_agg(tabla order by tabla) into v_pendientes from respaldo_fase4._tablas;
  for v_pasada in 1..60 loop
    v_siguiente := '{}';
    foreach v_tabla in array v_pendientes loop
      select string_agg(format('t.%1$I = b.%1$I', a.attname), ' and ') into v_join
      from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
      where i.indrelid = format('public.%I', v_tabla)::regclass and i.indisprimary;
      select array_agg(a.attname::text order by a.attnum) into v_ins
      from pg_attribute a where a.attrelid = format('public.%I', v_tabla)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
        and exists (select 1 from information_schema.columns ic where ic.table_schema = 'respaldo_fase4' and ic.table_name = v_tabla and ic.column_name = a.attname)
        and not (v_fase4 and v_tabla = 'configuracion' and a.attname = 'separacion_estricta');
      begin
        execute format('insert into public.%I (%s) overriding system value select %s from respaldo_fase4.%I b where not exists (select 1 from public.%I t where %s)',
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

  -- 4) Comprobaciones: tablas iguales al respaldo (columnas comunes) y RR. HH. con acceso.
  for t in select tabla from respaldo_fase4._tablas loop
    select string_agg(format('%I', a.attname), ', ' order by a.attnum) into v_join
    from pg_attribute a where a.attrelid = format('public.%I', t.tabla)::regclass and a.attnum > 0 and not a.attisdropped
      and exists (select 1 from information_schema.columns ic where ic.table_schema = 'respaldo_fase4' and ic.table_name = t.tabla and ic.column_name = a.attname)
      and not (v_fase4 and t.tabla = 'configuracion' and a.attname = 'separacion_estricta');
    execute format('select count(*) from ((select jsonb_build_array(%2$s) from public.%1$I except all select jsonb_build_array(%2$s) from respaldo_fase4.%1$I)
      union all (select jsonb_build_array(%2$s) from respaldo_fase4.%1$I except all select jsonb_build_array(%2$s) from public.%1$I)) x', t.tabla, v_join) into v_filas;
    if v_filas > 0 then raise exception 'La tabla % no quedó igual al respaldo (% diferencias). No se restauró nada.', t.tabla, v_filas; end if;
  end loop;
  if v_fase4 then
    execute $q$select count(*) from public.empleados where rol = 'admin' and activo and acceso_activo and auth_user_id is not null$q$ into v_filas;
  else
    select count(*) into v_filas from public.empleados where rol = 'admin' and activo and auth_user_id is not null;
  end if;
  if v_filas = 0 then raise exception 'Tras restaurar no quedaría ninguna persona de RR. HH. que pueda entrar. No se restauró nada.'; end if;
end $$;

commit;

-- Resultado: una fila por tabla del respaldo (todas deben decir «Igual al respaldo»).
select r.tabla, r.filas as filas_en_respaldo, 'Igual al respaldo' as estado from respaldo_fase4._tablas r order by r.tabla;
