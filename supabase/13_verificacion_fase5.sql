-- =====================================================================
-- Portal360 | 13: verificación de la migración 12 (fase 5). Solo consulta: no cambia nada.
-- Ejecutar en el SQL Editor después de 12_fase5_integracion.sql. Todas las filas deben decir OK.
-- =====================================================================
with funciones (nombre, firma) as (values
  ('guardar_configuracion', 'public.guardar_configuracion(jsonb)'),
  ('guardar_plantilla_induccion', 'public.guardar_plantilla_induccion(uuid,jsonb)'),
  ('guardar_matriz', 'public.guardar_matriz(uuid,jsonb)'),
  ('guardar_plan_bono', 'public.guardar_plan_bono(uuid,jsonb)'),
  ('reasignar_evaluador', 'public.reasignar_evaluador(uuid)')
),
comprobaciones (orden, comprobacion, obtenido, esperado) as (
  select 1, 'Funciones nuevas de la fase 5',
    (select count(*) from funciones f where to_regprocedure(f.firma) is not null)::text, '5'
  union all
  select 2, 'Las cuentas con sesión pueden usarlas',
    (select count(*) from funciones f where to_regprocedure(f.firma) is not null and has_function_privilege('authenticated', f.firma, 'execute'))::text, '5'
  union all
  select 3, 'Sin acceso para visitantes sin sesión (anon)',
    (select count(*) from funciones f where to_regprocedure(f.firma) is not null and has_function_privilege('anon', f.firma, 'execute'))::text, '0'
  union all
  select 4, 'Todas validan con permisos de servidor (SECURITY DEFINER) y search_path vacío',
    (select count(*) from funciones f join pg_proc p on p.oid = to_regprocedure(f.firma)
     where p.prosecdef and p.proconfig @> array['search_path=""'])::text, '5'
  union all
  select 5, 'El borrador de evaluación conserva la evidencia de cada indicador',
    (select (pg_get_functiondef('privado.aplicar_borrador(uuid,jsonb,text,text,text)'::regprocedure) like '%ruta_archivo%')::text), 'true'
  union all
  select 6, 'Los cálculos de bonos y vacaciones siguen reservados al servidor',
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('registrar_calculo_bono', 'registrar_estimacion_vacacional')
       and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute'))::text, '2'
  union all
  select 7, 'Separación estricta de funciones en bonos (fase 4)',
    (select separacion_estricta::text from public.configuracion where id = 1), 'true'
  union all
  select 8, 'RLS activa en todas las tablas de public',
    (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity)::text, '0'
)
select comprobacion, obtenido, esperado, case when obtenido = esperado then 'OK' else 'REVISAR' end as estado
from comprobaciones order by orden;
