-- =====================================================================
-- Portal360 | 05 de 09: permisos y seguridad a nivel de fila (RLS)
-- Ejecutar después de 04_operaciones.sql.
--
-- Regla general: TODO está denegado salvo lo que se concede aquí.
-- * anon (sin sesión) no recibe ningún permiso.
-- * authenticated lee solo las filas que sus políticas permiten y escribe
--   casi siempre mediante funciones (04_operaciones.sql), que validan las reglas.
-- * service_role (solo en el servidor, nunca en el navegador) registra los
--   cálculos de bonos y vacaciones.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Partir de cero: retirar los permisos amplios que Supabase concede por defecto
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated, public;
revoke all on all sequences in schema public from anon, authenticated, public;
revoke all on all functions in schema public from anon, authenticated, public;
revoke all on all functions in schema privado from anon, authenticated, public;
alter default privileges in schema public revoke all on tables from anon, authenticated, public;
alter default privileges in schema public revoke all on sequences from anon, authenticated, public;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
alter default privileges in schema privado revoke all on functions from anon, authenticated, public;
-- PostgreSQL permite ejecutar cualquier función nueva a PUBLIC: se desactiva para las que se creen después.
alter default privileges revoke execute on functions from public;

grant usage on schema public to authenticated;
grant usage on schema privado to authenticated, service_role;

-- RLS activa en todas las tablas: sin una política que lo permita, no se ve ni se cambia nada.
-- (Las funciones SECURITY DEFINER actúan como propietario y aplican sus propias validaciones.)
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2. Ayudas de visibilidad (SECURITY DEFINER para evitar recursión entre políticas)
-- ---------------------------------------------------------------------
create function privado.ve_empleado(p_empleado uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_empleado = privado.yo() or privado.es_supervisor_de(p_empleado) or privado.es_rrhh()
$$;

create function privado.dueno_ruta(p_ruta uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select empleado_id from public.rutas_induccion where id = p_ruta
$$;

create function privado.dueno_etapa(p_etapa uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.empleado_id from public.ruta_etapas e join public.rutas_induccion r on r.id = e.ruta_id where e.id = p_etapa
$$;

create function privado.dueno_tarea(p_tarea uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.empleado_id from public.ruta_tareas t join public.ruta_etapas e on e.id = t.etapa_id join public.rutas_induccion r on r.id = e.ruta_id where t.id = p_tarea
$$;

-- Detalle de una tarea (archivo, nota): titular y RR. HH.; el supervisor solo si no es restringida.
create function privado.ve_detalle_tarea(p_tarea uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_rrhh() or privado.dueno_tarea(p_tarea) = privado.yo()
      or (privado.es_supervisor_de(privado.dueno_tarea(p_tarea)) and not (select restringida from public.ruta_tareas where id = p_tarea))
$$;

create function privado.dueno_extension(p_extension uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.empleado_id from public.extensiones_plazo x join public.rutas_induccion r on r.id = x.ruta_id where x.id = p_extension
$$;

-- Evaluaciones: la persona evaluada solo ve el contenido cuando RR. HH. lo valida.
create function privado.ve_evaluacion(p_evaluacion uuid, p_contenido boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_rrhh() or exists (
    select 1 from public.evaluaciones ev where ev.id = p_evaluacion and (
      ev.evaluador_id = privado.yo()
      or (ev.empleado_id = privado.yo() and (not p_contenido or ev.estado in ('Validada', 'Cerrada')))))
$$;

-- Objetivos: titular, quienes comparten su cargo o departamento, su supervisor y RR. HH.
create function privado.ve_objetivo(p_objetivo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_rrhh() or exists (
    select 1 from public.objetivos o, public.empleados yo
    where o.id = p_objetivo and yo.id = privado.yo() and (
      (o.alcance = 'Empleado' and (o.empleado_id = yo.id or privado.es_supervisor_de(o.empleado_id)))
      or (o.alcance = 'Cargo' and (o.cargo_id = yo.cargo_id or exists (select 1 from public.empleados r where r.supervisor_id = yo.id and r.cargo_id = o.cargo_id)))
      or (o.alcance = 'Departamento' and (o.departamento_id = yo.departamento_id or exists (select 1 from public.empleados r where r.supervisor_id = yo.id and r.departamento_id = o.departamento_id)))))
$$;

-- Planes de bono: RR. HH. ve todos; cada persona ve los planes activos que le aplican.
create function privado.ve_plan(p_plan uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_rrhh() or exists (
    select 1 from public.planes_bono p, public.empleados yo
    where p.id = p_plan and yo.id = privado.yo() and p.estado = 'Activa' and (
      p.alcance = 'General' or (p.alcance = 'Departamento' and p.departamento_id = yo.departamento_id)
      or (p.alcance = 'Cargo' and p.cargo_id = yo.cargo_id) or (p.alcance = 'Empleado' and p.empleado_id = yo.id)))
$$;

-- Historial: RR. HH. todo; la persona titular todo lo suyo; el supervisor y el evaluador
-- solo los eventos no privados (nunca motivos médicos ni de ausencias protegidas).
create function privado.ve_evento(p_entidad text, p_id uuid, p_privado boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_yo uuid := privado.yo(); v_titular uuid; v_otro uuid;
begin
  if v_yo is null then return false; end if;
  if privado.es_rrhh() then return true; end if;
  case p_entidad
    when 'solicitud' then select empleado_id into v_titular from public.solicitudes where id = p_id;
    when 'ruta' then v_titular := privado.dueno_ruta(p_id);
    when 'evaluacion' then select empleado_id, evaluador_id into v_titular, v_otro from public.evaluaciones where id = p_id;
    when 'bono' then select empleado_id into v_titular from public.bonos where id = p_id;
    when 'distincion' then select empleado_id, propuesto_por into v_titular, v_otro from public.distinciones where id = p_id;
    else return false;
  end case;
  if v_titular = v_yo then
    -- La persona evaluada ve el historial de su evaluación solo cuando está validada.
    return p_entidad <> 'evaluacion' or exists (select 1 from public.evaluaciones where id = p_id and estado in ('Validada', 'Cerrada'));
  end if;
  if p_privado then return false; end if;
  return v_otro = v_yo or (p_entidad = 'ruta' and privado.es_supervisor_de(v_titular));
end $$;

grant execute on function privado.yo(), privado.es_rrhh(), privado.es_supervisor_de(uuid), privado.hoy(), privado.ve_empleado(uuid),
  privado.dueno_ruta(uuid), privado.dueno_etapa(uuid), privado.dueno_tarea(uuid), privado.ve_detalle_tarea(uuid), privado.dueno_extension(uuid),
  privado.ve_evaluacion(uuid, boolean), privado.ve_objetivo(uuid), privado.ve_plan(uuid), privado.ve_evento(text, uuid, boolean),
  privado.carga_administrativa()
  to authenticated;
-- service_role (solo servidor) es de plena confianza: puede usar todas las ayudas.
grant execute on all functions in schema privado to service_role;

-- ---------------------------------------------------------------------
-- 3. Lectura de catálogos (cualquier cuenta activa) y edición por RR. HH.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['departamentos', 'cargos', 'feriados', 'categorias_desempeno', 'config_permisos', 'umbrales_cobertura',
    'plantillas_induccion', 'plantilla_etapas', 'plantilla_tareas', 'ciclos', 'tasas_bcv', 'configuracion'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "Cuentas activas leen" on public.%I for select to authenticated using ((select privado.yo()) is not null)', t);
  end loop;
  foreach t in array array['departamentos', 'cargos', 'feriados', 'categorias_desempeno', 'config_permisos', 'umbrales_cobertura',
    'plantillas_induccion', 'plantilla_etapas', 'plantilla_tareas'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "RR. HH. agrega" on public.%I for insert to authenticated with check ((select privado.es_rrhh()))', t);
    execute format('create policy "RR. HH. modifica" on public.%I for update to authenticated using ((select privado.es_rrhh())) with check ((select privado.es_rrhh()))', t);
    execute format('create policy "RR. HH. elimina" on public.%I for delete to authenticated using ((select privado.es_rrhh()))', t);
  end loop;
end $$;

-- Configuración general: solo RR. HH. la cambia (una sola fila; los mínimos legales los protege 02).
grant update (dias_laborables, umbral_bono, max_correcciones, separacion_estricta, vac_dias_base, vac_incremento, vac_maximo, vac_bono_base,
  vac_bono_incremento, vac_bono_maximo, vac_criterio_bono, vac_divisor, vac_remunerar_descansos, vac_plazo_meses, vac_max_acumulados,
  vac_dias_adicionales_empresa, vac_bono_adicional_empresa, vac_convenio_empresa) on public.configuracion to authenticated;
create policy "RR. HH. modifica" on public.configuracion for update to authenticated using ((select privado.es_rrhh())) with check ((select privado.es_rrhh()));

-- Ciclos: RR. HH. los crea y ajusta; el cierre usa cerrar_ciclo().
grant insert (nombre, periodicidad, inicio, cierre), update (nombre, cierre) on public.ciclos to authenticated;
create policy "RR. HH. crea ciclos abiertos" on public.ciclos for insert to authenticated with check ((select privado.es_rrhh()) and estado = 'Abierto');
create policy "RR. HH. ajusta ciclos abiertos" on public.ciclos for update to authenticated
  using ((select privado.es_rrhh()) and estado = 'Abierto') with check ((select privado.es_rrhh()) and estado = 'Abierto');

-- ---------------------------------------------------------------------
-- 4. Empleados
-- ---------------------------------------------------------------------
grant select on public.empleados to authenticated;
-- La ficha propia se lee aunque esté inactiva, para mostrar el aviso correspondiente.
create policy "Ficha propia, del equipo o todas para RR. HH." on public.empleados for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select privado.ve_empleado(id)));
-- RR. HH. da de alta fichas; el vínculo con la cuenta (auth_user_id) nunca lo envía el navegador.
grant insert (nombre, correo, cargo_id, departamento_id, rol, supervisor_id, ingreso, dias_vacaciones) on public.empleados to authenticated;
create policy "RR. HH. da de alta" on public.empleados for insert to authenticated with check ((select privado.es_rrhh()));
-- Los cambios posteriores usan actualizar_empleado(), cambiar_rol() o guardar_avatar().

-- Directorio mínimo (nombre, cargo, departamento, personaje) para mostrar nombres en
-- calendarios y listas. No incluye correo, saldo, ingreso ni rol.
create function public.directorio() returns table (id uuid, nombre text, cargo text, departamento text, departamento_id smallint,
  supervisor_id uuid, avatar_color smallint, avatar_estilo smallint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_sesion();
  return query
  select e.id, e.nombre, c.nombre, d.nombre, e.departamento_id, e.supervisor_id, e.avatar_color, e.avatar_estilo
  from public.empleados e join public.cargos c on c.id = e.cargo_id join public.departamentos d on d.id = e.departamento_id
  where e.activo order by e.nombre;
end $$;

-- ---------------------------------------------------------------------
-- 5. Solicitudes, soportes e incidencias: titular y RR. HH.
--    El supervisor consulta ausencias con ausencias_visibles() (sin motivos ni tipo de permiso).
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['solicitudes', 'soportes', 'incidencias'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "Titular y RR. HH." on public.%I for select to authenticated using (empleado_id = (select privado.yo()) or (select privado.es_rrhh()))', t);
  end loop;
end $$;

grant select on public.historial_eventos to authenticated;
create policy "Según la entidad" on public.historial_eventos for select to authenticated using (privado.ve_evento(entidad, entidad_id, privado));

grant select on public.auditoria to authenticated;
create policy "Solo RR. HH." on public.auditoria for select to authenticated using ((select privado.es_rrhh()));

-- ---------------------------------------------------------------------
-- 6. Inducción
-- ---------------------------------------------------------------------
grant select on public.rutas_induccion, public.ruta_etapas, public.ruta_tareas, public.ruta_tarea_detalle, public.tarea_observaciones,
  public.extensiones_plazo, public.extension_motivos, public.reconocimientos_induccion to authenticated;
create policy "Titular, supervisor y RR. HH." on public.rutas_induccion for select to authenticated using (privado.ve_empleado(empleado_id));
create policy "Titular, supervisor y RR. HH." on public.ruta_etapas for select to authenticated using (privado.ve_empleado(privado.dueno_ruta(ruta_id)));
create policy "Titular, supervisor y RR. HH." on public.ruta_tareas for select to authenticated using (privado.ve_empleado(privado.dueno_etapa(etapa_id)));
create policy "Sin evidencias restringidas para el supervisor" on public.ruta_tarea_detalle for select to authenticated using (privado.ve_detalle_tarea(tarea_id));
create policy "Titular, supervisor y RR. HH." on public.tarea_observaciones for select to authenticated using (privado.ve_empleado(privado.dueno_tarea(tarea_id)));
create policy "Titular, supervisor y RR. HH." on public.extensiones_plazo for select to authenticated using (privado.ve_empleado(privado.dueno_ruta(ruta_id)));
-- El motivo de una extensión puede revelar una ausencia protegida: el supervisor no lo ve.
create policy "Titular y RR. HH." on public.extension_motivos for select to authenticated
  using ((select privado.es_rrhh()) or privado.dueno_extension(extension_id) = (select privado.yo()));
create policy "Titular, supervisor y RR. HH." on public.reconocimientos_induccion for select to authenticated using (privado.ve_empleado(empleado_id));

-- ---------------------------------------------------------------------
-- 7. Desempeño
-- ---------------------------------------------------------------------
grant select on public.matrices, public.matriz_indicadores to authenticated;
-- Los criterios de evaluación activos son transparentes; los borradores solo los ve RR. HH.
create policy "Activas para todos; borradores para RR. HH." on public.matrices for select to authenticated
  using ((select privado.es_rrhh()) or (estado = 'Activa' and (select privado.yo()) is not null));
create policy "Según su matriz" on public.matriz_indicadores for select to authenticated
  using ((select privado.es_rrhh()) or exists (select 1 from public.matrices m where m.id = matriz_id and m.estado = 'Activa'));
grant insert (nombre, descripcion, alcance, departamento_id, cargo_id, empleado_id), update (nombre, descripcion, alcance, departamento_id, cargo_id, empleado_id, estado),
  delete on public.matrices to authenticated;
create policy "RR. HH. crea borradores" on public.matrices for insert to authenticated with check ((select privado.es_rrhh()) and estado = 'Borrador');
create policy "RR. HH. modifica" on public.matrices for update to authenticated using ((select privado.es_rrhh())) with check ((select privado.es_rrhh()));
create policy "RR. HH. elimina borradores sin uso" on public.matrices for delete to authenticated using ((select privado.es_rrhh()) and estado = 'Borrador' and version = 1);
grant insert, update, delete on public.matriz_indicadores to authenticated;
create policy "RR. HH. agrega" on public.matriz_indicadores for insert to authenticated with check ((select privado.es_rrhh()));
create policy "RR. HH. modifica" on public.matriz_indicadores for update to authenticated using ((select privado.es_rrhh())) with check ((select privado.es_rrhh()));
create policy "RR. HH. elimina" on public.matriz_indicadores for delete to authenticated using ((select privado.es_rrhh()));

grant select on public.matriz_versiones to authenticated;
create policy "Solo RR. HH." on public.matriz_versiones for select to authenticated using ((select privado.es_rrhh()));

grant select on public.objetivos, public.objetivo_avances, public.objetivo_evidencias to authenticated;
create policy "Según su alcance" on public.objetivos for select to authenticated using (privado.ve_objetivo(id));
create policy "Según su objetivo" on public.objetivo_avances for select to authenticated using (privado.ve_objetivo(objetivo_id));
create policy "Según su objetivo" on public.objetivo_evidencias for select to authenticated using (privado.ve_objetivo(objetivo_id));
-- RR. HH. crea cualquier objetivo; el supervisor, objetivos individuales de su equipo. El avance usa registrar_avance().
grant insert (titulo, descripcion, alcance, empleado_id, cargo_id, departamento_id, unidad, meta, sentido, limite, creado_por),
  update (titulo, descripcion, unidad, meta, sentido, limite), delete on public.objetivos to authenticated;
create policy "RR. HH. o supervisor directo" on public.objetivos for insert to authenticated
  with check (creado_por = (select privado.yo()) and alcanzado = 0 and ((select privado.es_rrhh()) or (alcance = 'Empleado' and privado.es_supervisor_de(empleado_id))));
create policy "RR. HH. o supervisor directo modifica" on public.objetivos for update to authenticated
  using ((select privado.es_rrhh()) or (alcance = 'Empleado' and privado.es_supervisor_de(empleado_id)))
  with check ((select privado.es_rrhh()) or (alcance = 'Empleado' and privado.es_supervisor_de(empleado_id)));
create policy "Solo sin avances" on public.objetivos for delete to authenticated
  using (((select privado.es_rrhh()) or (alcance = 'Empleado' and privado.es_supervisor_de(empleado_id)))
         and not exists (select 1 from public.objetivo_avances a where a.objetivo_id = objetivos.id));

grant select on public.evaluaciones, public.evaluacion_contenido, public.calificaciones, public.evaluacion_envios, public.evaluacion_observaciones to authenticated;
create policy "Evaluado, evaluador y RR. HH." on public.evaluaciones for select to authenticated using (privado.ve_evaluacion(id, false));
create policy "Evaluado solo si está validada" on public.evaluacion_contenido for select to authenticated using (privado.ve_evaluacion(evaluacion_id, true));
create policy "Evaluado solo si está validada" on public.calificaciones for select to authenticated using (privado.ve_evaluacion(evaluacion_id, true));
create policy "Evaluador y RR. HH." on public.evaluacion_envios for select to authenticated
  using ((select privado.es_rrhh()) or exists (select 1 from public.evaluaciones ev where ev.id = evaluacion_id and ev.evaluador_id = (select privado.yo())));
create policy "Evaluado, evaluador y RR. HH." on public.evaluacion_observaciones for select to authenticated using (privado.ve_evaluacion(evaluacion_id, true));

-- ---------------------------------------------------------------------
-- 8. Bonos y reconocimientos
-- ---------------------------------------------------------------------
grant select on public.planes_bono, public.plan_variables, public.plan_condiciones, public.plan_tramos to authenticated;
create policy "Planes que le aplican o todos para RR. HH." on public.planes_bono for select to authenticated using (privado.ve_plan(id));
create policy "Según su plan" on public.plan_variables for select to authenticated using (privado.ve_plan(plan_id));
create policy "Según su plan" on public.plan_condiciones for select to authenticated using (privado.ve_plan(plan_id));
create policy "Según su plan" on public.plan_tramos for select to authenticated using (privado.ve_plan(plan_id));
grant insert (nombre, descripcion, alcance, departamento_id, cargo_id, empleado_id, periodicidad, vigencia_desde, vigencia_hasta, monto_maximo, moneda,
  modalidad, meta_fija, redondeo, modo_redondeo),
  update (nombre, descripcion, alcance, departamento_id, cargo_id, empleado_id, periodicidad, vigencia_desde, vigencia_hasta, monto_maximo, moneda,
  modalidad, meta_fija, redondeo, modo_redondeo, estado), delete on public.planes_bono to authenticated;
create policy "RR. HH. crea borradores" on public.planes_bono for insert to authenticated with check ((select privado.es_rrhh()) and estado = 'Borrador');
create policy "RR. HH. modifica" on public.planes_bono for update to authenticated using ((select privado.es_rrhh())) with check ((select privado.es_rrhh()));
create policy "RR. HH. elimina borradores sin uso" on public.planes_bono for delete to authenticated using ((select privado.es_rrhh()) and estado = 'Borrador' and version = 1);
do $$
declare t text;
begin
  foreach t in array array['plan_variables', 'plan_condiciones', 'plan_tramos'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "RR. HH. agrega" on public.%I for insert to authenticated with check ((select privado.es_rrhh()))', t);
    execute format('create policy "RR. HH. modifica" on public.%I for update to authenticated using ((select privado.es_rrhh())) with check ((select privado.es_rrhh()))', t);
    execute format('create policy "RR. HH. elimina" on public.%I for delete to authenticated using ((select privado.es_rrhh()))', t);
  end loop;
end $$;

grant select on public.plan_versiones, public.verificaciones_condicion, public.bono_usos to authenticated;
create policy "Solo RR. HH." on public.plan_versiones for select to authenticated using ((select privado.es_rrhh()));
create policy "Solo RR. HH." on public.verificaciones_condicion for select to authenticated using ((select privado.es_rrhh()));
create policy "Solo RR. HH." on public.bono_usos for select to authenticated using ((select privado.es_rrhh()));

-- Montos: solo la persona beneficiaria y RR. HH. El supervisor usa bonos_equipo() (sin montos).
grant select on public.bonos, public.ajustes_pago to authenticated;
create policy "Beneficiario y RR. HH." on public.bonos for select to authenticated using (empleado_id = (select privado.yo()) or (select privado.es_rrhh()));
create policy "Beneficiario y RR. HH." on public.ajustes_pago for select to authenticated
  using ((select privado.es_rrhh()) or exists (select 1 from public.bonos b where b.id = bono_id and b.empleado_id = (select privado.yo())));

grant select on public.distinciones to authenticated;
create policy "Validados para titular y supervisor; propuestas para quien propone" on public.distinciones for select to authenticated
  using ((select privado.es_rrhh()) or propuesto_por = (select privado.yo())
         or (estado = 'Validado' and (empleado_id = (select privado.yo()) or privado.es_supervisor_de(empleado_id))));

-- ---------------------------------------------------------------------
-- 9. Compensación y vacaciones: solo la persona titular y RR. HH. (nunca el supervisor)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['compensacion_condiciones', 'salarios_mensuales', 'ajustes_saldo', 'postergaciones', 'estimaciones_vacacionales'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "Titular y RR. HH." on public.%I for select to authenticated using (empleado_id = (select privado.yo()) or (select privado.es_rrhh()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 10. Funciones que puede llamar la aplicación
-- ---------------------------------------------------------------------
revoke all on all functions in schema public from public, anon, authenticated;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' loop
    if f.proname in ('registrar_calculo_bono', 'registrar_estimacion_vacacional') then
      execute format('grant execute on function %s to service_role', f.firma);
    else
      execute format('grant execute on function %s to authenticated', f.firma);
    end if;
  end loop;
end $$;

commit;
