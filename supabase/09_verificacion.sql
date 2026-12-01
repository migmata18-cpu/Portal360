-- =====================================================================
-- Portal360 | 09 de 09: verificación (solo consultas; no modifica nada)
-- Ejecutar al final. Cada consulta indica el resultado esperado.
-- =====================================================================

-- 1. Tablas creadas. Esperado: 52.
select count(*) as tablas from pg_tables where schemaname = 'public';

-- 2. Tablas SIN seguridad a nivel de fila. Esperado: ninguna fila.
select tablename from pg_tables where schemaname = 'public' and not rowsecurity;

-- 3. Permisos concedidos a «anon» (visitantes sin sesión). Esperado: ninguna fila.
select table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'anon';

-- 4. Funciones públicas que «anon» puede ejecutar. Esperado: ninguna fila.
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute');

-- 5. Funciones SECURITY DEFINER sin search_path fijo. Esperado: ninguna fila.
select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'privado') and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');

-- 6. Cálculos de bonos y vacaciones: solo los registra el servidor. Esperado: false, false.
select has_function_privilege('authenticated', 'public.registrar_calculo_bono(uuid, date, uuid, uuid, jsonb, numeric, numeric, numeric, boolean, text[])', 'execute') as bono_desde_navegador,
       has_function_privilege('authenticated', 'public.registrar_estimacion_vacacional(uuid, uuid, smallint, date, smallint, boolean, public.moneda, numeric, numeric, numeric, jsonb, jsonb, jsonb)', 'execute') as estimacion_desde_navegador;

-- 7. Buckets de documentos. Esperado: 4 filas, todas con publico = false y límite de 5 MB.
select id, public as publico, file_size_limit / 1048576 as limite_mb, allowed_mime_types
from storage.buckets where id in ('soportes-permisos', 'evidencias-induccion', 'evidencias-desempeno', 'documentos-reconocimientos');

-- 8. Datos de demostración. Esperado: 12 empleados (11 activos), 2 de RR. HH., 0 tasas BCV.
select count(*) as empleados, count(*) filter (where activo) as activos, count(*) filter (where rol = 'admin') as rrhh,
       (select count(*) from public.tasas_bcv) as tasas_bcv
from public.empleados;

-- 9. Cuentas de acceso vinculadas. Esperado: 4 después de 08_usuarios_demo.sql.
select count(*) as cuentas_vinculadas from public.empleados where auth_user_id is not null;

-- 10. Políticas por tabla (referencia para la documentación).
select tablename, count(*) as politicas from pg_policies where schemaname = 'public' group by tablename order by tablename;
