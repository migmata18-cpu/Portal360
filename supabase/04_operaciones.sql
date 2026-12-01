-- =====================================================================
-- Portal360 | 04 de 09: operaciones transaccionales (funciones RPC)
-- Ejecutar después de 03_funciones.sql.
-- Cada función: valida la identidad con auth.uid(), bloquea las filas que modifica,
-- aplica las reglas de negocio en la base y registra el historial. Si algo falla,
-- la operación completa se revierte.
-- =====================================================================
begin;

-- Texto sensible que no puede medirse, condicionarse ni penalizarse.
create function privado.es_sensible(p_texto text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_texto, '') ~* 'm[ée]dic|maternidad|paternidad|embaraz|lactancia|duelo|reposo|vacacion|diagn[óo]stic|enfermedad|discapacidad|ausencias? protegid|licencia|sindical|religi|pol[íi]tic'
$$;

-- =====================================================================
-- Empleados
-- =====================================================================
create function public.guardar_avatar(p_color smallint, p_estilo smallint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_sesion();
begin
  if p_color not between 0 and 5 or p_estilo not between 0 and 3 then raise exception 'Elige un personaje de la lista.' using errcode = '22023'; end if;
  update public.empleados set avatar_color = p_color, avatar_estilo = p_estilo where id = v_yo;
end $$;

-- RR. HH. actualiza fichas ajenas; nunca su propio estado ni su saldo.
create function public.actualizar_empleado(p_id uuid, p_nombre text, p_cargo_id integer, p_departamento_id smallint,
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

-- El rol se cambia aparte y nunca sobre la propia cuenta.
create function public.cambiar_rol(p_id uuid, p_rol public.rol_app) returns void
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

create function public.registrar_incidencia(p_empleado uuid, p_tipo public.tipo_incidencia, p_fecha date, p_descripcion text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); v_id uuid;
begin
  if p_empleado = v_yo then raise exception 'No puedes registrar incidencias propias.' using errcode = '42501'; end if;
  if p_fecha > privado.hoy() then raise exception 'La fecha no puede ser futura.' using errcode = '22023'; end if;
  if not exists (select 1 from public.empleados where id = p_empleado and activo) then raise exception 'El empleado no existe o está inactivo.' using errcode = 'P0002'; end if;
  insert into public.incidencias (empleado_id, tipo, fecha, descripcion, registrada_por)
  values (p_empleado, p_tipo, p_fecha, privado.exigir_texto(p_descripcion, 10, 'Describe la incidencia con al menos 10 caracteres.'), v_yo)
  returning id into v_id;
  return v_id;
end $$;

-- =====================================================================
-- Solicitudes de permisos y vacaciones
-- =====================================================================
create function public.crear_solicitud(p_tipo public.tipo_solicitud, p_desde date, p_hasta date, p_motivo text,
  p_urgente boolean default false, p_plan_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_sesion();
  v_saldo integer;
  v_cfg public.config_permisos;
  v_dias integer;
  v_comprometidos integer;
  v_id uuid;
begin
  -- Bloquea la ficha: dos envíos simultáneos no pueden usar el mismo saldo.
  select dias_vacaciones into v_saldo from public.empleados where id = v_yo for update;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then raise exception 'La fecha final debe ser igual o posterior a la inicial.' using errcode = '22023'; end if;
  if p_hasta > p_desde + 365 then raise exception 'El período no puede superar un año.' using errcode = '22023'; end if;
  perform privado.exigir_texto(p_motivo, 10, 'Describe el motivo con al menos 10 caracteres.');
  select * into v_cfg from public.config_permisos where tipo = p_tipo;
  if p_desde < privado.hoy() and (p_tipo = 'Vacaciones' or not coalesce(v_cfg.protegido, false) or p_desde < privado.hoy() - v_cfg.retroactivo_dias) then
    raise exception 'La fecha de inicio no puede estar en el pasado.' using errcode = '22023';
  end if;
  v_dias := privado.dias_habiles(p_desde, p_hasta);
  if v_dias = 0 then raise exception 'El período debe incluir al menos un día hábil.' using errcode = '22023'; end if;
  if p_tipo = 'Vacaciones' then
    select coalesce(sum(privado.dias_habiles(desde, hasta)), 0) into v_comprometidos
    from public.solicitudes where empleado_id = v_yo and tipo = 'Vacaciones' and estado = 'Pendiente';
    if v_dias > v_saldo - v_comprometidos then
      raise exception 'No hay saldo suficiente: quedan % días disponibles.', greatest(v_saldo - v_comprometidos, 0) using errcode = '23514';
    end if;
  end if;
  begin
    insert into public.solicitudes (empleado_id, tipo, desde, hasta, motivo, urgente, plan_id)
    values (v_yo, p_tipo, p_desde, p_hasta, trim(p_motivo), coalesce(p_urgente, false) and p_tipo <> 'Vacaciones', p_plan_id)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Ya tienes una solicitud en esas fechas.' using errcode = '23P01';
  end;
  perform privado.evento('solicitud', v_id, v_yo, 'Solicitud enviada', case when p_urgente and p_tipo <> 'Vacaciones' then 'Marcada como urgente' end);
  return v_id;
end $$;

-- Planificación por tramos: todo o nada (1 a 3 tramos).
create function public.planificar_vacaciones(p_desdes date[], p_hastas date[], p_motivo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_plan uuid := gen_random_uuid(); n integer := coalesce(cardinality(p_desdes), 0);
begin
  if n < 1 or n > 3 or n <> coalesce(cardinality(p_hastas), 0) then raise exception 'Planifica entre 1 y 3 períodos.' using errcode = '22023'; end if;
  for i in 1..n loop
    perform public.crear_solicitud('Vacaciones', p_desdes[i], p_hastas[i], p_motivo, false, case when n > 1 then v_plan end);
  end loop;
  return v_plan;
end $$;

-- Aprobar descuenta el saldo una sola vez: la solicitud y la ficha se bloquean.
create function public.resolver_solicitud(p_id uuid, p_aprobar boolean, p_comentario text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  s public.solicitudes;
  v_saldo integer;
  v_dias integer;
  r record;
  v_ext uuid;
begin
  select * into s from public.solicitudes where id = p_id for update;
  if not found or s.estado <> 'Pendiente' then raise exception 'La solicitud ya no está pendiente.' using errcode = '23514'; end if;
  if s.empleado_id = v_yo then raise exception 'No puedes resolver tu propia solicitud.' using errcode = '42501'; end if;
  if not p_aprobar and char_length(trim(coalesce(p_comentario, ''))) < 5 then raise exception 'Explica el motivo del rechazo.' using errcode = '22023'; end if;
  if p_aprobar and s.tipo = 'Vacaciones' then
    select dias_vacaciones into v_saldo from public.empleados where id = s.empleado_id for update;
    v_dias := privado.dias_habiles(s.desde, s.hasta);
    if v_saldo < v_dias then raise exception 'No hay saldo suficiente: quedan % días.', v_saldo using errcode = '23514'; end if;
    update public.empleados set dias_vacaciones = dias_vacaciones - v_dias where id = s.empleado_id;
  end if;
  update public.solicitudes set estado = case when p_aprobar then 'Aprobada'::public.estado_solicitud else 'Rechazada' end,
    resuelta_por = v_yo, resuelta_en = now(), comentario = nullif(trim(coalesce(p_comentario, '')), '')
  where id = p_id;
  perform privado.evento('solicitud', p_id, v_yo, case when p_aprobar then 'Solicitud aprobada' else 'Solicitud rechazada' end, p_comentario);
  -- Una ausencia protegida nunca penaliza la inducción: amplía sus plazos automáticamente.
  if p_aprobar and exists (select 1 from public.config_permisos where tipo = s.tipo and protegido) then
    for r in
      select ru.id, ru.inicio + 29 + coalesce((select sum(dias) from public.extensiones_plazo x where x.ruta_id = ru.id), 0)::integer as fin, ru.inicio
      from public.rutas_induccion ru
      where ru.empleado_id = s.empleado_id
        and exists (select 1 from public.ruta_etapas e join public.ruta_tareas t on t.etapa_id = e.id where e.ruta_id = ru.id and t.estado <> 'Validada')
    loop
      v_dias := least(s.hasta, r.fin) - greatest(s.desde, r.inicio) + 1;
      if v_dias > 0 then
        insert into public.extensiones_plazo (ruta_id, dias, atribuible, actor_id) values (r.id, v_dias, 'Ausencia protegida', v_yo) returning id into v_ext;
        insert into public.extension_motivos (extension_id, motivo) values (v_ext, 'Extensión automática por una ausencia protegida aprobada.');
        perform privado.evento('ruta', r.id, v_yo, format('Plazo extendido %s días', v_dias), 'Ausencia protegida', true);
      end if;
    end loop;
  end if;
end $$;

-- =====================================================================
-- Soportes documentales de permisos
-- =====================================================================
create function public.registrar_soporte(p_solicitud uuid, p_ruta_archivo text, p_nombre text, p_tamano integer, p_tipo_mime text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_sesion();
  s public.solicitudes;
  v_cfg public.config_permisos;
  v_ultimo public.soportes;
  v_id uuid;
begin
  select * into s from public.solicitudes where id = p_solicitud for update;
  if not found or s.empleado_id <> v_yo then raise exception 'Solo la persona solicitante puede cargar el soporte.' using errcode = '42501'; end if;
  select * into v_cfg from public.config_permisos where tipo = s.tipo;
  if not coalesce(v_cfg.requiere_soporte, false) or s.estado <> 'Aprobada' or privado.hoy() < s.desde then
    raise exception 'El soporte se carga cuando el permiso está aprobado y ha comenzado.' using errcode = '23514';
  end if;
  if p_ruta_archivo is null or split_part(p_ruta_archivo, '/', 1) <> v_yo::text then
    raise exception 'El archivo debe estar en tu carpeta privada.' using errcode = '42501';
  end if;
  select * into v_ultimo from public.soportes where solicitud_id = p_solicitud order by version desc limit 1;
  if found and v_ultimo.estado <> 'Rechazado' then raise exception 'Ya hay un soporte en curso; espera la revisión.' using errcode = '23514'; end if;
  insert into public.soportes (solicitud_id, empleado_id, version, ruta_archivo, nombre_archivo, tamano, tipo_mime, fuera_de_plazo)
  values (p_solicitud, v_yo, coalesce(v_ultimo.version, 0) + 1, p_ruta_archivo, trim(p_nombre), p_tamano, p_tipo_mime, privado.hoy() > s.hasta + v_cfg.plazo_dias)
  returning id into v_id;
  perform privado.evento('solicitud', p_solicitud, v_yo, format('Soporte cargado (versión %s)', coalesce(v_ultimo.version, 0) + 1), trim(p_nombre), true);
  return v_id;
end $$;

create function public.revisar_soporte(p_id uuid, p_accion text, p_observacion text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  d public.soportes;
  v_siguiente public.estado_soporte;
begin
  select * into d from public.soportes where id = p_id for update;
  if not found then raise exception 'El soporte no existe.' using errcode = 'P0002'; end if;
  if d.empleado_id = v_yo then raise exception 'No puedes revisar tus propios soportes.' using errcode = '42501'; end if;
  v_siguiente := case
    when p_accion = 'iniciar' and d.estado = 'Cargado' then 'En revisión'
    when p_accion = 'validar' and d.estado in ('Cargado', 'En revisión') then 'Validado'
    when p_accion = 'rechazar' and d.estado in ('Cargado', 'En revisión') then 'Rechazado' end;
  if v_siguiente is null then raise exception 'Ese soporte ya fue revisado.' using errcode = '23514'; end if;
  if p_accion = 'rechazar' and char_length(trim(coalesce(p_observacion, ''))) < 5 then raise exception 'Explica por qué se rechaza el soporte.' using errcode = '22023'; end if;
  update public.soportes set estado = v_siguiente, observacion = coalesce(nullif(trim(p_observacion), ''), observacion),
    revisado_por = case when p_accion <> 'iniciar' then v_yo end, revisado_en = case when p_accion <> 'iniciar' then now() end
  where id = p_id;
  perform privado.evento('solicitud', d.solicitud_id, v_yo,
    case p_accion when 'iniciar' then 'Revisión del soporte iniciada' when 'validar' then 'Soporte validado' else 'Soporte rechazado' end, p_observacion, true);
end $$;

-- =====================================================================
-- Inducción: doble validación y reconocimientos
-- =====================================================================
create function privado.limite_etapa(p_ruta uuid, p_dia smallint) returns date
language sql stable security definer set search_path = '' as $$
  select r.inicio + p_dia - 1 + coalesce((select sum(dias) from public.extensiones_plazo x where x.ruta_id = r.id), 0)::integer
  from public.rutas_induccion r where r.id = p_ruta
$$;

create function privado.ruta_de_tarea(p_tarea uuid) returns public.rutas_induccion
language sql stable security definer set search_path = '' as $$
  select r.* from public.ruta_tareas t join public.ruta_etapas e on e.id = t.etapa_id join public.rutas_induccion r on r.id = e.ruta_id where t.id = p_tarea
$$;

create function public.asignar_induccion(p_empleado uuid, p_plantilla uuid, p_inicio date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  p public.plantillas_induccion;
  v_ruta uuid;
  e record;
  v_etapa uuid;
begin
  if p_empleado = v_yo then raise exception 'No puedes asignarte tu propia inducción.' using errcode = '42501'; end if;
  if not exists (select 1 from public.empleados where id = p_empleado and activo) then raise exception 'El empleado no existe o está inactivo.' using errcode = 'P0002'; end if;
  select * into p from public.plantillas_induccion where id = p_plantilla;
  if not found then raise exception 'Selecciona una plantilla.' using errcode = 'P0002'; end if;
  if p_inicio < privado.hoy() - 30 or p_inicio > privado.hoy() + 90 then raise exception 'El inicio debe estar entre hace 30 días y dentro de 90 días.' using errcode = '22023'; end if;
  perform 1 from public.empleados where id = p_empleado for update;
  if exists (select 1 from public.rutas_induccion r join public.ruta_etapas re on re.ruta_id = r.id join public.ruta_tareas t on t.etapa_id = re.id
             where r.empleado_id = p_empleado and t.estado <> 'Validada') then
    raise exception 'La persona ya tiene una inducción en curso.' using errcode = '23514';
  end if;
  insert into public.rutas_induccion (empleado_id, plantilla_id, plantilla_nombre, plantilla_version, inicio, cohorte)
  values (p_empleado, p.id, p.nombre, p.version, p_inicio, to_char(p_inicio, 'YYYY-MM')) returning id into v_ruta;
  -- Copia de la plantilla: los cambios posteriores no alteran la ruta.
  for e in select * from public.plantilla_etapas where plantilla_id = p.id order by orden loop
    insert into public.ruta_etapas (ruta_id, clave, orden, dia, nombre, objetivo, explicacion, instrucciones, criterios, revisor)
    values (v_ruta, e.clave, e.orden, e.dia, e.nombre, e.objetivo, e.explicacion, e.instrucciones, e.criterios, e.revisor) returning id into v_etapa;
    insert into public.ruta_tareas (etapa_id, clave, orden, titulo, descripcion, evidencia, restringida)
    select v_etapa, clave, orden, titulo, descripcion, evidencia, restringida from public.plantilla_tareas where etapa_id = e.id;
  end loop;
  perform privado.evento('ruta', v_ruta, v_yo, 'Inducción asignada', p.nombre);
  return v_ruta;
end $$;

-- Primera validación: la persona en inducción marca su tarea.
create function public.entregar_tarea(p_tarea uuid, p_nota text default '', p_ruta_archivo text default null, p_nombre text default null,
  p_tamano integer default null, p_tipo_mime text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_sesion();
  t public.ruta_tareas;
  r public.rutas_induccion;
begin
  select * into t from public.ruta_tareas where id = p_tarea for update;
  if not found then raise exception 'La tarea no existe.' using errcode = 'P0002'; end if;
  r := privado.ruta_de_tarea(p_tarea);
  if r.empleado_id <> v_yo then raise exception 'Solo la persona en inducción puede marcar sus tareas.' using errcode = '42501'; end if;
  if privado.hoy() < r.inicio then raise exception 'La inducción aún no ha comenzado.' using errcode = '23514'; end if;
  if t.estado not in ('Pendiente', 'Corrección') then raise exception 'Esta tarea ya fue entregada.' using errcode = '23514'; end if;
  if t.evidencia <> '' and p_ruta_archivo is null then raise exception 'Adjunta la evidencia: %.', t.evidencia using errcode = '22023'; end if;
  if p_ruta_archivo is not null and split_part(p_ruta_archivo, '/', 1) <> v_yo::text then raise exception 'El archivo debe estar en tu carpeta privada.' using errcode = '42501'; end if;
  if char_length(coalesce(p_nota, '')) > 300 then raise exception 'La nota admite hasta 300 caracteres.' using errcode = '22023'; end if;
  insert into public.ruta_tarea_detalle (tarea_id, ruta_archivo, nombre_archivo, tamano, tipo_mime, nota)
  values (p_tarea, p_ruta_archivo, p_nombre, p_tamano, p_tipo_mime, nullif(trim(coalesce(p_nota, '')), ''))
  on conflict (tarea_id) do update set ruta_archivo = excluded.ruta_archivo, nombre_archivo = excluded.nombre_archivo, tamano = excluded.tamano,
    tipo_mime = excluded.tipo_mime, nota = excluded.nota;
  update public.ruta_tareas set estado = 'Realizada', entregada_en = now() where id = p_tarea;
  perform privado.evento('ruta', r.id, v_yo, case when t.correcciones > 0 then 'Tarea entregada de nuevo' else 'Tarea marcada como realizada' end, t.titulo);
end $$;

create function public.observar_tarea(p_tarea uuid, p_texto text, p_conformidad boolean default false, p_ruta_archivo text default null, p_nombre text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_sesion();
  t public.ruta_tareas;
  r public.rutas_induccion;
begin
  select * into t from public.ruta_tareas where id = p_tarea for update;
  if not found then raise exception 'La tarea no existe.' using errcode = 'P0002'; end if;
  r := privado.ruta_de_tarea(p_tarea);
  if not privado.es_supervisor_de(r.empleado_id) then raise exception 'Solo el supervisor directo puede aportar observaciones.' using errcode = '42501'; end if;
  if p_conformidad and t.estado = 'Validada' then raise exception 'La tarea ya fue validada.' using errcode = '23514'; end if;
  if p_ruta_archivo is not null and split_part(p_ruta_archivo, '/', 1) <> r.empleado_id::text then raise exception 'La evidencia debe guardarse en la carpeta de la persona.' using errcode = '42501'; end if;
  insert into public.tarea_observaciones (tarea_id, actor_id, texto, conformidad, ruta_archivo, nombre_archivo)
  values (p_tarea, v_yo, privado.exigir_texto(p_texto, 5, 'Escribe una observación de al menos 5 caracteres.'), coalesce(p_conformidad, false), p_ruta_archivo, p_nombre);
  perform privado.evento('ruta', r.id, v_yo, case when p_conformidad then 'Conformidad del supervisor' else 'Observación del supervisor' end, t.titulo);
end $$;

-- Reconocimientos automáticos de una cohorte. Cada uno se registra una sola vez.
create function privado.otorgar_reconocimientos(p_cohorte text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_max smallint := (select max_correcciones from public.configuracion where id = 1);
  r record;
  v_campeon uuid;
  v_fin timestamptz;
begin
  for r in
    with tareas as (
      select ru.id as ruta_id, ru.empleado_id, ru.cohorte, ru.plantilla_nombre, t.estado, t.entregada_en, t.correcciones,
             t.entregada_en is not null and privado.fecha_local(t.entregada_en) <= privado.limite_etapa(ru.id, e.dia) as a_tiempo
      from public.rutas_induccion ru join public.ruta_etapas e on e.ruta_id = ru.id join public.ruta_tareas t on t.etapa_id = e.id
      where ru.cohorte = p_cohorte)
    select ruta_id, empleado_id, cohorte, max(plantilla_nombre) as plantilla, bool_and(estado = 'Validada') as completa,
           bool_and(a_tiempo) as a_tiempo, sum(correcciones) as correcciones, max(entregada_en) as ultima,
           bool_and(estado in ('Realizada', 'Validada')) as entregada
    from tareas group by ruta_id, empleado_id, cohorte
  loop
    if r.completa then
      insert into public.reconocimientos_induccion (empleado_id, tipo, ruta_id, cohorte, detalle)
      values (r.empleado_id, 'Inducción completada', r.ruta_id, r.cohorte, format('Completó la %s.', lower(r.plantilla)))
      on conflict (ruta_id, tipo) do nothing;
      if found then perform privado.evento('ruta', r.ruta_id, null, 'Reconocimiento otorgado', 'Inducción completada'); end if;
      if r.a_tiempo and r.correcciones <= v_max then
        insert into public.reconocimientos_induccion (empleado_id, tipo, ruta_id, cohorte, detalle)
        values (r.empleado_id, 'Onboarding Estrella', r.ruta_id, r.cohorte, format('Completó todas las etapas a tiempo con %s correcciones (máximo permitido: %s).', r.correcciones, v_max))
        on conflict (ruta_id, tipo) do nothing;
        if found then perform privado.evento('ruta', r.ruta_id, null, 'Reconocimiento otorgado', 'Onboarding Estrella'); end if;
      end if;
    end if;
  end loop;
  -- Campeón: primera ruta de la cohorte completa a tiempo, según su última entrega (no según la validación).
  -- Si alguien entregó todo antes y espera validación, el título queda en suspenso.
  if exists (select 1 from public.reconocimientos_induccion where cohorte = p_cohorte and tipo = 'Campeón de inducción') then return; end if;
  with resumen as (
    select ru.id as ruta_id, ru.empleado_id, bool_and(t.estado = 'Validada') as completa, bool_and(t.estado in ('Realizada', 'Validada')) as entregada,
           bool_and(t.entregada_en is not null and privado.fecha_local(t.entregada_en) <= privado.limite_etapa(ru.id, e.dia)) as a_tiempo, max(t.entregada_en) as ultima
    from public.rutas_induccion ru join public.ruta_etapas e on e.ruta_id = ru.id join public.ruta_tareas t on t.etapa_id = e.id
    where ru.cohorte = p_cohorte group by ru.id, ru.empleado_id)
  select ruta_id, ultima into v_campeon, v_fin from resumen where completa and a_tiempo order by ultima limit 1;
  if v_campeon is null then return; end if;
  if exists (
    with resumen as (
      select ru.id as ruta_id, bool_and(t.estado = 'Validada') as completa, bool_and(t.estado in ('Realizada', 'Validada')) as entregada,
             bool_and(t.entregada_en is not null and privado.fecha_local(t.entregada_en) <= privado.limite_etapa(ru.id, e.dia)) as a_tiempo, max(t.entregada_en) as ultima
      from public.rutas_induccion ru join public.ruta_etapas e on e.ruta_id = ru.id join public.ruta_tareas t on t.etapa_id = e.id
      where ru.cohorte = p_cohorte group by ru.id)
    select 1 from resumen where not completa and entregada and a_tiempo and ultima < v_fin) then return; end if;
  begin
    insert into public.reconocimientos_induccion (empleado_id, tipo, ruta_id, cohorte, detalle)
    select empleado_id, 'Campeón de inducción', id, cohorte, format('Primera persona de la cohorte %s en completar el recorrido a tiempo.', cohorte)
    from public.rutas_induccion where id = v_campeon;
    perform privado.evento('ruta', v_campeon, null, 'Reconocimiento otorgado', 'Campeón de inducción');
  exception when unique_violation then null; -- otra transacción simultánea ya lo otorgó
  end;
end $$;

-- Segunda validación: solo RR. HH., nunca sobre su propia inducción.
create function public.revisar_tarea(p_tarea uuid, p_aprobar boolean, p_observacion text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  t public.ruta_tareas;
  e public.ruta_etapas;
  r public.rutas_induccion;
  v_sup public.empleados;
begin
  select * into t from public.ruta_tareas where id = p_tarea for update;
  if not found then raise exception 'La tarea no existe.' using errcode = 'P0002'; end if;
  select * into e from public.ruta_etapas where id = t.etapa_id;
  r := privado.ruta_de_tarea(p_tarea);
  if r.empleado_id = v_yo then raise exception 'No puedes validar tus propias tareas.' using errcode = '42501'; end if;
  if t.estado <> 'Realizada' then raise exception 'La tarea no está pendiente de validación.' using errcode = '23514'; end if;
  if not p_aprobar and char_length(trim(coalesce(p_observacion, ''))) < 5 then raise exception 'Explica qué debe corregir la persona.' using errcode = '22023'; end if;
  if p_aprobar and e.revisor = 'Supervisor y RR. HH.' then
    select s.* into v_sup from public.empleados p join public.empleados s on s.id = p.supervisor_id where p.id = r.empleado_id;
    if v_sup.id is not null and v_sup.activo and v_sup.id <> v_yo
       and not exists (select 1 from public.tarea_observaciones o where o.tarea_id = p_tarea and o.conformidad and o.actor_id = v_sup.id) then
      raise exception 'Falta la conformidad del supervisor (%).', v_sup.nombre using errcode = '23514';
    end if;
  end if;
  if p_aprobar then
    update public.ruta_tareas set estado = 'Validada', validada_por = v_yo, validada_en = now() where id = p_tarea;
  else
    update public.ruta_tareas set estado = 'Corrección', correcciones = correcciones + 1 where id = p_tarea;
  end if;
  insert into public.ruta_tarea_detalle (tarea_id, observacion) values (p_tarea, nullif(trim(coalesce(p_observacion, '')), ''))
  on conflict (tarea_id) do update set observacion = coalesce(excluded.observacion, public.ruta_tarea_detalle.observacion);
  perform privado.evento('ruta', r.id, v_yo, case when p_aprobar then 'Tarea validada' else 'Corrección solicitada' end,
    concat_ws(': ', t.titulo, nullif(trim(coalesce(p_observacion, '')), '')), t.restringida);
  perform privado.otorgar_reconocimientos(r.cohorte);
end $$;

create function public.extender_plazo(p_ruta uuid, p_dias smallint, p_atribuible public.atribuible, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  r public.rutas_induccion;
  v_ext uuid;
begin
  select * into r from public.rutas_induccion where id = p_ruta for update;
  if not found then raise exception 'La inducción no existe.' using errcode = 'P0002'; end if;
  if r.empleado_id = v_yo then raise exception 'No puedes extender tu propia inducción.' using errcode = '42501'; end if;
  if not exists (select 1 from public.ruta_etapas e join public.ruta_tareas t on t.etapa_id = e.id where e.ruta_id = p_ruta and t.estado <> 'Validada') then
    raise exception 'La inducción ya está completa.' using errcode = '23514';
  end if;
  if p_dias not between 1 and 30 then raise exception 'La extensión debe ser de 1 a 30 días.' using errcode = '22023'; end if;
  insert into public.extensiones_plazo (ruta_id, dias, atribuible, actor_id) values (p_ruta, p_dias, p_atribuible, v_yo) returning id into v_ext;
  insert into public.extension_motivos (extension_id, motivo) values (v_ext, privado.exigir_texto(p_motivo, 10, 'Justifica la extensión con al menos 10 caracteres.'));
  perform privado.evento('ruta', p_ruta, v_yo, format('Plazo extendido %s días', p_dias), format('%s: %s', p_atribuible, trim(p_motivo)), true);
end $$;

create function public.anular_reconocimiento_induccion(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); x public.reconocimientos_induccion;
begin
  select * into x from public.reconocimientos_induccion where id = p_id for update;
  if not found or x.anulado_en is not null then raise exception 'El reconocimiento no existe o ya fue anulado.' using errcode = '23514'; end if;
  if x.empleado_id = v_yo then raise exception 'No puedes anular tus propios reconocimientos.' using errcode = '42501'; end if;
  update public.reconocimientos_induccion set anulado_en = now(), anulado_por = v_yo,
    anulado_motivo = privado.exigir_texto(p_motivo, 10, 'Justifica la anulación con al menos 10 caracteres.') where id = p_id;
  perform privado.evento('ruta', x.ruta_id, v_yo, 'Reconocimiento anulado', format('%s: %s', x.tipo, trim(p_motivo)));
end $$;

-- =====================================================================
-- Matrices y planes: activación con validación y versión histórica
-- =====================================================================
create function privado.contenido_matriz(p_matriz uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'nombre', m.nombre, 'version', m.version, 'indicadores', coalesce((
    select jsonb_agg(jsonb_build_object('id', i.clave, 'nombre', i.nombre, 'descripcion', i.descripcion, 'objetivo', i.objetivo, 'tipo', i.tipo,
      'unidad', i.unidad, 'meta', i.meta, 'sentido', i.sentido, 'peso', i.peso, 'criterio', i.criterio, 'evidencia', i.evidencia, 'responsable', i.responsable) order by i.orden)
    from public.matriz_indicadores i where i.matriz_id = m.id), '[]'::jsonb))
  from public.matrices m where m.id = p_matriz
$$;

create function public.activar_matriz(p_id uuid, p_revision_confirmada boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  m public.matrices;
  v_suma numeric;
  v_n integer;
begin
  -- El filtro de palabras no basta: activar exige una revisión humana.
  if not coalesce(p_revision_confirmada, false) then raise exception 'Confirma que revisaste que ningún indicador mide información sensible.' using errcode = '22023'; end if;
  select * into m from public.matrices where id = p_id for update;
  if not found then raise exception 'La matriz no existe.' using errcode = 'P0002'; end if;
  select coalesce(sum(peso), 0), count(*) into v_suma, v_n from public.matriz_indicadores where matriz_id = p_id;
  if v_n not between 1 and 12 then raise exception 'La matriz debe tener entre 1 y 12 indicadores.' using errcode = '23514'; end if;
  if v_suma <> 100 then raise exception 'No se puede activar: las ponderaciones deben sumar exactamente 100 %% (ahora suman %).', v_suma using errcode = '23514'; end if;
  if exists (select 1 from public.matriz_indicadores where matriz_id = p_id and privado.es_sensible(concat_ws(' ', nombre, descripcion, objetivo, criterio))) then
    raise exception 'No se pueden evaluar permisos médicos, maternidad, duelo, ausencias protegidas ni información sensible.' using errcode = '23514';
  end if;
  perform set_config('portal360.activando', 'si', true);
  update public.matrices set estado = 'Activa', version = case when exists (select 1 from public.matriz_versiones where matriz_id = p_id) then version + 1 else version end,
    actualizada = privado.hoy() where id = p_id;
  perform set_config('portal360.activando', '', true);
  insert into public.matriz_versiones (matriz_id, version, contenido, guardada_por)
  select p_id, version, privado.contenido_matriz(p_id), v_yo from public.matrices where id = p_id
  on conflict (matriz_id, version) do nothing;
  return (select version from public.matrices where id = p_id);
end $$;

-- Copia del plan con la misma forma que usa la aplicación (CopiaPlan), para congelarla en cada bono.
create function privado.contenido_plan(p_plan uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'nombre', p.nombre, 'descripcion', p.descripcion, 'alcance', p.alcance,
    'departamento', d.nombre, 'cargo', c.nombre, 'empleadoId', p.empleado_id, 'periodicidad', p.periodicidad,
    'vigenciaDesde', p.vigencia_desde, 'vigenciaHasta', p.vigencia_hasta, 'montoMaximo', p.monto_maximo, 'moneda', p.moneda,
    'variables', coalesce((select jsonb_agg(jsonb_build_object('id', v.clave, 'tipo', v.tipo, 'peso', v.peso, 'meta', v.meta, 'penalizacion', v.penalizacion) order by v.clave)
                           from public.plan_variables v where v.plan_id = p.id), '[]'::jsonb),
    'condiciones', coalesce((select jsonb_agg(jsonb_build_object('id', x.clave, 'tipo', x.tipo, 'valor', x.valor, 'descripcion', x.descripcion) order by x.clave)
                             from public.plan_condiciones x where x.plan_id = p.id), '[]'::jsonb),
    'modalidad', p.modalidad, 'metaFija', p.meta_fija,
    'escala', coalesce((select jsonb_agg(jsonb_build_object('desde', t.desde, 'porcentaje', t.porcentaje) order by t.desde desc)
                        from public.plan_tramos t where t.plan_id = p.id), '[]'::jsonb),
    'redondeo', p.redondeo, 'modoRedondeo', p.modo_redondeo, 'revisor', 'Recursos Humanos', 'aprobador', 'Recursos Humanos (otra persona)', 'version', p.version)
  from public.planes_bono p left join public.departamentos d on d.id = p.departamento_id left join public.cargos c on c.id = p.cargo_id
  where p.id = p_plan
$$;

create function public.activar_plan(p_id uuid, p_revision_confirmada boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  p public.planes_bono;
  v_suma numeric;
  v_n integer;
begin
  if not coalesce(p_revision_confirmada, false) then raise exception 'Confirma que revisaste que el plan no condiciona ni penaliza permisos, ausencias protegidas ni datos sensibles.' using errcode = '22023'; end if;
  select * into p from public.planes_bono where id = p_id for update;
  if not found then raise exception 'El plan no existe.' using errcode = 'P0002'; end if;
  select coalesce(sum(peso), 0), count(*) into v_suma, v_n from public.plan_variables where plan_id = p_id;
  if v_n not between 1 and 6 then raise exception 'El plan debe tener entre 1 y 6 variables.' using errcode = '23514'; end if;
  if v_suma <> 100 then raise exception 'No se puede activar: las ponderaciones deben sumar exactamente 100 %% (ahora suman %).', v_suma using errcode = '23514'; end if;
  if p.modalidad = 'Escala' and not exists (select 1 from public.plan_tramos where plan_id = p_id) then raise exception 'La escala necesita al menos un tramo.' using errcode = '23514'; end if;
  if privado.es_sensible(concat_ws(' ', p.nombre, p.descripcion, (select string_agg(descripcion, ' ') from public.plan_condiciones where plan_id = p_id))) then
    raise exception 'El plan no puede condicionarse a permisos médicos, reposos, maternidad, duelo, vacaciones, ausencias protegidas ni datos sensibles.' using errcode = '23514';
  end if;
  perform set_config('portal360.activando', 'si', true);
  update public.planes_bono set estado = 'Activa', version = case when exists (select 1 from public.plan_versiones where plan_id = p_id) then version + 1 else version end,
    actualizada = privado.hoy() where id = p_id;
  perform set_config('portal360.activando', '', true);
  insert into public.plan_versiones (plan_id, version, contenido, guardada_por)
  select p_id, version, privado.contenido_plan(p_id), v_yo from public.planes_bono where id = p_id
  on conflict (plan_id, version) do nothing;
  return (select version from public.planes_bono where id = p_id);
end $$;

-- =====================================================================
-- Evaluaciones de desempeño
-- =====================================================================
create function privado.matriz_sugerida(p_empleado uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.matrices m join public.empleados e on e.id = p_empleado
  where m.estado = 'Activa' and (
    (m.alcance = 'Empleado' and m.empleado_id = e.id)
    or (m.alcance = 'Cargo' and m.cargo_id = e.cargo_id and (m.departamento_id is null or m.departamento_id = e.departamento_id))
    or (m.alcance = 'Departamento' and m.departamento_id = e.departamento_id)
    or m.alcance = 'General')
  order by case m.alcance when 'Empleado' then 4 when 'Cargo' then 3 when 'Departamento' then 2 else 1 end desc, m.actualizada desc
  limit 1
$$;

create function public.asignar_evaluaciones(p_ciclo uuid, p_empleados uuid[], p_matriz uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  v_emp uuid;
  e public.empleados;
  v_matriz uuid;
  v_id uuid;
  n integer := 0;
begin
  if not exists (select 1 from public.ciclos where id = p_ciclo and estado = 'Abierto') then raise exception 'Selecciona un ciclo abierto.' using errcode = '23514'; end if;
  if p_matriz is not null and not exists (select 1 from public.matrices where id = p_matriz and estado = 'Activa') then raise exception 'Solo se asignan matrices activas.' using errcode = '23514'; end if;
  foreach v_emp in array (select array_agg(distinct x) from unnest(p_empleados) x) loop
    select * into e from public.empleados where id = v_emp and activo;
    if not found then raise exception 'El empleado no existe o está inactivo.' using errcode = 'P0002'; end if;
    if e.id = v_yo then raise exception 'No puedes asignarte una evaluación a ti misma.' using errcode = '42501'; end if;
    if e.supervisor_id is null or not exists (select 1 from public.empleados where id = e.supervisor_id and activo) then
      raise exception '% no tiene un supervisor directo activo.', e.nombre using errcode = '23514';
    end if;
    v_matriz := coalesce(p_matriz, privado.matriz_sugerida(e.id));
    if v_matriz is null then raise exception 'No hay una matriz activa para %.', e.nombre using errcode = '23514'; end if;
    begin
      insert into public.evaluaciones (ciclo_id, empleado_id, evaluador_id) values (p_ciclo, e.id, e.supervisor_id) returning id into v_id;
    exception when unique_violation then raise exception '% ya tiene una evaluación en este ciclo.', e.nombre using errcode = '23505';
    end;
    insert into public.evaluacion_contenido (evaluacion_id, matriz_id, matriz_copia) values (v_id, v_matriz, privado.contenido_matriz(v_matriz));
    perform privado.evento('evaluacion', v_id, v_yo, 'Evaluación asignada');
    n := n + 1;
  end loop;
  return n;
end $$;

-- Cálculo ponderado de 0 a 100 en la base de datos (mismas reglas que la aplicación).
create function privado.calcular_resultado(p_evaluacion uuid, out puntuacion numeric, out categoria text, out detalle jsonb, out faltantes text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  v_copia jsonb := (select matriz_copia from public.evaluacion_contenido where evaluacion_id = p_evaluacion);
  i jsonb;
  c public.calificaciones;
  v_puntos numeric;
  v_pct numeric;
  v_meta numeric;
  v_suma numeric := 0;
  v_total numeric := 0;
begin
  detalle := '[]'::jsonb; faltantes := '{}';
  for i in select * from jsonb_array_elements(v_copia -> 'indicadores') loop
    v_suma := v_suma + (i ->> 'peso')::numeric;
    select * into c from public.calificaciones where evaluacion_id = p_evaluacion and indicador_clave = i ->> 'id';
    v_puntos := null;
    if i ->> 'tipo' = 'Cualitativo' then
      if c.nota between 1 and 5 then v_puntos := c.nota * 20; end if;
    elsif c.alcanzado is not null then
      v_meta := (i ->> 'meta')::numeric;
      if i ->> 'sentido' = 'Mayor es mejor' then v_pct := c.alcanzado / v_meta * 100;
      elsif c.alcanzado <= v_meta then v_pct := 100;
      else v_pct := v_meta / c.alcanzado * 100; end if;
      v_puntos := round(least(greatest(v_pct, 0), 100), 1);
    end if;
    if v_puntos is null then faltantes := faltantes || (i ->> 'nombre'); continue; end if;
    detalle := detalle || jsonb_build_object('indicadorId', i ->> 'id', 'puntos', v_puntos, 'aporte', round(v_puntos * (i ->> 'peso')::numeric / 100, 1));
    v_total := v_total + v_puntos * (i ->> 'peso')::numeric / 100;
  end loop;
  if v_suma <> 100 then faltantes := array['Las ponderaciones de la matriz no suman 100 %']; end if;
  if cardinality(faltantes) = 0 then
    puntuacion := round(v_total, 1);
    select cd.nombre into categoria from public.categorias_desempeno cd where cd.minimo <= puntuacion order by cd.minimo desc limit 1;
  end if;
end $$;

create function privado.aplicar_borrador(p_evaluacion uuid, p_calificaciones jsonb, p_fortalezas text, p_mejoras text, p_observaciones text) returns public.evaluaciones
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_sesion();
  ev public.evaluaciones;
  v_claves text[];
  c jsonb;
begin
  select * into ev from public.evaluaciones where id = p_evaluacion for update;
  if not found then raise exception 'La evaluación no existe.' using errcode = 'P0002'; end if;
  if ev.empleado_id = v_yo then raise exception 'Nadie puede evaluarse a sí mismo.' using errcode = '42501'; end if;
  -- Solo evalúa el supervisor asignado y solo mientras siga siendo el supervisor directo.
  if ev.evaluador_id <> v_yo or (select supervisor_id from public.empleados where id = ev.empleado_id) is distinct from v_yo then
    raise exception 'Solo el supervisor directo asignado puede evaluar a esta persona.' using errcode = '42501';
  end if;
  if (select estado from public.ciclos where id = ev.ciclo_id) <> 'Abierto' then raise exception 'El ciclo está cerrado.' using errcode = '23514'; end if;
  if ev.estado not in ('Pendiente', 'En progreso', 'Devuelta') then raise exception 'La evaluación ya fue enviada.' using errcode = '23514'; end if;
  select array_agg(x ->> 'id') into v_claves from jsonb_array_elements((select matriz_copia from public.evaluacion_contenido where evaluacion_id = ev.id) -> 'indicadores') x;
  delete from public.calificaciones where evaluacion_id = ev.id;
  for c in select * from jsonb_array_elements(coalesce(p_calificaciones, '[]'::jsonb)) loop
    if not (c ->> 'indicadorId') = any (v_claves) then raise exception 'Hay calificaciones de indicadores que no pertenecen a la matriz.' using errcode = '22023'; end if;
    insert into public.calificaciones (evaluacion_id, indicador_clave, nota, alcanzado, comentario)
    values (ev.id, c ->> 'indicadorId', (c ->> 'nota')::smallint, (c ->> 'alcanzado')::numeric, coalesce(trim(c ->> 'comentario'), ''));
  end loop;
  update public.evaluacion_contenido set fortalezas = trim(coalesce(p_fortalezas, '')), mejoras = trim(coalesce(p_mejoras, '')),
    observaciones = trim(coalesce(p_observaciones, '')) where evaluacion_id = ev.id;
  return ev;
exception when unique_violation then raise exception 'Un indicador solo puede calificarse una vez.' using errcode = '23505';
end $$;

create function public.guardar_evaluacion(p_evaluacion uuid, p_calificaciones jsonb, p_fortalezas text, p_mejoras text, p_observaciones text) returns void
language plpgsql security definer set search_path = '' as $$
declare ev public.evaluaciones;
begin
  ev := privado.aplicar_borrador(p_evaluacion, p_calificaciones, p_fortalezas, p_mejoras, p_observaciones);
  update public.evaluaciones set estado = 'En progreso' where id = ev.id;
  perform privado.evento('evaluacion', ev.id, ev.evaluador_id, 'Borrador guardado');
end $$;

-- El resultado lo calcula siempre la base: el navegador no puede enviarlo hecho.
create function public.enviar_evaluacion(p_evaluacion uuid, p_calificaciones jsonb, p_fortalezas text, p_mejoras text, p_observaciones text) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  ev public.evaluaciones;
  res record;
  v_num smallint;
begin
  ev := privado.aplicar_borrador(p_evaluacion, p_calificaciones, p_fortalezas, p_mejoras, p_observaciones);
  select * into res from privado.calcular_resultado(ev.id);
  if cardinality(res.faltantes) > 0 then raise exception 'Completa: %.', array_to_string(res.faltantes, ', ') using errcode = '22023'; end if;
  if exists (select 1 from public.calificaciones where evaluacion_id = ev.id and nota in (1, 5) and char_length(comentario) < 10) then
    raise exception 'Justifica los niveles 1 y 5 con al menos 10 caracteres.' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_fortalezas, ''))) < 10 or char_length(trim(coalesce(p_mejoras, ''))) < 10 then
    raise exception 'Describe las fortalezas y las oportunidades de mejora (al menos 10 caracteres cada una).' using errcode = '22023';
  end if;
  update public.evaluacion_contenido set puntuacion = res.puntuacion, categoria = res.categoria,
    resultado = jsonb_build_object('puntuacion', res.puntuacion, 'categoria', res.categoria, 'detalle', res.detalle) where evaluacion_id = ev.id;
  select coalesce(max(numero), 0) + 1 into v_num from public.evaluacion_envios where evaluacion_id = ev.id;
  insert into public.evaluacion_envios (evaluacion_id, numero, actor_id, calificaciones, puntuacion, categoria, resultado)
  select ev.id, v_num, ev.evaluador_id, coalesce((select jsonb_agg(to_jsonb(c) - 'evaluacion_id') from public.calificaciones c where c.evaluacion_id = ev.id), '[]'),
         res.puntuacion, res.categoria, jsonb_build_object('detalle', res.detalle);
  update public.evaluaciones set estado = 'Enviada' where id = ev.id;
  perform privado.evento('evaluacion', ev.id, ev.evaluador_id, case when v_num > 1 then 'Evaluación reenviada a RR. HH.' else 'Evaluación enviada a RR. HH.' end, format('%s puntos', res.puntuacion));
  return res.puntuacion;
end $$;

create function public.revisar_evaluacion(p_evaluacion uuid, p_aprobar boolean, p_observacion text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); ev public.evaluaciones;
begin
  select * into ev from public.evaluaciones where id = p_evaluacion for update;
  if not found then raise exception 'La evaluación no existe.' using errcode = 'P0002'; end if;
  if ev.empleado_id = v_yo then raise exception 'No puedes validar tu propia evaluación.' using errcode = '42501'; end if;
  if (select estado from public.ciclos where id = ev.ciclo_id) <> 'Abierto' then raise exception 'El ciclo está cerrado.' using errcode = '23514'; end if;
  if ev.estado <> 'Enviada' then raise exception 'La evaluación no está pendiente de validación.' using errcode = '23514'; end if;
  if not p_aprobar and char_length(trim(coalesce(p_observacion, ''))) < 10 then raise exception 'Explica qué debe revisar el evaluador (al menos 10 caracteres).' using errcode = '22023'; end if;
  if p_aprobar then update public.evaluaciones set estado = 'Validada', validada_por = v_yo, validada_en = now() where id = ev.id;
  else update public.evaluaciones set estado = 'Devuelta' where id = ev.id; end if;
  perform privado.evento('evaluacion', ev.id, v_yo, case when p_aprobar then 'Evaluación validada' else 'Evaluación devuelta' end,
    concat_ws(' ', nullif(trim(coalesce(p_observacion, '')), ''), case when p_aprobar and ev.evaluador_id = v_yo then 'La misma persona evaluó y validó.' end));
end $$;

create function public.cerrar_evaluacion(p_evaluacion uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); ev public.evaluaciones;
begin
  select * into ev from public.evaluaciones where id = p_evaluacion for update;
  if not found or ev.estado <> 'Validada' then raise exception 'Solo se cierran evaluaciones validadas.' using errcode = '23514'; end if;
  if ev.empleado_id = v_yo then raise exception 'No puedes cerrar tu propia evaluación.' using errcode = '42501'; end if;
  update public.evaluaciones set estado = 'Cerrada', cerrada_por = v_yo, cerrada_en = now() where id = ev.id;
  perform privado.evento('evaluacion', ev.id, v_yo, 'Evaluación cerrada y congelada');
end $$;

create function public.cerrar_ciclo(p_ciclo uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); v_abiertas integer; r record;
begin
  perform 1 from public.ciclos where id = p_ciclo and estado = 'Abierto' for update;
  if not found then raise exception 'El ciclo no existe o ya está cerrado.' using errcode = '23514'; end if;
  select count(*) into v_abiertas from public.evaluaciones where ciclo_id = p_ciclo and estado not in ('Validada', 'Cerrada');
  if v_abiertas > 0 then raise exception 'Quedan % evaluaciones sin validar.', v_abiertas using errcode = '23514'; end if;
  for r in select id from public.evaluaciones where ciclo_id = p_ciclo and estado = 'Validada' for update loop
    update public.evaluaciones set estado = 'Cerrada', cerrada_por = v_yo, cerrada_en = now() where id = r.id;
    perform privado.evento('evaluacion', r.id, v_yo, 'Evaluación cerrada y congelada', 'Cierre del ciclo');
  end loop;
  update public.ciclos set estado = 'Cerrado' where id = p_ciclo;
end $$;

create function public.observar_evaluacion(p_evaluacion uuid, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_sesion(); ev public.evaluaciones;
begin
  select * into ev from public.evaluaciones where id = p_evaluacion for update;
  if not found or ev.empleado_id <> v_yo then raise exception 'Solo la persona evaluada puede presentar observaciones.' using errcode = '42501'; end if;
  if ev.estado not in ('Validada', 'Cerrada') then raise exception 'Podrás presentar observaciones cuando RR. HH. valide tu evaluación.' using errcode = '23514'; end if;
  insert into public.evaluacion_observaciones (evaluacion_id, numero, texto)
  values (ev.id, (select coalesce(max(numero), 0) + 1 from public.evaluacion_observaciones where evaluacion_id = ev.id),
          privado.exigir_texto(p_texto, 10, 'Escribe tu observación (al menos 10 caracteres).'));
  perform privado.evento('evaluacion', ev.id, v_yo, 'Observación de la persona evaluada');
end $$;

create function public.responder_observacion(p_evaluacion uuid, p_numero smallint, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh();
begin
  if (select empleado_id from public.evaluaciones where id = p_evaluacion) = v_yo then raise exception 'No puedes responder observaciones de tu propia evaluación.' using errcode = '42501'; end if;
  update public.evaluacion_observaciones set respuesta = privado.exigir_texto(p_texto, 5, 'Escribe una respuesta de al menos 5 caracteres.'), respondida_por = v_yo, respondida_en = now()
  where evaluacion_id = p_evaluacion and numero = p_numero and respuesta is null;
  if not found then raise exception 'La observación no existe o ya fue respondida.' using errcode = '23514'; end if;
  perform privado.evento('evaluacion', p_evaluacion, v_yo, 'Respuesta de RR. HH. a la observación');
end $$;

-- =====================================================================
-- Objetivos
-- =====================================================================
create function public.registrar_avance(p_objetivo uuid, p_valor numeric, p_observacion text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_sesion(); o public.objetivos;
begin
  select * into o from public.objetivos where id = p_objetivo for update;
  if not found then raise exception 'El objetivo no existe.' using errcode = 'P0002'; end if;
  -- El resultado nunca lo registra la propia persona: solo su supervisor directo o RR. HH.
  if o.empleado_id = v_yo or not (privado.es_rrhh() or (o.alcance = 'Empleado' and privado.es_supervisor_de(o.empleado_id))) then
    raise exception 'Solo el supervisor directo o RR. HH. registran avances.' using errcode = '42501';
  end if;
  if p_valor is null or p_valor < 0 or p_valor > 1e9 then raise exception 'El valor alcanzado debe ser un número positivo.' using errcode = '22023'; end if;
  insert into public.objetivo_avances (objetivo_id, actor_id, valor, observacion) values (o.id, v_yo, p_valor, privado.exigir_texto(p_observacion, 5, 'Explica el avance con al menos 5 caracteres.'));
  update public.objetivos set alcanzado = p_valor where id = o.id;
end $$;

create function public.presentar_evidencia_objetivo(p_objetivo uuid, p_ruta_archivo text, p_nombre text, p_tamano integer, p_tipo_mime text, p_nota text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_sesion(); o public.objetivos;
begin
  select * into o from public.objetivos where id = p_objetivo;
  if not found or o.alcance <> 'Empleado' or o.empleado_id <> v_yo then raise exception 'Solo puedes presentar evidencias de tus objetivos individuales.' using errcode = '42501'; end if;
  if split_part(coalesce(p_ruta_archivo, ''), '/', 1) <> v_yo::text then raise exception 'El archivo debe estar en tu carpeta privada.' using errcode = '42501'; end if;
  insert into public.objetivo_evidencias (objetivo_id, actor_id, ruta_archivo, nombre_archivo, tamano, tipo_mime, nota)
  values (o.id, v_yo, p_ruta_archivo, trim(p_nombre), p_tamano, p_tipo_mime, trim(coalesce(p_nota, '')));
end $$;

-- =====================================================================
-- Reconocimientos (distinciones)
-- =====================================================================
create function public.proponer_reconocimiento(p_empleado uuid, p_categoria public.categoria_distincion, p_titulo text, p_motivo text, p_fecha date,
  p_ruta_evidencia text default null, p_nombre_evidencia text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_sesion();
  v_rrhh boolean := privado.es_rrhh();
  v_id uuid;
begin
  if p_empleado = v_yo then raise exception 'No puedes proponerte un reconocimiento.' using errcode = '42501'; end if;
  if not v_rrhh and not privado.es_supervisor_de(p_empleado) then raise exception 'Solo puedes proponer reconocimientos para tus reportes directos.' using errcode = '42501'; end if;
  if p_fecha is null or p_fecha > privado.hoy() or p_fecha < privado.hoy() - 365 then raise exception 'La fecha debe estar dentro del último año y no ser futura.' using errcode = '22023'; end if;
  if p_ruta_evidencia is not null and split_part(p_ruta_evidencia, '/', 1) <> p_empleado::text then raise exception 'La evidencia debe guardarse en la carpeta de la persona.' using errcode = '42501'; end if;
  begin
    insert into public.distinciones (empleado_id, categoria, titulo, motivo, fecha, periodo, ruta_evidencia, nombre_evidencia, propuesto_por, estado, revisado_por, revisado_en)
    values (p_empleado, p_categoria, privado.exigir_texto(p_titulo, 4, 'Escribe un título de al menos 4 caracteres.'),
            privado.exigir_texto(p_motivo, 10, 'Describe el motivo con al menos 10 caracteres.'), p_fecha, to_char(p_fecha, 'YYYY-MM'),
            p_ruta_evidencia, p_nombre_evidencia, v_yo, case when v_rrhh then 'Validado'::public.estado_distincion else 'Propuesto' end,
            case when v_rrhh then v_yo end, case when v_rrhh then now() end)
    returning id into v_id;
  exception when unique_violation then raise exception 'Ya existe un reconocimiento igual para esa persona y fecha.' using errcode = '23505';
  end;
  perform privado.evento('distincion', v_id, v_yo, case when v_rrhh then 'Reconocimiento registrado por RR. HH.' else 'Reconocimiento propuesto' end);
  return v_id;
end $$;

create function public.revisar_reconocimiento(p_id uuid, p_aprobar boolean, p_justificacion text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); x public.distinciones;
begin
  select * into x from public.distinciones where id = p_id for update;
  if not found or x.estado <> 'Propuesto' then raise exception 'El reconocimiento no está pendiente de revisión.' using errcode = '23514'; end if;
  if x.empleado_id = v_yo then raise exception 'No puedes revisar tus propios reconocimientos.' using errcode = '42501'; end if;
  if not p_aprobar and char_length(trim(coalesce(p_justificacion, ''))) < 10 then raise exception 'Justifica el rechazo con al menos 10 caracteres.' using errcode = '22023'; end if;
  update public.distinciones set estado = case when p_aprobar then 'Validado'::public.estado_distincion else 'Rechazado' end,
    revisado_por = v_yo, revisado_en = now(), justificacion = nullif(trim(coalesce(p_justificacion, '')), '') where id = p_id;
  perform privado.evento('distincion', p_id, v_yo, case when p_aprobar then 'Reconocimiento validado' else 'Reconocimiento rechazado' end, p_justificacion);
end $$;

create function public.anular_distincion(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); x public.distinciones;
begin
  select * into x from public.distinciones where id = p_id for update;
  if not found or x.estado <> 'Validado' then raise exception 'Solo se anulan reconocimientos validados.' using errcode = '23514'; end if;
  if x.empleado_id = v_yo then raise exception 'No puedes anular tus propios reconocimientos.' using errcode = '42501'; end if;
  update public.distinciones set estado = 'Anulado', justificacion = privado.exigir_texto(p_motivo, 10, 'Justifica la anulación con al menos 10 caracteres.') where id = p_id;
  perform privado.evento('distincion', p_id, v_yo, 'Reconocimiento anulado', p_motivo);
end $$;

-- =====================================================================
-- Tasa BCV
-- =====================================================================
create function public.registrar_tasa(p_fecha date, p_valor numeric, p_fuente text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); v_id uuid;
begin
  if p_fecha is null or p_fecha > privado.hoy() then raise exception 'La fecha de vigencia no puede ser futura.' using errcode = '22023'; end if;
  if p_valor is null or p_valor <= 0 or p_valor > 1e9 then raise exception 'La tasa debe ser un número mayor que 0.' using errcode = '22023'; end if;
  insert into public.tasas_bcv (fecha, valor, fuente, registrada_por)
  values (p_fecha, p_valor, privado.exigir_texto(p_fuente, 5, 'Indica la fuente consultada.'), v_yo) returning id into v_id;
  return v_id;
end $$;

-- =====================================================================
-- Bonos: registro del cálculo (solo servidor) y flujo de aprobación
-- =====================================================================
-- Lo invoca solo la Edge Function del motor de bonos (service_role). El navegador no tiene permiso.
create function public.registrar_calculo_bono(p_plan uuid, p_periodo_desde date, p_empleado uuid, p_calculado_por uuid, p_calculo jsonb,
  p_monto numeric, p_monto_usd numeric, p_monto_bs numeric, p_elegible boolean, p_usos text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p public.planes_bono;
  v_hasta date;
  v_tasa uuid := privado.tasa_vigente(privado.hoy());
  v_anterior uuid;
  v_id uuid;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Solo el motor de cálculo del servidor registra bonos.' using errcode = '42501'; end if;
  if p_calculado_por = p_empleado or not exists (select 1 from public.empleados where id = p_calculado_por and activo and rol = 'admin') then
    raise exception 'Calcula una persona activa de RR. HH. distinta de la beneficiaria.' using errcode = '42501';
  end if;
  select * into p from public.planes_bono where id = p_plan for share;
  if not found or p.estado <> 'Activa' then raise exception 'Selecciona un plan activo.' using errcode = '23514'; end if;
  select hasta into v_hasta from privado.periodos_plan(p_plan) where desde = p_periodo_desde;
  if v_hasta is null then raise exception 'El período no corresponde a la periodicidad del plan.' using errcode = '23514'; end if;
  if v_hasta >= privado.hoy() then raise exception 'El período aún no termina: solo se admite una estimación.' using errcode = '23514'; end if;
  if p_monto is null or p_monto < 0 or p_monto > p.monto_maximo or (not p_elegible and p_monto <> 0) then raise exception 'Monto inválido para el plan.' using errcode = '23514'; end if;
  select id into v_anterior from public.bonos where plan_id = p_plan and periodo_desde = p_periodo_desde and empleado_id = p_empleado and estado = 'Anulado' order by calculado_en desc limit 1;
  insert into public.bonos (plan_id, periodo_desde, periodo_hasta, empleado_id, plan_copia, calculo, moneda, monto, monto_usd, monto_bs, tasa_id, tasa_valor,
    estado, calculado_por, reemplaza_a)
  values (p_plan, p_periodo_desde, v_hasta, p_empleado, privado.contenido_plan(p_plan), p_calculo, p.moneda, p_monto, p_monto_usd, p_monto_bs,
    v_tasa, (select valor from public.tasas_bcv where id = v_tasa), case when p_elegible then 'Calculado'::public.estado_bono else 'No elegible' end, p_calculado_por, v_anterior)
  returning id into v_id;
  -- Cada objetivo, reconocimiento o retardo alimenta un solo bono vigente.
  insert into public.bono_usos (clave, bono_id) select distinct u, v_id from unnest(coalesce(p_usos, '{}')) u where p_elegible;
  perform privado.evento('bono', v_id, p_calculado_por, 'Cálculo definitivo', format('%s %s', p_monto, p.moneda));
  return v_id;
exception
  when unique_violation then raise exception 'Ya existe un cálculo vigente para ese plan y período, o un elemento ya alimenta otro bono.' using errcode = '23505';
end $$;

-- Separación de funciones: con más de una persona en RR. HH. (o separación estricta), aprueba otra persona.
create function public.avanzar_bono(p_id uuid, p_accion text, p_justificacion text default '') returns void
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

create function public.registrar_pago(p_id uuid, p_referencia text, p_fecha date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); b public.bonos;
begin
  select * into b from public.bonos where id = p_id for update;
  if not found then raise exception 'El bono no existe.' using errcode = 'P0002'; end if;
  if b.empleado_id = v_yo then raise exception 'Nadie puede registrar el pago de su propio bono.' using errcode = '42501'; end if;
  if b.estado <> 'Aprobado' then raise exception 'Solo se registra el pago de un bono aprobado.' using errcode = '23514'; end if;
  if p_fecha is null or p_fecha > privado.hoy() then raise exception 'La fecha del pago no puede ser futura.' using errcode = '22023'; end if;
  update public.bonos set estado = 'Pago registrado', pago_fecha = p_fecha, pago_por = v_yo,
    pago_referencia = privado.exigir_texto(p_referencia, 4, 'Indica la referencia del pago (al menos 4 caracteres).') where id = p_id;
  perform privado.evento('bono', p_id, v_yo, 'Pago registrado', format('Referencia %s (pago realizado fuera de Portal360)', trim(p_referencia)));
end $$;

create function public.anular_bono(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); b public.bonos;
begin
  select * into b from public.bonos where id = p_id for update;
  if not found then raise exception 'El bono no existe.' using errcode = 'P0002'; end if;
  if b.empleado_id = v_yo then raise exception 'Nadie puede anular su propio bono.' using errcode = '42501'; end if;
  if b.estado in ('Anulado', 'Pago registrado') then raise exception 'Un bono % no se anula: usa un ajuste auditado.', lower(b.estado::text) using errcode = '23514'; end if;
  update public.bonos set estado = 'Anulado', anulado_en = now(), anulado_por = v_yo,
    anulado_motivo = privado.exigir_texto(p_motivo, 10, 'Justifica la anulación con al menos 10 caracteres.') where id = p_id;
  -- Libera sus objetivos y reconocimientos; el resultado anulado se conserva.
  delete from public.bono_usos where bono_id = p_id;
  perform privado.evento('bono', p_id, v_yo, 'Bono anulado', p_motivo);
end $$;

-- Ajuste posterior a un pago: se agrega; el registro original nunca cambia.
create function public.ajustar_pago(p_id uuid, p_tipo public.tipo_ajuste, p_monto numeric, p_referencia text, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); b public.bonos; v_pagado numeric;
begin
  select * into b from public.bonos where id = p_id for update;
  if not found then raise exception 'El bono no existe.' using errcode = 'P0002'; end if;
  if b.empleado_id = v_yo then raise exception 'Nadie puede ajustar su propio bono.' using errcode = '42501'; end if;
  if b.estado <> 'Pago registrado' then raise exception 'Solo se ajusta un bono con pago registrado.' using errcode = '23514'; end if;
  if p_tipo = 'Pago complementario' then
    select b.monto + coalesce(sum(monto), 0) into v_pagado from public.ajustes_pago where bono_id = p_id;
    if p_monto is null or p_monto <= 0 then raise exception 'El pago complementario debe ser mayor que 0.' using errcode = '22023'; end if;
    if v_pagado + p_monto > (b.plan_copia ->> 'montoMaximo')::numeric then raise exception 'El total pagado no puede superar el monto máximo del plan.' using errcode = '23514'; end if;
  elsif p_monto is not null then raise exception 'Una corrección de datos no cambia montos.' using errcode = '22023';
  end if;
  insert into public.ajustes_pago (bono_id, tipo, monto, referencia, motivo, actor_id)
  values (p_id, p_tipo, p_monto, privado.exigir_texto(p_referencia, 4, 'Indica la referencia del ajuste.'), privado.exigir_texto(p_motivo, 10, 'Justifica el ajuste con al menos 10 caracteres.'), v_yo);
  perform privado.evento('bono', p_id, v_yo, 'Ajuste: ' || lower(p_tipo::text), concat_ws('. ', case when p_monto is not null then format('%s %s', p_monto, b.moneda) end, trim(p_motivo) || ' (el registro original se conserva)'));
end $$;

create function public.verificar_condicion(p_plan uuid, p_condicion text, p_empleado uuid, p_periodo_desde date, p_cumple boolean, p_nota text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh();
begin
  if p_empleado = v_yo then raise exception 'No puedes verificar condiciones de tu propio bono.' using errcode = '42501'; end if;
  if not exists (select 1 from public.plan_condiciones where plan_id = p_plan and clave = p_condicion and tipo = 'Condición específica') then
    raise exception 'La condición no existe en el plan.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from privado.periodos_plan(p_plan) where desde = p_periodo_desde) then raise exception 'El período no existe en el plan.' using errcode = '23514'; end if;
  insert into public.verificaciones_condicion (plan_id, condicion_clave, empleado_id, periodo_desde, cumple, nota, actor_id)
  values (p_plan, p_condicion, p_empleado, p_periodo_desde, p_cumple, privado.exigir_texto(p_nota, 5, 'Explica cómo verificaste la condición.'), v_yo);
end $$;

-- =====================================================================
-- Compensación y vacaciones (LOTTT)
-- =====================================================================
create function privado.exigir_rrhh_de_otro(p_empleado uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := privado.exigir_rrhh();
begin
  if v = p_empleado then raise exception 'No puedes gestionar tu propia compensación ni tus propias vacaciones.' using errcode = '42501'; end if;
  if not exists (select 1 from public.empleados where id = p_empleado and activo) then raise exception 'El empleado no existe o está inactivo.' using errcode = 'P0002'; end if;
  return v;
end $$;

create function public.guardar_condiciones(p_empleado uuid, p_vigente_desde date, p_modalidad public.modalidad_salarial, p_moneda public.moneda,
  p_dias_vacaciones smallint, p_dias_bono smallint, p_convenio text, p_alimentacion numeric, p_comida numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh_de_otro(p_empleado);
begin
  insert into public.compensacion_condiciones (empleado_id, vigente_desde, modalidad, moneda, dias_adicionales_vacaciones, dias_adicionales_bono, convenio,
    alimentacion_mensual, comida_alojamiento_mensual, registrado_por)
  values (p_empleado, p_vigente_desde, p_modalidad, p_moneda, p_dias_vacaciones, p_dias_bono, trim(coalesce(p_convenio, '')), p_alimentacion, p_comida, v_yo);
end $$;

create function public.registrar_salario(p_empleado uuid, p_mes text, p_monto numeric, p_nota text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh_de_otro(p_empleado);
begin
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' or p_mes > to_char(privado.hoy(), 'YYYY-MM') then raise exception 'Indica un mes válido que no sea futuro.' using errcode = '22023'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El salario normal debe ser un número mayor que 0.' using errcode = '22023'; end if;
  if exists (select 1 from public.salarios_mensuales where empleado_id = p_empleado and mes = p_mes) and char_length(trim(coalesce(p_nota, ''))) < 10 then
    raise exception 'Para corregir un mes ya registrado, explica el motivo (al menos 10 caracteres).' using errcode = '22023';
  end if;
  insert into public.salarios_mensuales (empleado_id, mes, monto, nota, registrado_por)
  values (p_empleado, p_mes, p_monto, coalesce(nullif(trim(p_nota), ''), 'Registro inicial'), v_yo);
end $$;

-- Días causados según el art. 190 (más los contractuales vigentes en cada aniversario).
create function privado.dias_causados(p_empleado uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(least(c.vac_dias_base + (n - 1) * c.vac_incremento, c.vac_maximo) + c.vac_dias_adicionales_empresa
    + coalesce((select cc.dias_adicionales_vacaciones from public.compensacion_condiciones cc
                where cc.empleado_id = e.id and cc.vigente_desde <= (e.ingreso + make_interval(years => n))::date
                order by cc.vigente_desde desc, cc.registrado_en desc limit 1), 0)), 0)::integer
  from public.empleados e cross join public.configuracion c
  cross join lateral generate_series(1, extract(year from age(privado.hoy(), e.ingreso))::integer) n
  where e.id = p_empleado and c.id = 1
$$;

create function public.periodos_vacacionales(p_empleado uuid) returns table (numero integer, causado_el date, derecho integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_empleado is distinct from privado.yo() and not privado.es_rrhh() then raise exception 'Solo la persona titular o RR. HH.' using errcode = '42501'; end if;
  return query
  select n, (e.ingreso + make_interval(years => n))::date, (least(c.vac_dias_base + (n - 1) * c.vac_incremento, c.vac_maximo) + c.vac_dias_adicionales_empresa)::integer
  from public.empleados e cross join public.configuracion c cross join lateral generate_series(1, extract(year from age(privado.hoy(), e.ingreso))::integer) n
  where e.id = p_empleado and c.id = 1;
end $$;

create function public.conciliar_saldo(p_empleado uuid, p_motivo text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh_de_otro(p_empleado);
  v_actual integer;
  v_usados integer;
  v_nuevo integer;
begin
  select dias_vacaciones into v_actual from public.empleados where id = p_empleado for update;
  select coalesce(sum(privado.dias_habiles(desde, hasta)), 0) into v_usados from public.solicitudes where empleado_id = p_empleado and tipo = 'Vacaciones' and estado <> 'Rechazada';
  v_nuevo := greatest(privado.dias_causados(p_empleado) - v_usados, 0);
  if v_nuevo = v_actual then raise exception 'El saldo registrado ya coincide con el calculado.' using errcode = '23514'; end if;
  insert into public.ajustes_saldo (empleado_id, anterior, nuevo, motivo, actor_id)
  values (p_empleado, v_actual, v_nuevo, privado.exigir_texto(p_motivo, 10, 'Justifica la conciliación con al menos 10 caracteres.'), v_yo);
  update public.empleados set dias_vacaciones = v_nuevo where id = p_empleado;
  return v_nuevo;
end $$;

create function public.registrar_postergacion(p_empleado uuid, p_periodo smallint, p_motivo public.motivo_postergacion, p_justificacion text, p_solicitada boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh_de_otro(p_empleado); v_ingreso date;
begin
  if not coalesce(p_solicitada, false) then raise exception 'La acumulación o postergación procede a solicitud del trabajador (art. 199).' using errcode = '23514'; end if;
  select ingreso into v_ingreso from public.empleados where id = p_empleado;
  if p_periodo < 1 or (v_ingreso + make_interval(years => p_periodo))::date > privado.hoy() then raise exception 'El período aún no se ha causado.' using errcode = '23514'; end if;
  insert into public.postergaciones (empleado_id, periodo, motivo, justificacion, solicitada_por_trabajador, registrada_por)
  values (p_empleado, p_periodo, p_motivo, privado.exigir_texto(p_justificacion, 10, 'Justifica la solicitud con al menos 10 caracteres.'), true, v_yo);
exception when unique_violation then raise exception 'El período ya está postergado.' using errcode = '23505';
end $$;

-- Lo invoca solo el motor vacacional del servidor (service_role). El índice único impide pagar dos veces el bono vacacional.
create function public.registrar_estimacion_vacacional(p_empleado uuid, p_creada_por uuid, p_periodo smallint, p_inicio date, p_dias smallint, p_incluye_bono boolean,
  p_moneda public.moneda, p_total numeric, p_costo_adicional numeric, p_monto_bono numeric, p_calculo jsonb, p_calendario jsonb, p_condiciones jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_tasa uuid := privado.tasa_vigente(privado.hoy()); v_id uuid;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Solo el motor de cálculo del servidor registra estimaciones.' using errcode = '42501'; end if;
  if p_creada_por = p_empleado or not exists (select 1 from public.empleados where id = p_creada_por and activo and rol = 'admin') then
    raise exception 'Revisa una persona activa de RR. HH. distinta de la titular.' using errcode = '42501';
  end if;
  insert into public.estimaciones_vacacionales (empleado_id, periodo, inicio, dias, incluye_bono, moneda, total, costo_adicional, monto_bono, calculo, parametros,
    calendario, condiciones, tasa_id, tasa_valor, creada_por)
  select p_empleado, p_periodo, p_inicio, p_dias, p_incluye_bono, p_moneda, p_total, p_costo_adicional, p_monto_bono, p_calculo,
    to_jsonb(c) - array['id', 'umbral_bono', 'max_correcciones', 'separacion_estricta', 'actualizado_en'], p_calendario, p_condiciones,
    v_tasa, (select valor from public.tasas_bcv where id = v_tasa), p_creada_por
  from public.configuracion c where c.id = 1
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'El bono vacacional del período % ya está incluido en otra estimación revisada: se paga una sola vez.', p_periodo using errcode = '23505';
end $$;

create function public.anular_estimacion(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_rrhh(); x public.estimaciones_vacacionales;
begin
  select * into x from public.estimaciones_vacacionales where id = p_id for update;
  if not found or x.estado <> 'Revisada' then raise exception 'La estimación no existe o ya fue anulada.' using errcode = '23514'; end if;
  if x.empleado_id = v_yo then raise exception 'No puedes gestionar tu propia compensación ni tus propias vacaciones.' using errcode = '42501'; end if;
  update public.estimaciones_vacacionales set estado = 'Anulada', anulada_en = now(), anulada_por = v_yo,
    anulada_motivo = privado.exigir_texto(p_motivo, 10, 'Justifica la anulación con al menos 10 caracteres.') where id = p_id;
end $$;

-- =====================================================================
-- Consultas con proyección según el rol (sin datos privados)
-- =====================================================================
-- Ausencias para calendarios y cobertura: RR. HH. ve todo; el supervisor ve a su equipo
-- sin motivo ni tipo; el resto de su departamento aparece anónimo.
create function public.ausencias_visibles() returns table (solicitud_id uuid, empleado_id uuid, departamento_id smallint, categoria text, estado public.estado_solicitud, desde date, hasta date)
language plpgsql stable security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_sesion(); v_rrhh boolean := privado.es_rrhh();
begin
  return query
  select case when v_rrhh or s.empleado_id = v_yo then s.id end,
         case when v_rrhh or s.empleado_id = v_yo or e.supervisor_id = v_yo then s.empleado_id end,
         e.departamento_id, case when s.tipo = 'Vacaciones' then 'Vacaciones' else 'Permiso' end, s.estado, s.desde, s.hasta
  from public.solicitudes s join public.empleados e on e.id = s.empleado_id
  where s.estado <> 'Rechazada' and e.activo and (
    v_rrhh or s.empleado_id = v_yo or e.supervisor_id = v_yo
    or e.departamento_id in (select y.departamento_id from public.empleados y where y.id = v_yo
                             union select r.departamento_id from public.empleados r where r.supervisor_id = v_yo));
end $$;

-- Estado de los bonos del equipo para el supervisor: nunca montos.
create function public.bonos_equipo() returns table (bono_id uuid, empleado_id uuid, plan_nombre text, periodo_desde date, periodo_hasta date, estado public.estado_bono)
language plpgsql stable security definer set search_path = '' as $$
declare v_yo uuid := privado.exigir_sesion();
begin
  return query
  select b.id, b.empleado_id, b.plan_copia ->> 'nombre', b.periodo_desde, b.periodo_hasta, b.estado
  from public.bonos b join public.empleados e on e.id = b.empleado_id
  where e.supervisor_id = v_yo and b.estado <> 'Anulado';
end $$;

commit;
