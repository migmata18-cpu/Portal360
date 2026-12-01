-- =====================================================================
-- Portal360 | 00: revisión previa del proyecto remoto (SOLO LECTURA)
-- Ejecutar ANTES de 01. No crea, cambia ni borra nada: solo consulta.
-- El SQL Editor muestra un único resultado: una fila por comprobación.
-- Si alguna fila dice «REVISAR», detente y comparte el resultado antes de seguir.
-- =====================================================================
with
tablas as (select count(*) as n, string_agg(tablename, ', ' order by tablename) as lista from pg_tables where schemaname = 'public'),
choques as (select count(*) as n, string_agg(tablename, ', ' order by tablename) as lista from pg_tables
            where schemaname = 'public' and tablename in ('empleados', 'solicitudes', 'perfiles', 'tareas_induccion', 'incidencias', 'bonos', 'configuracion')),
tipos as (select count(*) as n, string_agg(t.typname, ', ' order by t.typname) as lista from pg_type t join pg_namespace s on s.oid = t.typnamespace
          where s.nspname = 'public' and t.typtype = 'e'),
funciones as (select count(*) as n, string_agg(p.proname, ', ' order by p.proname) as lista from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'),
disparadores as (select count(*) as n, string_agg(tgname, ', ' order by tgname) as lista from pg_trigger t join pg_class c on c.oid = t.tgrelid
                 join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal),
cubetas as (select count(*) as n, string_agg(id || case when public then ' (PÚBLICO)' else '' end, ', ' order by id) as lista from storage.buckets),
cuentas as (select count(*) as n, count(*) filter (where email like '%@portal360.example') as demo from auth.users),
politicas as (select count(*) as n from pg_policies where schemaname = 'public')
select 1 as orden, 'Versión de PostgreSQL' as comprobacion, current_setting('server_version') as resultado,
       case when current_setting('server_version_num')::int >= 150000 then 'OK' else 'REVISAR: se necesita PostgreSQL 15 o superior' end as estado
union all select 2, 'Extensión btree_gist disponible', coalesce((select default_version from pg_available_extensions where name = 'btree_gist'), 'no disponible'),
       case when exists (select 1 from pg_available_extensions where name = 'btree_gist') then 'OK' else 'REVISAR' end
union all select 3, 'Esquema «privado»', case when exists (select 1 from pg_namespace where nspname = 'privado') then 'ya existe' else 'no existe' end,
       case when exists (select 1 from pg_namespace where nspname = 'privado') then 'REVISAR: ya se ejecutó algo antes' else 'OK' end
union all select 4, 'Tablas en public', n || coalesce(': ' || lista, ''), case when n = 0 then 'OK (proyecto vacío)' else 'REVISAR: el proyecto no está vacío' end from tablas
union all select 5, 'Tablas con nombres de Portal360 (incluidas las del stash)', n || coalesce(': ' || lista, ''), case when n = 0 then 'OK' else 'REVISAR: chocarían con 01' end from choques
union all select 6, 'Tipos enumerados en public', n || coalesce(': ' || lista, ''), case when n = 0 then 'OK' else 'REVISAR' end from tipos
union all select 7, 'Funciones en public', n || coalesce(': ' || lista, ''), case when n = 0 then 'OK' else 'REVISAR' end from funciones
union all select 8, 'Políticas RLS en public', n::text, case when n = 0 then 'OK' else 'REVISAR' end from politicas
union all select 9, 'Triggers propios sobre auth.users', n || coalesce(': ' || lista, ''), case when n = 0 then 'OK' else 'REVISAR: pueden ser del stash (portal360_crear_perfil)' end from disparadores
union all select 10, 'Buckets de Storage', n || coalesce(': ' || lista, ''), case when n = 0 then 'OK' else 'REVISAR: comprobar que ninguno sea de Portal360 ni público' end from cubetas
union all select 11, 'Cuentas en Authentication', n || ' en total; ' || demo || ' de demostración (@portal360.example)', 'Informativo' from cuentas
order by orden;
