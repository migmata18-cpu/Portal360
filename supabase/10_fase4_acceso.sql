-- =====================================================================
-- Portal360 | 10: migración de la fase 4 (acceso real, invitaciones y separación estricta)
-- Ejecutar UNA vez, después de 01–09, solo con autorización. Es una transacción: si algo
-- falla, no se aplica nada. No borra ni modifica datos de empleados, salvo:
--   * agrega la columna empleados.acceso_activo (todas las fichas quedan con acceso, como hoy);
--   * fija configuracion.separacion_estricta = true (ahora es la única regla posible).
-- Antes: supabase/respaldo-fase4/1_respaldo.sql (respaldo de estructura y datos). Para volver
-- atrás: respaldo-fase4/2_revertir.sql y 3_restaurar_datos.sql (docs/respaldo-fase4.md).
-- Supabase avisará de «operaciones destructivas» por un `drop policy` y un `drop trigger`:
-- reemplazan la política de lectura de empleados y el trigger de vínculo por versiones más estrictas.
--
-- Qué agrega:
--   1. Acceso desactivable por ficha: una cuenta desactivada deja de ver y hacer cualquier cosa
--      en la base de inmediato, aunque conserve un token válido.
--   2. Nunca queda Portal360 sin una persona de RR. HH. que pueda entrar, ni siquiera con
--      operaciones simultáneas (candado común + trigger en empleados).
--   3. Separación estricta: quien calculó o revisó un bono nunca lo aprueba, aunque sea la única
--      persona activa en RR. HH.
--   4. Invitaciones y cambios de acceso (solo inserción, visibles para RR. HH.). Una cuenta solo se
--      vincula con una invitación vigente; la invitación se reserva antes de enviar el correo.
--   5. Funciones para la aplicación (mi_cuenta, estado_accesos, crear_empleado) y funciones
--      que solo puede usar el servidor (Edge Function gestionar-acceso).
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Acceso desactivable
-- ---------------------------------------------------------------------
alter table public.empleados add column acceso_activo boolean not null default true;

-- La identidad de la sesión exige ficha activa Y acceso activo. Todas las políticas, funciones
-- y reglas de Storage usan estas ayudas, así que el bloqueo es inmediato en toda la base.
create or replace function privado.yo() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.empleados where auth_user_id = auth.uid() and activo and acceso_activo
$$;

create or replace function privado.es_rrhh() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.empleados where auth_user_id = auth.uid() and activo and acceso_activo and rol = 'admin')
$$;

create or replace function privado.es_supervisor_de(p_empleado uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.empleados e join public.empleados s on s.id = e.supervisor_id
    where e.id = p_empleado and s.auth_user_id = auth.uid() and s.activo and s.acceso_activo and s.rol in ('supervisor', 'admin'))
$$;

-- Antes una cuenta veía su propia ficha aunque estuviera inactiva; ahora, sin acceso, no ve nada.
drop policy "Ficha propia, del equipo o todas para RR. HH." on public.empleados;
create policy "Ficha propia, del equipo o todas para RR. HH." on public.empleados for select to authenticated
  using ((select privado.ve_empleado(id)));

-- Nadie cambia el acceso desde una sesión de la aplicación: solo el servidor (gestionar-acceso).
create or replace function privado.proteger_empleado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return new; end if; -- carga administrativa (SQL Editor / service_role)
  if old.auth_user_id = v_uid and (new.rol, new.activo, new.dias_vacaciones, new.supervisor_id, new.auth_user_id, new.correo, new.acceso_activo)
     is distinct from (old.rol, old.activo, old.dias_vacaciones, old.supervisor_id, old.auth_user_id, old.correo, old.acceso_activo) then
    raise exception 'No puedes cambiar tu propio rol, estado, saldo, supervisor ni acceso.' using errcode = '42501';
  end if;
  if new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'El vínculo con la cuenta de acceso solo se cambia desde la administración.' using errcode = '42501';
  end if;
  if new.acceso_activo is distinct from old.acceso_activo then
    raise exception 'El acceso solo se activa o desactiva desde la gestión de accesos de RR. HH.' using errcode = '42501';
  end if;
  return new;
end $$;

-- Todas las operaciones que cambian quién tiene acceso o quién es de RR. HH. se hacen de una en
-- una: toman primero este candado (dura hasta el final de la transacción) y solo después
-- comprueban quién actúa. Así, si dos personas de RR. HH. se desactivan a la vez, la segunda
-- operación espera, ve que ya no tiene acceso y se rechaza.
create function privado.bloquear_accesos() returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(360004)
$$;

-- Nunca puede quedar Portal360 sin una persona de RR. HH. que pueda entrar: ficha activa, acceso
-- activo y cuenta vinculada. Vale para cualquier vía (aplicación, servidor o SQL Editor), y también
-- si se borra su cuenta en Authentication (el vínculo pasaría a NULL).
create function privado.conservar_rrhh() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (old.rol = 'admin' and old.activo and old.acceso_activo and old.auth_user_id is not null) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and new.rol = 'admin' and new.activo and new.acceso_activo and new.auth_user_id is not null then
    return new;
  end if;
  perform privado.bloquear_accesos();
  -- Consulta nueva después del candado: ve lo que otras operaciones ya confirmaron.
  if not exists (select 1 from public.empleados
                 where id <> old.id and rol = 'admin' and activo and acceso_activo and auth_user_id is not null) then
    raise exception 'Debe quedar al menos una persona de RR. HH. con acceso activo.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger empleados_conservar_rrhh before update or delete on public.empleados
  for each row execute function privado.conservar_rrhh();

-- Las dos funciones de la fase 3 que pueden quitarle el acceso o el rol a otra persona toman el
-- mismo candado antes de comprobar quién actúa. Su comportamiento no cambia.
create or replace function public.actualizar_empleado(p_id uuid, p_nombre text, p_cargo_id integer, p_departamento_id smallint,
  p_supervisor_id uuid, p_dias_vacaciones integer, p_activo boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid;
  e public.empleados;
begin
  perform privado.bloquear_accesos();
  v_yo := privado.exigir_rrhh();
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
declare v_yo uuid;
begin
  perform privado.bloquear_accesos();
  v_yo := privado.exigir_rrhh();
  if p_id = v_yo then raise exception 'No puedes cambiar tu propio rol.' using errcode = '42501'; end if;
  if p_rol = 'trabajador' and exists (select 1 from public.empleados where supervisor_id = p_id and activo) then
    raise exception 'Reasigna primero a las personas que supervisa.' using errcode = '23514';
  end if;
  update public.empleados set rol = p_rol where id = p_id;
  if not found then raise exception 'La ficha no existe.' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Separación estricta de funciones en bonos
-- ---------------------------------------------------------------------
create or replace function public.avanzar_bono(p_id uuid, p_accion text, p_justificacion text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  b public.bonos;
begin
  select * into b from public.bonos where id = p_id for update;
  if not found then raise exception 'El bono no existe.' using errcode = 'P0002'; end if;
  if b.empleado_id = v_yo then raise exception 'Nadie puede calcular, revisar, aprobar ni registrar su propio bono.' using errcode = '42501'; end if;
  if p_accion = 'revisar' and b.estado = 'Calculado' then
    update public.bonos set estado = 'En revisión', revisado_por = v_yo, revisado_en = now() where id = p_id;
    perform privado.evento('bono', p_id, v_yo, 'Enviado a aprobación');
  elsif p_accion = 'aprobar' and b.estado = 'En revisión' then
    -- Sin excepciones: si no hay otra persona de RR. HH., el bono espera en revisión.
    if b.calculado_por = v_yo or b.revisado_por = v_yo then
      raise exception 'Debe aprobar una persona de RR. HH. distinta de quien calculó y revisó.' using errcode = '42501';
    end if;
    update public.bonos set estado = 'Aprobado', aprobado_por = v_yo, aprobado_en = now() where id = p_id;
    perform privado.evento('bono', p_id, v_yo, 'Bono aprobado');
  elsif p_accion = 'rechazar' and b.estado = 'En revisión' then
    update public.bonos set estado = 'Rechazado' where id = p_id;
    perform privado.evento('bono', p_id, v_yo, 'Bono rechazado', privado.exigir_texto(p_justificacion, 10, 'Justifica el rechazo con al menos 10 caracteres.'));
  else
    raise exception 'El bono está «%» y no admite esa acción.', b.estado using errcode = '23514';
  end if;
end $$;

-- La opción ya no se puede desactivar: queda fija en verdadero.
update public.configuracion set separacion_estricta = true where id = 1;
alter table public.configuracion add constraint configuracion_separacion_estricta check (separacion_estricta);

-- ---------------------------------------------------------------------
-- 3. Invitaciones y cambios de acceso (solo inserción salvo el cierre de una invitación)
-- ---------------------------------------------------------------------
-- Fallida: se reservó, pero Supabase no pudo enviar el correo (no existe ningún enlace válido).
create type public.estado_invitacion as enum ('Enviada', 'Aceptada', 'Revocada', 'Fallida');

create table public.invitaciones (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  correo text not null,
  enviada_por uuid not null references public.empleados (id) on delete restrict,
  enviada_en timestamptz not null default now(),
  vence_en timestamptz not null,
  estado public.estado_invitacion not null default 'Enviada',
  cerrada_en timestamptz,
  constraint invitaciones_no_propia check (empleado_id <> enviada_por),
  constraint invitaciones_vence check (vence_en > enviada_en)
);
-- Una sola invitación abierta por persona.
create unique index invitaciones_una_abierta on public.invitaciones (empleado_id) where estado = 'Enviada';
create index invitaciones_empleado on public.invitaciones (empleado_id, enviada_en desc);

create type public.accion_acceso as enum ('Desactivado', 'Reactivado');
create table public.cambios_acceso (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  accion public.accion_acceso not null,
  actor_id uuid not null references public.empleados (id) on delete restrict,
  motivo text not null check (char_length(motivo) between 10 and 500),
  fecha timestamptz not null default now(),
  constraint cambios_acceso_no_propio check (empleado_id <> actor_id)
);
create index cambios_acceso_empleado on public.cambios_acceso (empleado_id, fecha desc);

create trigger cambios_acceso_solo_insercion before update or delete on public.cambios_acceso
  for each row execute function privado.solo_insercion();

-- Una invitación solo cambia de «Enviada» a cerrada; nunca se edita ni se borra.
create function privado.proteger_invitacion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.estado <> 'Enviada' or new.estado = 'Enviada'
     or (new.id, new.empleado_id, new.correo, new.enviada_por, new.enviada_en, new.vence_en)
        is distinct from (old.id, old.empleado_id, old.correo, old.enviada_por, old.enviada_en, old.vence_en) then
    raise exception 'Las invitaciones conservan el historial: solo se cierra una invitación enviada.' using errcode = '42501';
  end if;
  new.cerrada_en := now();
  return new;
end $$;
create trigger invitaciones_protegidas before update or delete on public.invitaciones
  for each row execute function privado.proteger_invitacion();

create trigger invitaciones_auditoria after insert or update or delete on public.invitaciones for each row execute function privado.auditar();
create trigger cambios_acceso_auditoria after insert or update or delete on public.cambios_acceso for each row execute function privado.auditar();

-- Vínculo de una cuenta de Auth con su ficha. Desde la fase 4 SOLO con una invitación vigente:
-- abierta («Enviada»), sin vencer, para esa ficha y ese correo, con la ficha y el acceso activos.
-- Un enlace de una invitación vencida, revocada, reemplazada o fallida no vincula nada aunque
-- Supabase Auth todavía lo aceptara: la cuenta queda «sin ficha» y Portal360 no la deja entrar.
-- Se revisa al confirmar el correo y en cada inicio de sesión (por si la cuenta ya existía en Auth).
create or replace function privado.vincular_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_empleado uuid;
begin
  if new.email is null or new.email_confirmed_at is null then return new; end if;
  if exists (select 1 from public.empleados where auth_user_id = new.id) then return new; end if;
  select e.id into v_empleado
  from public.empleados e join public.invitaciones i on i.empleado_id = e.id
  where e.correo = lower(new.email) and e.auth_user_id is null and e.activo and e.acceso_activo
    and i.estado = 'Enviada' and i.vence_en > now() and i.correo = e.correo
  for update of e;
  if v_empleado is null then return new; end if;
  update public.empleados set auth_user_id = new.id where id = v_empleado;
  update public.invitaciones set estado = 'Aceptada' where empleado_id = v_empleado and estado = 'Enviada';
  return new;
end $$;
drop trigger portal360_vincular_usuario on auth.users;
create trigger portal360_vincular_usuario after insert or update of email_confirmed_at, last_sign_in_at on auth.users
  for each row execute function privado.vincular_usuario();

alter table public.invitaciones enable row level security;
alter table public.cambios_acceso enable row level security;
revoke all on public.invitaciones, public.cambios_acceso from public, anon, authenticated;
grant select on public.invitaciones, public.cambios_acceso to authenticated;
create policy "Solo RR. HH." on public.invitaciones for select to authenticated using ((select privado.es_rrhh()));
create policy "Solo RR. HH." on public.cambios_acceso for select to authenticated using ((select privado.es_rrhh()));

-- ---------------------------------------------------------------------
-- 4a. Funciones para la aplicación (sesión de Supabase Auth)
-- ---------------------------------------------------------------------

-- Estado de la propia cuenta. Si no está activa, solo devuelve el estado (ningún dato de la ficha).
create function public.mi_cuenta() returns table (estado text, empleado_id uuid, nombre text, correo text, cargo text,
  departamento text, rol public.rol_app, supervisor_id uuid, ingreso date, avatar_color smallint, avatar_estilo smallint)
language plpgsql stable security definer set search_path = '' as $$
declare e public.empleados;
begin
  if auth.uid() is null then raise exception 'Sesión no válida.' using errcode = '42501'; end if;
  select * into e from public.empleados where auth_user_id = auth.uid();
  if not found then
    return query select 'sin_ficha'::text, null::uuid, null::text, null::text, null::text, null::text, null::public.rol_app, null::uuid, null::date, null::smallint, null::smallint;
  elsif not e.activo then
    return query select 'inactiva'::text, null::uuid, null::text, null::text, null::text, null::text, null::public.rol_app, null::uuid, null::date, null::smallint, null::smallint;
  elsif not e.acceso_activo then
    return query select 'desactivada'::text, null::uuid, null::text, null::text, null::text, null::text, null::public.rol_app, null::uuid, null::date, null::smallint, null::smallint;
  else
    return query select 'activa'::text, e.id, e.nombre, e.correo, c.nombre, d.nombre, e.rol, e.supervisor_id, e.ingreso, e.avatar_color, e.avatar_estilo
      from public.cargos c, public.departamentos d where c.id = e.cargo_id and d.id = e.departamento_id;
  end if;
end $$;

-- Estado de acceso de cada ficha (solo RR. HH.). Una invitación vencida cuenta como «Sin cuenta».
create function public.estado_accesos() returns table (empleado_id uuid, nombre text, correo text, cargo_id integer, cargo text,
  departamento_id smallint, departamento text, rol public.rol_app, supervisor_id uuid, activo boolean, acceso_activo boolean,
  estado text, invitacion_enviada_en timestamptz, invitacion_vence_en timestamptz, invitacion_vencida boolean, ultimo_acceso timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_rrhh();
  return query
  select e.id, e.nombre, e.correo, e.cargo_id, c.nombre, e.departamento_id, d.nombre, e.rol, e.supervisor_id, e.activo, e.acceso_activo,
    case
      when not e.activo or not e.acceso_activo then 'Acceso desactivado'
      when e.auth_user_id is not null then 'Cuenta activa'
      when i.estado = 'Enviada' and i.vence_en > now() then 'Invitación pendiente'
      else 'Sin cuenta'
    end,
    i.enviada_en, i.vence_en, coalesce(i.estado = 'Enviada' and i.vence_en <= now(), false), u.last_sign_in_at
  from public.empleados e
  join public.cargos c on c.id = e.cargo_id
  join public.departamentos d on d.id = e.departamento_id
  left join auth.users u on u.id = e.auth_user_id
  left join lateral (select x.estado, x.enviada_en, x.vence_en from public.invitaciones x where x.empleado_id = e.id order by x.enviada_en desc limit 1) i on true
  order by e.nombre;
end $$;

-- Alta de una ficha por RR. HH. (la cuenta se crea después, por invitación).
create function public.crear_empleado(p_nombre text, p_correo text, p_cargo_id integer, p_departamento_id smallint,
  p_rol public.rol_app, p_supervisor_id uuid, p_ingreso date, p_dias_vacaciones integer default 0) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  v_correo text := lower(trim(coalesce(p_correo, '')));
  v_id uuid;
begin
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escribe un correo válido.' using errcode = '22023'; end if;
  if exists (select 1 from public.empleados where correo = v_correo) then
    raise exception 'Ya existe una ficha con ese correo.' using errcode = '23505';
  end if;
  if p_rol is null then raise exception 'Elige un rol.' using errcode = '22023'; end if;
  if p_ingreso is null or p_ingreso > privado.hoy() + 90 then raise exception 'Revisa la fecha de ingreso.' using errcode = '22023'; end if;
  insert into public.empleados (nombre, correo, cargo_id, departamento_id, rol, supervisor_id, ingreso, dias_vacaciones)
  values (privado.exigir_texto(p_nombre, 3, 'Escribe el nombre completo.'), v_correo, p_cargo_id, p_departamento_id, p_rol,
          p_supervisor_id, p_ingreso, coalesce(p_dias_vacaciones, 0))
  returning id into v_id;
  return v_id;
exception when foreign_key_violation then
  raise exception 'Elige un cargo y un departamento existentes.' using errcode = '23503';
end $$;

-- ---------------------------------------------------------------------
-- 4b. Funciones del servidor (solo service_role, desde la Edge Function gestionar-acceso).
-- Reciben el id de Auth de quien actúa (ya verificado por la Edge Function con su JWT) y
-- vuelven a comprobar aquí que es una persona activa de RR. HH.
-- ---------------------------------------------------------------------
create function privado.exigir_rrhh_por_auth(p_actor_auth uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select id into v from public.empleados where auth_user_id = p_actor_auth and activo and acceso_activo and rol = 'admin';
  if v is null then raise exception 'Esta acción es exclusiva de Recursos Humanos.' using errcode = '42501'; end if;
  return v;
end $$;

-- Paso 1 de una invitación: valida, cierra la anterior y RESERVA la nueva antes de enviar el correo.
-- Con el candado y la ficha bloqueada, dos invitaciones simultáneas a la misma persona no pueden
-- pasar las dos: la segunda espera, ve la reservada y se rechaza. Si Supabase no logra enviar el
-- correo, la Edge Function la marca «Fallida» (paso 2); si la función se cae antes, queda como
-- pendiente sin enlace (no da acceso) y RR. HH. puede reenviarla.
create function public.acceso_preparar_invitacion(p_actor_auth uuid, p_empleado uuid, p_reenvio boolean, p_horas integer)
returns table (invitacion_id uuid, correo text, nombre text)
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid;
  e public.empleados;
  v_abierta public.invitaciones;
  v_id uuid;
begin
  perform privado.bloquear_accesos();
  v_actor := privado.exigir_rrhh_por_auth(p_actor_auth);
  if p_horas is null or p_horas not between 1 and 168 then raise exception 'Vigencia de invitación no válida.' using errcode = '22023'; end if;
  select * into e from public.empleados where id = p_empleado for no key update;
  if not found then raise exception 'La ficha no existe.' using errcode = 'P0002'; end if;
  if e.id = v_actor then raise exception 'No puedes invitar ni gestionar tu propia cuenta.' using errcode = '42501'; end if;
  if not e.activo then raise exception 'La ficha está inactiva: no se puede invitar.' using errcode = '23514'; end if;
  if not e.acceso_activo then raise exception 'El acceso está desactivado: reactívalo antes de invitar.' using errcode = '23514'; end if;
  if e.auth_user_id is not null then raise exception 'Esta persona ya tiene una cuenta activa.' using errcode = '23514'; end if;
  select * into v_abierta from public.invitaciones i where i.empleado_id = e.id and i.estado = 'Enviada';
  if found and v_abierta.vence_en > now() and not p_reenvio then
    raise exception 'Ya hay una invitación vigente. Usa «Reenviar» si la persona no la recibió.' using errcode = '23514';
  end if;
  if found and v_abierta.enviada_en > now() - interval '2 minutes' then
    raise exception 'Espera unos minutos antes de reenviar la invitación.' using errcode = '23514';
  end if;
  update public.invitaciones i set estado = 'Revocada' where i.empleado_id = e.id and i.estado = 'Enviada';
  insert into public.invitaciones (empleado_id, correo, enviada_por, vence_en)
  values (e.id, e.correo, v_actor, now() + make_interval(hours => p_horas))
  returning id into v_id;
  return query select v_id, e.correo, e.nombre;
end $$;

-- Paso 2, solo si Supabase no pudo enviar el correo: la invitación reservada queda «Fallida».
create function public.acceso_anular_invitacion(p_actor_auth uuid, p_invitacion uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.bloquear_accesos();
  perform privado.exigir_rrhh_por_auth(p_actor_auth);
  update public.invitaciones set estado = 'Fallida' where id = p_invitacion and estado = 'Enviada';
end $$;

-- Desactiva o reactiva el acceso. Devuelve el id de Auth de la persona (o null si aún no tiene
-- cuenta) para que la Edge Function bloquee o desbloquee también la cuenta en Supabase Auth.
create function public.acceso_cambiar(p_actor_auth uuid, p_empleado uuid, p_activo boolean, p_motivo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid;
  e public.empleados;
begin
  perform privado.bloquear_accesos();
  v_actor := privado.exigir_rrhh_por_auth(p_actor_auth);
  if p_activo is null then raise exception 'Indica si se activa o desactiva el acceso.' using errcode = '22023'; end if;
  select * into e from public.empleados where id = p_empleado for no key update;
  if not found then raise exception 'La ficha no existe.' using errcode = 'P0002'; end if;
  if e.id = v_actor then raise exception 'No puedes desactivar ni reactivar tu propia cuenta.' using errcode = '42501'; end if;
  if e.acceso_activo = p_activo then
    raise exception 'El acceso ya está %.', case when p_activo then 'activo' else 'desactivado' end using errcode = '23514';
  end if;
  if p_activo and not e.activo then raise exception 'La ficha está inactiva: actívala antes de reactivar el acceso.' using errcode = '23514'; end if;
  perform privado.exigir_texto(p_motivo, 10, 'Explica el motivo con al menos 10 caracteres.');
  update public.empleados set acceso_activo = p_activo where id = e.id;
  if not p_activo then update public.invitaciones set estado = 'Revocada' where empleado_id = e.id and estado = 'Enviada'; end if;
  insert into public.cambios_acceso (empleado_id, accion, actor_id, motivo)
  values (e.id, case when p_activo then 'Reactivado'::public.accion_acceso else 'Desactivado'::public.accion_acceso end, v_actor, trim(p_motivo));
  return e.auth_user_id;
end $$;

-- Recuperación: qué estado debe tener la cuenta en Supabase Auth según la base. La Edge Function
-- lo aplica (acción «sincronizar») cuando un bloqueo o desbloqueo anterior falló en Auth. Es
-- idempotente: se puede repetir sin efectos secundarios. La base manda: sin ficha activa o sin
-- acceso activo, la cuenta debe quedar bloqueada.
create function public.acceso_estado_auth(p_actor_auth uuid, p_empleado uuid) returns table (auth_user_id uuid, bloquear boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := privado.exigir_rrhh_por_auth(p_actor_auth);
  e public.empleados;
begin
  select * into e from public.empleados where id = p_empleado;
  if not found then raise exception 'La ficha no existe.' using errcode = 'P0002'; end if;
  if e.id = v_actor then raise exception 'No puedes desactivar ni reactivar tu propia cuenta.' using errcode = '42501'; end if;
  if e.auth_user_id is null then raise exception 'Esta persona todavía no tiene una cuenta en Supabase Auth.' using errcode = '23514'; end if;
  return query select e.auth_user_id, not (e.activo and e.acceso_activo);
end $$;

-- ---------------------------------------------------------------------
-- 5. Permisos de ejecución (todo lo nuevo nace sin permisos)
-- ---------------------------------------------------------------------
revoke all on function public.mi_cuenta(), public.estado_accesos(),
  public.crear_empleado(text, text, integer, smallint, public.rol_app, uuid, date, integer),
  public.acceso_preparar_invitacion(uuid, uuid, boolean, integer), public.acceso_anular_invitacion(uuid, uuid),
  public.acceso_cambiar(uuid, uuid, boolean, text), public.acceso_estado_auth(uuid, uuid),
  privado.exigir_rrhh_por_auth(uuid), privado.proteger_invitacion(), privado.bloquear_accesos(), privado.conservar_rrhh()
  from public, anon, authenticated;
grant execute on function public.mi_cuenta(), public.estado_accesos(),
  public.crear_empleado(text, text, integer, smallint, public.rol_app, uuid, date, integer) to authenticated;
grant execute on function public.acceso_preparar_invitacion(uuid, uuid, boolean, integer), public.acceso_anular_invitacion(uuid, uuid),
  public.acceso_cambiar(uuid, uuid, boolean, text), public.acceso_estado_auth(uuid, uuid), privado.exigir_rrhh_por_auth(uuid) to service_role;
grant select on public.invitaciones, public.cambios_acceso to service_role;

commit;
