-- =====================================================================
-- Portal360 | Pruebas reales, paso 1: respaldo de los datos de demostración
-- Ejecutar en el SQL Editor ANTES de `node supabase/remoto/pruebas-reales.mjs`.
--
-- * Solo LEE las tablas de la aplicación y copia su contenido al esquema `respaldo_pruebas`.
--   No modifica, borra ni reemplaza ningún dato de `public`, `auth` ni `storage`.
-- * El esquema de respaldo no está expuesto en la API y no tiene permisos para `anon` ni
--   `authenticated`: solo el propietario de la base (el SQL Editor) lo puede leer.
-- * Si ya existe un respaldo, se detiene sin tocarlo (para no sobrescribir uno bueno).
-- * Restaurar: `2_restaurar.sql`. Borrar el respaldo cuando ya no haga falta: `3_borrar_respaldo.sql`.
-- =====================================================================
begin;

do $$
declare
  t record;
  n integer := 0;
begin
  if exists (select 1 from pg_namespace where nspname = 'respaldo_pruebas') then
    raise exception 'Ya existe un respaldo (esquema respaldo_pruebas). No se sobrescribe: restáuralo con 2_restaurar.sql o bórralo con 3_borrar_respaldo.sql antes de crear otro.';
  end if;
  if (select count(*) from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r') <> 52 then
    raise exception 'Se esperaban las 52 tablas de Portal360 en public. Revisa el proyecto antes de continuar.';
  end if;

  create schema respaldo_pruebas;
  revoke all on schema respaldo_pruebas from public;
  execute 'revoke all on schema respaldo_pruebas from anon, authenticated';

  for t in
    select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind = 'r' order by c.relname
  loop
    execute format('create table respaldo_pruebas.%I as select * from public.%I', t.relname, t.relname);
    execute format('revoke all on respaldo_pruebas.%I from public, anon, authenticated', t.relname);
    n := n + 1;
  end loop;

  -- Momento del respaldo: la restauración lista los archivos de Storage subidos después.
  create table respaldo_pruebas._info as select now() as creado_en, n as tablas;
  revoke all on respaldo_pruebas._info from public, anon, authenticated;
end $$;

commit;

-- Resultado: una fila por tabla respaldada con su número de filas.
select 'Respaldo creado el ' || to_char((select creado_en from respaldo_pruebas._info) at time zone 'America/Caracas', 'DD/MM/YYYY HH24:MI') as respaldo,
  c.relname as tabla,
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from respaldo_pruebas.%I', c.relname), false, true, '')))[1]::text::integer as filas
from pg_class c join pg_namespace s on s.oid = c.relnamespace
where s.nspname = 'respaldo_pruebas' and c.relkind = 'r' and c.relname <> '_info'
order by c.relname;
