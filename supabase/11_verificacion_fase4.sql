-- =====================================================================
-- Portal360 | 11: verificación de la migración de la fase 4 (SOLO LECTURA; no modifica nada)
-- Ejecutar después de 10_fase4_acceso.sql. Una fila por comprobación; todas deben decir «OK».
-- (09_verificacion.sql describe el estado de la fase 3: después de 10 su fila «Políticas RLS en
-- public» pasa de 104 a 106 y «Tablas en public» de 52 a 54; es lo esperado.)
-- =====================================================================
with
c as (
  select 1 as orden, 'Tablas en public' as comprobacion, (select count(*) from pg_tables where schemaname = 'public')::text as obtenido, '54' as esperado
  union all select 2, 'Tablas sin RLS', (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity)::text, '0'
  union all select 3, 'Permisos de anon sobre tablas', (select count(*) from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon')::text, '0'
  union all select 4, 'Funciones que anon puede ejecutar', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and has_function_privilege('anon', p.oid, 'execute'))::text, '0'
  union all select 5, 'SECURITY DEFINER sin search_path fijo', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%'))::text, '0'
  union all select 6, 'Funciones de acceso ejecutables desde el navegador', (select count(*) from pg_proc
      where proname in ('acceso_preparar_invitacion', 'acceso_registrar_invitacion', 'acceso_cambiar', 'registrar_calculo_bono', 'registrar_estimacion_vacacional')
        and has_function_privilege('authenticated', oid, 'execute'))::text, '0'
  union all select 7, 'Funciones de acceso para el servidor', (select count(*) from pg_proc
      where proname in ('acceso_preparar_invitacion', 'acceso_registrar_invitacion', 'acceso_cambiar') and has_function_privilege('service_role', oid, 'execute'))::text, '3'
  union all select 8, 'Funciones nuevas para la aplicación', (select count(*) from pg_proc
      where proname in ('mi_cuenta', 'estado_accesos', 'crear_empleado') and has_function_privilege('authenticated', oid, 'execute'))::text, '3'
  union all select 9, 'Escritura de la aplicación en invitaciones o cambios de acceso', (select count(*) from information_schema.role_table_grants
      where table_schema = 'public' and table_name in ('invitaciones', 'cambios_acceso') and grantee = 'authenticated' and privilege_type <> 'SELECT')::text, '0'
  union all select 10, 'Políticas RLS en public', (select count(*) from pg_policies where schemaname = 'public')::text, '106'
  union all select 11, 'Columna de acceso en empleados', (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'empleados' and column_name = 'acceso_activo')::text, '1'
  union all select 12, 'Fichas con acceso desactivado', (select count(*) from public.empleados where not acceso_activo)::text, '0'
  union all select 13, 'Separación estricta activa', (select separacion_estricta from public.configuracion where id = 1)::text, 'true'
  union all select 14, 'Cuentas vinculadas', (select count(*) from public.empleados where auth_user_id is not null)::text, '4'
  union all select 15, 'Trigger de vínculo', (select count(*) from pg_trigger where tgname = 'portal360_vincular_usuario')::text, '1'
)
select orden, comprobacion, obtenido, esperado, case when obtenido = esperado then 'OK' else 'REVISAR' end as estado from c order by orden;
