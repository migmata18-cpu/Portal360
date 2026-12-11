-- =====================================================================
-- Portal360 | Fase 4, paso previo: respaldo de estructura y datos ANTES de 10_fase4_acceso.sql
-- Ejecutar en el SQL Editor de Supabase, una sola vez, justo antes de la migración 10.
--
-- * Solo LEE: copia al esquema nuevo `respaldo_fase4` las 52 tablas de la aplicación y una
--   «fotografía» de la estructura (funciones, políticas, triggers, columnas, restricciones,
--   índices, tipos y permisos). No modifica public, auth ni storage.
-- * No toca el respaldo anterior (`respaldo_pruebas`): usa otro esquema y nunca lo borra.
-- * El esquema no está expuesto en la API ni tiene permisos para anon ni authenticated.
-- * Si ya existe `respaldo_fase4`, o si la migración 10 ya está aplicada, se detiene sin cambiar nada.
-- * Incluye una copia de solo referencia de las cuentas de Auth (id, correo y fechas; sin
--   contraseñas): sirve para comprobar vínculos, no para restaurar Auth.
-- Después: 10_fase4_acceso.sql y 11_verificacion_fase4.sql. Para volver atrás: 2_revertir.sql
-- (estructura) y 3_restaurar_datos.sql (datos). Ver docs/respaldo-fase4.md.
-- =====================================================================
begin;

do $$
declare
  t record;
  n integer;
begin
  if exists (select 1 from pg_namespace where nspname = 'respaldo_fase4') then
    raise exception 'Ya existe un respaldo de la fase 4 (esquema respaldo_fase4). No se sobrescribe.';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'empleados' and column_name = 'acceso_activo') then
    raise exception 'La migración 10 ya está aplicada: este respaldo debe hacerse ANTES. No se creó nada.';
  end if;
  if (select count(*) from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r') <> 52 then
    raise exception 'Se esperaban las 52 tablas de Portal360 en public. Revisa el proyecto antes de continuar.';
  end if;

  create schema respaldo_fase4;
  revoke all on schema respaldo_fase4 from public;
  execute 'revoke all on schema respaldo_fase4 from anon, authenticated';

  -- 1. Datos: las 52 tablas, tal como están.
  create table respaldo_fase4._tablas (tabla text primary key, filas integer not null);
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' order by c.relname loop
    execute format('create table respaldo_fase4.%I as select * from public.%I', t.relname, t.relname);
    execute format('select count(*) from respaldo_fase4.%I', t.relname) into n;
    insert into respaldo_fase4._tablas values (t.relname, n);
  end loop;

  -- 2. Cuentas de Auth (solo referencia; nunca se restauran desde aquí).
  create table respaldo_fase4._auth_usuarios as
    select id, email, email_confirmed_at, last_sign_in_at, banned_until from auth.users;

  -- 3. Estructura: lo necesario para comprobar que una reversión deja todo como estaba.
  create table respaldo_fase4._estructura (tipo text not null, nombre text not null, definicion text);
  insert into respaldo_fase4._estructura
  select 'funcion', n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         pg_get_functiondef(p.oid) || coalesce(' ACL ' || p.proacl::text, '')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'privado') and p.prokind in ('f', 'p')
  union all
  select 'politica', schemaname || '.' || tablename || '.' || policyname,
         concat_ws(' | ', permissive, roles::text, cmd, qual, with_check)
  from pg_policies where schemaname in ('public', 'storage')
  union all
  select 'trigger', c.oid::regclass::text || '.' || tg.tgname, pg_get_triggerdef(tg.oid) || ' ' || tg.tgenabled::text
  from pg_trigger tg join pg_class c on c.oid = tg.tgrelid join pg_namespace s on s.oid = c.relnamespace
  where not tg.tgisinternal and (s.nspname = 'public' or (s.nspname = 'auth' and tg.tgname like 'portal360%'))
  union all
  select 'columna', table_name || '.' || column_name, concat_ws(' | ', data_type, udt_name, is_nullable, column_default)
  from information_schema.columns where table_schema = 'public'
  union all
  select 'restriccion', c.conrelid::regclass::text || '.' || c.conname, pg_get_constraintdef(c.oid)
  from pg_constraint c join pg_namespace s on s.oid = c.connamespace where s.nspname = 'public'
  union all
  select 'indice', schemaname || '.' || indexname, indexdef from pg_indexes where schemaname = 'public'
  union all
  select 'tipo', n.nspname || '.' || ty.typname, (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = ty.oid)
  from pg_type ty join pg_namespace n on n.oid = ty.typnamespace where n.nspname = 'public' and ty.typtype = 'e'
  union all
  select 'permisos_tabla', c.relname, c.relacl::text
  from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
  union all
  select 'rls', c.relname, c.relrowsecurity::text || ',' || c.relforcerowsecurity::text
  from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r';

  create table respaldo_fase4._info as select now() as creado_en, (select count(*) from respaldo_fase4._tablas)::int as tablas,
    (select count(*) from respaldo_fase4._estructura)::int as objetos_estructura;

  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'respaldo_fase4' and c.relkind = 'r' loop
    execute format('revoke all on respaldo_fase4.%I from public, anon, authenticated', t.relname);
  end loop;
end $$;

commit;

-- Resultado: 52 tablas con su número de filas, y el total de objetos de estructura guardados.
select 'Respaldo del ' || to_char((select creado_en from respaldo_fase4._info) at time zone 'America/Caracas', 'DD/MM/YYYY HH24:MI') as respaldo,
  tabla, filas
from respaldo_fase4._tablas
union all
select 'Estructura', 'objetos guardados', objetos_estructura from respaldo_fase4._info
order by 2;
