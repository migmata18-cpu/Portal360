-- =====================================================================
-- Portal360 | 09 de 09: verificación final (SOLO LECTURA; no modifica nada)
-- Ejecutar al final. El SQL Editor muestra un único resultado: una fila por
-- comprobación con lo obtenido y lo esperado. Todas deben decir «OK».
-- =====================================================================
with
c as (
  select 1 as orden, 'Tablas en public' as comprobacion, (select count(*) from pg_tables where schemaname = 'public')::text as obtenido, '52' as esperado
  union all select 2, 'Tablas sin RLS', (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity)::text, '0'
  union all select 3, 'Permisos de anon sobre tablas', (select count(*) from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon')::text, '0'
  union all select 4, 'Funciones que anon puede ejecutar', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and has_function_privilege('anon', p.oid, 'execute'))::text, '0'
  union all select 5, 'SECURITY DEFINER sin search_path fijo', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%'))::text, '0'
  union all select 6, 'Cálculos de bonos o vacaciones ejecutables desde el navegador', (select count(*) from pg_proc
      where proname in ('registrar_calculo_bono', 'registrar_estimacion_vacacional') and has_function_privilege('authenticated', oid, 'execute'))::text, '0'
  union all select 7, 'Buckets privados de 5 MB', (select count(*) from storage.buckets where id in ('soportes-permisos', 'evidencias-induccion',
      'evidencias-desempeno', 'documentos-reconocimientos') and not public and file_size_limit = 5242880)::text, '4'
  union all select 8, 'Buckets públicos de Portal360', (select count(*) from storage.buckets where id in ('soportes-permisos', 'evidencias-induccion',
      'evidencias-desempeno', 'documentos-reconocimientos') and public)::text, '0'
  union all select 9, 'Políticas RLS en public', (select count(*) from pg_policies where schemaname = 'public')::text, '104'
  union all select 10, 'Políticas de Portal360 en Storage', (select count(*) from pg_policies where schemaname = 'storage' and policyname like 'Portal360:%')::text, '8'
  union all select 11, 'Empleados de demostración', (select count(*) from public.empleados)::text, '12'
  union all select 12, 'Personas activas en RR. HH.', (select count(*) from public.empleados where activo and rol = 'admin')::text, '2'
  union all select 13, 'Tasas BCV inventadas', (select count(*) from public.tasas_bcv)::text, '0'
  union all select 14, 'Cuentas vinculadas (después de 08)', (select count(*) from public.empleados where auth_user_id is not null)::text, '4'
  union all select 15, 'Trigger de vínculo solo con correo confirmado', (select count(*) from pg_trigger where tgname = 'portal360_vincular_usuario')::text, '1'
)
select orden, comprobacion, obtenido, esperado, case when obtenido = esperado then 'OK' else 'REVISAR' end as estado from c order by orden;
