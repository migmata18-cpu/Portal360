-- =====================================================================
-- Portal360 | Fase 4: REVERTIR la migración 10 (volver a la estructura de la fase 3)
-- Solo si hace falta deshacer la fase 4. Requiere el respaldo de 1_respaldo.sql.
-- Ejecutar en el SQL Editor. Es UNA transacción: si algo falla o la estructura no queda igual a
-- la del respaldo, no cambia nada.
--
-- Qué hace:
--   1. Guarda en respaldo_fase4 (tablas revertido_*) las invitaciones, los cambios de acceso y
--      qué fichas tenían el acceso desactivado, para no perder ese historial.
--   2. Seguridad primero: en la fase 3 no existe «acceso desactivado», así que esas fichas pasan
--      a «inactivas» (siguen sin poder entrar). La lista queda en respaldo_fase4.revertido_accesos.
--   3. Quita lo que agregó la migración 10 y devuelve las funciones y la política de la fase 3
--      exactamente como estaban (texto copiado de 03, 04 y 05).
--   4. Compara la estructura con la fotografía del respaldo: debe ser idéntica.
-- No toca las cuentas de Auth ni borra respaldos. Los datos se restauran aparte (3_restaurar_datos.sql).
-- Supabase avisará de «operaciones destructivas» (drop): solo afectan a lo que creó la migración 10.
-- =====================================================================
begin;

do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'respaldo_fase4') then
    raise exception 'No hay respaldo (esquema respaldo_fase4). No se revirtió nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'empleados' and column_name = 'acceso_activo') then
    raise exception 'La migración 10 no está aplicada: no hay nada que revertir.';
  end if;
end $$;

-- 1. Historial de la fase 4 (se conserva en el esquema de respaldo).
-- Los estados se guardan como texto: los tipos de la fase 4 se eliminan más abajo.
create table respaldo_fase4.revertido_invitaciones as
  select id, empleado_id, correo, enviada_por, enviada_en, vence_en, estado::text as estado, cerrada_en from public.invitaciones;
create table respaldo_fase4.revertido_cambios_acceso as
  select id, empleado_id, accion::text as accion, actor_id, motivo, fecha from public.cambios_acceso;
create table respaldo_fase4.revertido_accesos as
  select id as empleado_id, nombre, correo, activo as estaba_activa, now() as revertido_en from public.empleados where not acceso_activo;
revoke all on respaldo_fase4.revertido_invitaciones, respaldo_fase4.revertido_cambios_acceso, respaldo_fase4.revertido_accesos from public, anon, authenticated;

-- 2. Quien tenía el acceso desactivado sigue bloqueado: su ficha pasa a inactiva.
drop trigger empleados_conservar_rrhh on public.empleados;
update public.empleados set activo = false where not acceso_activo and activo;

-- 3a. Lo nuevo de la migración 10.
drop trigger portal360_vincular_usuario on auth.users;
drop function public.mi_cuenta();
drop function public.estado_accesos();
drop function public.crear_empleado(text, text, integer, smallint, public.rol_app, uuid, date, integer);
drop function public.acceso_preparar_invitacion(uuid, uuid, boolean, integer);
drop function public.acceso_anular_invitacion(uuid, uuid);
drop function public.acceso_cambiar(uuid, uuid, boolean, text);
drop function public.acceso_estado_auth(uuid, uuid);
drop function privado.exigir_rrhh_por_auth(uuid);
drop function privado.conservar_rrhh();
drop table public.invitaciones;
drop table public.cambios_acceso;
drop function privado.proteger_invitacion();
drop type public.estado_invitacion;
drop type public.accion_acceso;
alter table public.configuracion drop constraint configuracion_separacion_estricta;
update public.configuracion set separacion_estricta = (select r.separacion_estricta from respaldo_fase4.configuracion r where r.id = 1) where id = 1;

-- 3b. Funciones de la fase 3, tal como estaban (03_funciones.sql y 04_operaciones.sql).
create or replace function privado.yo() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.empleados where auth_user_id = auth.uid() and activo
$$;

create or replace function privado.es_rrhh() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.empleados where auth_user_id = auth.uid() and activo and rol = 'admin')
$$;

create or replace function privado.es_supervisor_de(p_empleado uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.empleados e join public.empleados s on s.id = e.supervisor_id
    where e.id = p_empleado and s.auth_user_id = auth.uid() and s.activo and s.rol in ('supervisor', 'admin'))
$$;

create or replace function privado.proteger_empleado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return new; end if; -- carga administrativa (SQL Editor / service_role)
  if old.auth_user_id = v_uid and (new.rol, new.activo, new.dias_vacaciones, new.supervisor_id, new.auth_user_id, new.correo)
     is distinct from (old.rol, old.activo, old.dias_vacaciones, old.supervisor_id, old.auth_user_id, old.correo) then
    raise exception 'No puedes cambiar tu propio rol, estado, saldo, supervisor ni acceso.' using errcode = '42501';
  end if;
  if new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'El vínculo con la cuenta de acceso solo se cambia desde la administración.' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function privado.vincular_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or new.email_confirmed_at is null then return new; end if;
  update public.empleados set auth_user_id = new.id
  where correo = lower(new.email) and auth_user_id is null and activo;
  return new;
end $$;
create trigger portal360_vincular_usuario after insert or update of email_confirmed_at on auth.users
  for each row execute function privado.vincular_usuario();

create or replace function public.actualizar_empleado(p_id uuid, p_nombre text, p_cargo_id integer, p_departamento_id smallint,
  p_supervisor_id uuid, p_dias_vacaciones integer, p_activo boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  e public.empleados;
begin
  select * into e from public.empleados where id = p_id for update;
  if not found then raise exception 'La ficha no existe.' using errcode = 'P0002'; end if;
  if p_id = v_yo and (p_activo is distinct from e.activo or p_dias_vacaciones is distinct from e.dias_vacaciones) then
    raise exception 'No puedes cambiar tu propio estado ni tu saldo de vacaciones.' using errcode = '42501';
  end if;
  if not p_activo and e.activo and exists (select 1 from public.empleados where supervisor_id = p_id and activo) then
    raise exception 'Reasigna primero a las personas que supervisa.' using errcode = '23514';
  end if;
  update public.empleados set nombre = privado.exigir_texto(p_nombre, 3, 'Escribe el nombre.'), cargo_id = p_cargo_id,
    departamento_id = p_departamento_id, supervisor_id = p_supervisor_id, dias_vacaciones = p_dias_vacaciones, activo = p_activo
  where id = p_id;
end $$;

create or replace function public.cambiar_rol(p_id uuid, p_rol public.rol_app) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh();
begin
  if p_id = v_yo then raise exception 'No puedes cambiar tu propio rol.' using errcode = '42501'; end if;
  if p_rol = 'trabajador' and exists (select 1 from public.empleados where supervisor_id = p_id and activo) then
    raise exception 'Reasigna primero a las personas que supervisa.' using errcode = '23514';
  end if;
  update public.empleados set rol = p_rol where id = p_id;
  if not found then raise exception 'La ficha no existe.' using errcode = 'P0002'; end if;
end $$;

create or replace function public.avanzar_bono(p_id uuid, p_accion text, p_justificacion text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  b public.bonos;
  v_estricta boolean := (select separacion_estricta from public.configuracion where id = 1);
begin
  select * into b from public.bonos where id = p_id for update;
  if not found then raise exception 'El bono no existe.' using errcode = 'P0002'; end if;
  if b.empleado_id = v_yo then raise exception 'Nadie puede calcular, revisar, aprobar ni registrar su propio bono.' using errcode = '42501'; end if;
  if p_accion = 'revisar' and b.estado = 'Calculado' then
    update public.bonos set estado = 'En revisión', revisado_por = v_yo, revisado_en = now() where id = p_id;
    perform privado.evento('bono', p_id, v_yo, 'Enviado a aprobación');
  elsif p_accion = 'aprobar' and b.estado = 'En revisión' then
    if (v_estricta or privado.personas_rrhh() > 1) and (b.calculado_por = v_yo or b.revisado_por = v_yo) then
      raise exception 'Debe aprobar una persona de RR. HH. distinta de quien calculó y revisó.' using errcode = '42501';
    end if;
    update public.bonos set estado = 'Aprobado', aprobado_por = v_yo, aprobado_en = now() where id = p_id;
    perform privado.evento('bono', p_id, v_yo, 'Bono aprobado', case when b.calculado_por = v_yo then 'La misma persona calculó y aprobó: solo hay una persona activa en RR. HH.' end);
  elsif p_accion = 'rechazar' and b.estado = 'En revisión' then
    update public.bonos set estado = 'Rechazado' where id = p_id;
    perform privado.evento('bono', p_id, v_yo, 'Bono rechazado', privado.exigir_texto(p_justificacion, 10, 'Justifica el rechazo con al menos 10 caracteres.'));
  else
    raise exception 'El bono está «%» y no admite esa acción.', b.estado using errcode = '23514';
  end if;
end $$;

drop function privado.bloquear_accesos();

-- 3c. Política de la fase 3 (05_seguridad.sql).
drop policy "Ficha propia, del equipo o todas para RR. HH." on public.empleados;
create policy "Ficha propia, del equipo o todas para RR. HH." on public.empleados for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select privado.ve_empleado(id)));

alter table public.empleados drop column acceso_activo;

-- 4. La estructura debe ser idéntica a la del respaldo; si no, se deshace todo.
do $$
declare v_diferencias text;
begin
  with actual as (
    select 'funcion' as tipo, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as nombre,
           pg_get_functiondef(p.oid) || coalesce(' ACL ' || p.proacl::text, '') as definicion
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'privado') and p.prokind in ('f', 'p')
    union all
    select 'politica', schemaname || '.' || tablename || '.' || policyname, concat_ws(' | ', permissive, roles::text, cmd, qual, with_check)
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
    from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
  ), dif as (
    (select tipo, nombre, definicion from actual except select tipo, nombre, definicion from respaldo_fase4._estructura)
    union
    (select tipo, nombre, definicion from respaldo_fase4._estructura except select tipo, nombre, definicion from actual)
  )
  select string_agg(distinct tipo || ' ' || nombre, '; ') into v_diferencias from dif;
  if v_diferencias is not null then
    raise exception 'La estructura no quedó igual a la del respaldo (%). No se revirtió nada.', v_diferencias;
  end if;
end $$;

commit;

-- Resultado: fichas que pasaron a inactivas por tener el acceso desactivado (puede no haber ninguna).
select 'Revertido a la fase 3' as resultado, nombre, correo, 'Ficha inactiva (tenía el acceso desactivado)' as detalle
from respaldo_fase4.revertido_accesos
union all
select 'Revertido a la fase 3', '—', '—', 'Estructura idéntica a la del respaldo'
order by 2;
