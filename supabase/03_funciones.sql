-- =====================================================================
-- Portal360 | 03 de 09: funciones auxiliares y protecciones automáticas (triggers)
-- Ejecutar después de 02_restricciones_indices.sql.
--
-- Principios:
-- * La identidad sale SIEMPRE de auth.uid(); nunca de un dato enviado por el navegador.
-- * Las operaciones sensibles son funciones SECURITY DEFINER con search_path vacío,
--   validan permisos, bloquean filas (FOR UPDATE) y registran historial.
-- * Los cálculos de bonos y vacaciones se ejecutan en el servidor (Edge Function con
--   service_role, fase 5); aquí solo puede registrarlos service_role y la base valida
--   topes, estados, duplicados y separación de funciones.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Ayudas de identidad y permisos (esquema privado, no expuesto)
-- ---------------------------------------------------------------------
create function privado.hoy() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Caracas')::date
$$;

create function privado.fecha_local(t timestamptz) returns date
language sql stable set search_path = '' as $$
  select (t at time zone 'America/Caracas')::date
$$;

-- Empleado activo vinculado a la sesión actual (o NULL).
create function privado.yo() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.empleados where auth_user_id = auth.uid() and activo
$$;

create function privado.es_rrhh() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.empleados where auth_user_id = auth.uid() and activo and rol = 'admin')
$$;

-- ¿La sesión actual es el supervisor directo (activo) de la persona?
create function privado.es_supervisor_de(p_empleado uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.empleados e join public.empleados s on s.id = e.supervisor_id
    where e.id = p_empleado and s.auth_user_id = auth.uid() and s.activo and s.rol in ('supervisor', 'admin'))
$$;

create function privado.personas_rrhh() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.empleados where activo and rol = 'admin'
$$;

-- Exige una sesión vinculada a un empleado activo. Devuelve su id.
create function privado.exigir_sesion() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := privado.yo();
begin
  if v is null then raise exception 'Sesión no válida o cuenta inactiva.' using errcode = '42501'; end if;
  return v;
end $$;

create function privado.exigir_rrhh() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := privado.exigir_sesion();
begin
  if not privado.es_rrhh() then raise exception 'Esta acción es exclusiva de Recursos Humanos.' using errcode = '42501'; end if;
  return v;
end $$;

create function privado.exigir_texto(p_texto text, p_minimo integer, p_mensaje text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_texto is null or char_length(trim(p_texto)) < p_minimo then raise exception '%', p_mensaje using errcode = '22023'; end if;
  return trim(p_texto);
end $$;

-- Carga inicial de datos desde el SQL Editor (sin sesión de usuario). Las sesiones de la
-- aplicación nunca cumplen esta condición porque siempre tienen auth.uid().
create function privado.carga_administrativa() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is null and auth.role() is distinct from 'authenticated' and auth.role() is distinct from 'anon'
     and current_setting('portal360.cargando', true) = 'si'
$$;

create function privado.evento(p_entidad text, p_id uuid, p_actor uuid, p_accion text, p_detalle text default null, p_privado boolean default false) returns void
language sql security definer set search_path = '' as $$
  insert into public.historial_eventos (entidad, entidad_id, actor_id, accion, detalle, privado)
  values (p_entidad, p_id, p_actor, p_accion, nullif(trim(coalesce(p_detalle, '')), ''), p_privado)
$$;

-- ---------------------------------------------------------------------
-- 2. Calendario laboral
-- ---------------------------------------------------------------------
create function privado.es_laborable(p_fecha date) returns boolean
language sql stable security definer set search_path = '' as $$
  select extract(dow from p_fecha)::smallint = any (c.dias_laborables)
     and not exists (select 1 from public.feriados f where f.fecha = p_fecha)
  from public.configuracion c where c.id = 1
$$;

create function privado.dias_habiles(p_desde date, p_hasta date) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from generate_series(p_desde, p_hasta, interval '1 day') d
  where p_desde <= p_hasta and privado.es_laborable(d::date)
$$;

-- Tasa BCV vigente en una fecha: la más reciente con fecha igual o anterior. Nunca una futura.
create function privado.tasa_vigente(p_fecha date) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.tasas_bcv where fecha <= p_fecha order by fecha desc, registrada_en desc limit 1
$$;

-- Períodos de cálculo de un plan según su periodicidad (desde el inicio de su vigencia).
create function privado.periodos_plan(p_plan uuid) returns table (desde date, hasta date)
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.planes_bono;
  meses integer;
  d date;
  f date;
begin
  select * into p from public.planes_bono where id = p_plan;
  if not found then return; end if;
  meses := case p.periodicidad when 'Mensual' then 1 when 'Trimestral' then 3 when 'Semestral' then 6 else 12 end;
  d := p.vigencia_desde;
  for i in 1..400 loop
    exit when d > p.vigencia_hasta;
    f := (d + make_interval(months => meses))::date - 1;
    desde := d; hasta := least(f, p.vigencia_hasta);
    return next;
    d := f + 1;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Protecciones con triggers
-- ---------------------------------------------------------------------
create function privado.tocar_actualizado() returns trigger
language plpgsql set search_path = '' as $$
begin new.actualizado_en := now(); return new; end $$;

create trigger empleados_actualizado before update on public.empleados for each row execute function privado.tocar_actualizado();
create trigger configuracion_actualizada before update on public.configuracion for each row execute function privado.tocar_actualizado();

-- Registros de solo inserción: el historial nunca se edita ni se borra.
create function privado.solo_insercion() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'La tabla % conserva el historial: no admite cambios ni borrados.', tg_table_name using errcode = '42501';
end $$;

do $$
declare t text;
begin
  foreach t in array array['historial_eventos', 'auditoria', 'evaluacion_envios', 'ajustes_pago', 'salarios_mensuales', 'ajustes_saldo',
    'matriz_versiones', 'plan_versiones', 'tarea_observaciones', 'objetivo_avances', 'objetivo_evidencias', 'verificaciones_condicion',
    'tasas_bcv', 'compensacion_condiciones', 'postergaciones', 'extensiones_plazo', 'extension_motivos'] loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function privado.solo_insercion()', t || '_solo_insercion', t);
  end loop;
end $$;

-- Un cálculo de bono definitivo no cambia: solo avanza su estado y sus responsables.
create function privado.congelar_bono() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Los bonos no se borran: se anulan con justificación.' using errcode = '42501'; end if;
  if (new.plan_id, new.periodo_desde, new.periodo_hasta, new.empleado_id, new.plan_copia, new.calculo, new.moneda, new.monto, new.monto_usd,
      new.monto_bs, new.tasa_id, new.tasa_valor, new.calculado_por, new.calculado_en, new.reemplaza_a)
     is distinct from (old.plan_id, old.periodo_desde, old.periodo_hasta, old.empleado_id, old.plan_copia, old.calculo, old.moneda, old.monto,
      old.monto_usd, old.monto_bs, old.tasa_id, old.tasa_valor, old.calculado_por, old.calculado_en, old.reemplaza_a) then
    raise exception 'El cálculo definitivo está congelado: anúlalo y vuelve a calcular.' using errcode = '42501';
  end if;
  if old.estado in ('Anulado', 'Pago registrado') and new.estado is distinct from old.estado then
    raise exception 'Un bono % no cambia de estado.', lower(old.estado::text) using errcode = '42501';
  end if;
  return new;
end $$;
create trigger bonos_congelados before update or delete on public.bonos for each row execute function privado.congelar_bono();

create function privado.congelar_estimacion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Las estimaciones no se borran: se anulan con justificación.' using errcode = '42501'; end if;
  if (to_jsonb(new) - array['estado', 'anulada_en', 'anulada_por', 'anulada_motivo']) is distinct from (to_jsonb(old) - array['estado', 'anulada_en', 'anulada_por', 'anulada_motivo'])
     or old.estado = 'Anulada' then
    raise exception 'La estimación revisada está congelada.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger estimaciones_congeladas before update or delete on public.estimaciones_vacacionales for each row execute function privado.congelar_estimacion();

-- El contenido de una evaluación solo cambia mientras el evaluador puede editarla.
create function privado.proteger_contenido_evaluacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_estado public.estado_evaluacion;
begin
  select estado into v_estado from public.evaluaciones where id = coalesce(new.evaluacion_id, old.evaluacion_id);
  if v_estado not in ('Pendiente', 'En progreso', 'Devuelta') and not privado.carga_administrativa() then
    raise exception 'La evaluación está «%»: sus calificaciones no se modifican.', v_estado using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create trigger contenido_protegido before update or delete on public.evaluacion_contenido for each row execute function privado.proteger_contenido_evaluacion();
create trigger calificaciones_protegidas before insert or update or delete on public.calificaciones for each row execute function privado.proteger_contenido_evaluacion();

-- Supervisión sin ciclos (A supervisa a B y B a A) y solo por supervisores activos.
create function privado.validar_supervisor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actual uuid := new.supervisor_id;
  pasos integer := 0;
begin
  if new.supervisor_id is null then return new; end if;
  if not exists (select 1 from public.empleados where id = new.supervisor_id and activo and rol in ('supervisor', 'admin')) then
    raise exception 'Elige un supervisor activo con rol de supervisor o de RR. HH.' using errcode = '23514';
  end if;
  while actual is not null and pasos < 100 loop
    if actual = new.id then raise exception 'Esa asignación crearía un ciclo de supervisión.' using errcode = '23514'; end if;
    select supervisor_id into actual from public.empleados where id = actual;
    pasos := pasos + 1;
  end loop;
  return new;
end $$;
create trigger empleados_supervisor before insert or update of supervisor_id on public.empleados for each row execute function privado.validar_supervisor();

-- Nadie cambia su propio rol, estado, saldo ni vínculo de acceso; solo RR. HH. cambia roles.
create function privado.proteger_empleado() returns trigger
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
create trigger empleados_protegidos before update on public.empleados for each row execute function privado.proteger_empleado();

-- Auditoría técnica de tablas sensibles.
create function privado.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria (tabla, registro, operacion, actor_auth, antes, despues)
  values (tg_table_name, coalesce(to_jsonb(coalesce(new, old)) ->> 'id', to_jsonb(coalesce(new, old)) ->> 'tipo', to_jsonb(coalesce(new, old)) ->> 'fecha', to_jsonb(coalesce(new, old)) ->> 'plan_id', to_jsonb(coalesce(new, old)) ->> 'departamento_id', ''),
          tg_op, auth.uid(), case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['empleados', 'configuracion', 'config_permisos', 'feriados', 'umbrales_cobertura', 'categorias_desempeno',
    'compensacion_condiciones', 'salarios_mensuales', 'tasas_bcv', 'matrices', 'matriz_indicadores', 'planes_bono', 'plan_variables',
    'plan_condiciones', 'plan_tramos', 'plantillas_induccion', 'ciclos'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function privado.auditar()', t || '_auditoria', t);
  end loop;
end $$;

-- Las matrices y planes solo se activan con su función (que valida y guarda la versión),
-- y su contenido solo se edita en borrador.
create function privado.proteger_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.estado = 'Activa' and (tg_op = 'INSERT' or old.estado <> 'Activa') and current_setting('portal360.activando', true) is distinct from 'si' and not privado.carga_administrativa() then
    raise exception 'Usa la función de activación: valida el contenido y guarda la versión.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger matrices_version before insert or update on public.matrices for each row execute function privado.proteger_version();
create trigger planes_version before insert or update on public.planes_bono for each row execute function privado.proteger_version();

create function privado.editable_en_borrador() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_padre uuid := coalesce(to_jsonb(new) ->> (tg_argv[0]), to_jsonb(old) ->> (tg_argv[0]))::uuid;
  v_estado public.estado_version;
begin
  if tg_argv[1] = 'matriz' then select estado into v_estado from public.matrices where id = v_padre;
  else select estado into v_estado from public.planes_bono where id = v_padre; end if;
  if v_estado is not null and v_estado <> 'Borrador' and not privado.carga_administrativa() then
    raise exception 'Solo se edita en borrador: pásalo a borrador, modifícalo y vuelve a activarlo (se guarda una nueva versión).' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create trigger indicadores_borrador before insert or update or delete on public.matriz_indicadores for each row execute function privado.editable_en_borrador('matriz_id', 'matriz');
create trigger variables_borrador before insert or update or delete on public.plan_variables for each row execute function privado.editable_en_borrador('plan_id', 'plan');
create trigger condiciones_borrador before insert or update or delete on public.plan_condiciones for each row execute function privado.editable_en_borrador('plan_id', 'plan');
create trigger tramos_borrador before insert or update or delete on public.plan_tramos for each row execute function privado.editable_en_borrador('plan_id', 'plan');

-- Vincula automáticamente una cuenta de Supabase Auth con su ficha (por correo), pero SOLO
-- cuando el correo está confirmado: así nadie puede registrarse con el correo de otra persona
-- (por ejemplo, de RR. HH.) y quedarse con su ficha antes de confirmar que el correo es suyo.
-- No crea fichas ni asigna roles: eso lo decide RR. HH. Solo vincula fichas activas sin cuenta.
create function privado.vincular_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or new.email_confirmed_at is null then return new; end if;
  update public.empleados set auth_user_id = new.id
  where correo = lower(new.email) and auth_user_id is null and activo;
  return new;
end $$;
create trigger portal360_vincular_usuario after insert or update of email_confirmed_at on auth.users
  for each row execute function privado.vincular_usuario();

commit;
