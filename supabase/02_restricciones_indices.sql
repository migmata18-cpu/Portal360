-- =====================================================================
-- Portal360 | 02 de 09: restricciones e índices
-- Ejecutar después de 01_estructura.sql.
-- =====================================================================
begin;

-- ---------- Organización ----------
create unique index cargos_nombre_unico on public.cargos (lower(nombre), coalesce(departamento_id, 0));
create index empleados_supervisor on public.empleados (supervisor_id);
create index empleados_departamento on public.empleados (departamento_id);
create index empleados_cargo on public.empleados (cargo_id);

-- ---------- Configuración: los mínimos legales no se pueden reducir (LOTTT) ----------
alter table public.configuracion
  add constraint config_dias_laborables check (cardinality(dias_laborables) between 1 and 7 and dias_laborables <@ '{0,1,2,3,4,5,6}'::smallint[]),
  add constraint config_vac_art190 check (vac_dias_base between 15 and 60 and vac_incremento between 1 and 10 and vac_maximo between 30 and 90),
  add constraint config_vac_art192 check (vac_bono_base between 15 and 90 and vac_bono_incremento between 1 and 10 and vac_bono_maximo between 30 and 120),
  add constraint config_vac_divisor check (vac_divisor between 28 and 30),
  add constraint config_vac_descansos check (vac_remunerar_descansos),
  add constraint config_vac_art199_200 check (vac_plazo_meses between 0 and 3 and vac_max_acumulados between 1 and 2),
  add constraint config_vac_contractual check (vac_dias_adicionales_empresa between 0 and 30 and vac_bono_adicional_empresa between 0 and 60);

alter table public.umbrales_cobertura
  add constraint umbrales_rango check (critica between 1 and 99 and atencion between 2 and 100 and critica < atencion);

alter table public.config_permisos
  add constraint permisos_documento check (not requiere_soporte or (char_length(trim(documento)) >= 3 and plazo_dias >= 1));

-- ---------- Solicitudes ----------
alter table public.solicitudes
  add constraint solicitudes_periodo check (hasta >= desde and hasta <= desde + 365),
  add constraint solicitudes_resolucion check (
    (estado = 'Pendiente' and resuelta_por is null and resuelta_en is null)
    or (estado <> 'Pendiente' and resuelta_por is not null and resuelta_en is not null)),
  add constraint solicitudes_rechazo_explicado check (estado <> 'Rechazada' or char_length(trim(coalesce(comentario, ''))) >= 5),
  add constraint solicitudes_no_autoaprobada check (resuelta_por is distinct from empleado_id),
  add constraint solicitudes_urgente_solo_permisos check (not urgente or tipo <> 'Vacaciones'),
  -- Una persona no puede tener dos solicitudes vigentes en fechas que se solapen.
  add constraint solicitudes_sin_solape exclude using gist (
    empleado_id with =, daterange(desde, hasta, '[]') with &&) where (estado <> 'Rechazada');
create index solicitudes_empleado on public.solicitudes (empleado_id, desde);
create index solicitudes_estado on public.solicitudes (estado) where estado = 'Pendiente';

alter table public.soportes
  add constraint soportes_version_unica unique (solicitud_id, version),
  add constraint soportes_revision check ((estado in ('Validado', 'Rechazado')) = (revisado_por is not null and revisado_en is not null)),
  add constraint soportes_rechazo_explicado check (estado <> 'Rechazado' or char_length(trim(coalesce(observacion, ''))) >= 5),
  add constraint soportes_no_autorrevision check (revisado_por is distinct from empleado_id);
create index soportes_empleado on public.soportes (empleado_id);

create index incidencias_empleado on public.incidencias (empleado_id, fecha);
alter table public.incidencias add constraint incidencias_no_propias check (registrada_por is distinct from empleado_id);

create index historial_entidad on public.historial_eventos (entidad, entidad_id, fecha);
create index auditoria_tabla on public.auditoria (tabla, registro, fecha);

-- ---------- Inducción ----------
create index ruta_empleado on public.rutas_induccion (empleado_id);
-- Una sola ruta por persona y plantilla en la misma fecha de inicio.
create unique index rutas_unica on public.rutas_induccion (empleado_id, inicio);
create index ruta_etapas_ruta on public.ruta_etapas (ruta_id);
create index ruta_tareas_etapa on public.ruta_tareas (etapa_id);
alter table public.ruta_tareas
  add constraint tareas_entrega check (estado = 'Pendiente' or entregada_en is not null),
  add constraint tareas_validacion check ((estado = 'Validada') = (validada_por is not null and validada_en is not null));
create index observaciones_tarea on public.tarea_observaciones (tarea_id);
create index extensiones_ruta on public.extensiones_plazo (ruta_id);
create index reconocimientos_empleado on public.reconocimientos_induccion (empleado_id);
-- Un solo Campeón de inducción por cohorte.
create unique index reconocimientos_campeon_unico on public.reconocimientos_induccion (cohorte) where tipo = 'Campeón de inducción';
alter table public.reconocimientos_induccion
  add constraint reconocimientos_anulacion check ((anulado_en is null) = (anulado_por is null) and (anulado_en is null or char_length(trim(coalesce(anulado_motivo, ''))) >= 10));

-- ---------- Desempeño ----------
alter table public.matrices
  add constraint matrices_alcance check (
    (alcance = 'General' and empleado_id is null and cargo_id is null)
    or (alcance = 'Departamento' and departamento_id is not null and empleado_id is null and cargo_id is null)
    or (alcance = 'Cargo' and cargo_id is not null and empleado_id is null)
    or (alcance = 'Empleado' and empleado_id is not null));
alter table public.matriz_indicadores
  add constraint indicadores_meta check (tipo = 'Cualitativo' or (meta is not null and meta > 0 and char_length(trim(unidad)) >= 1));
create index indicadores_matriz on public.matriz_indicadores (matriz_id);

alter table public.objetivos
  add constraint objetivos_alcance check (
    (alcance = 'Empleado' and empleado_id is not null and cargo_id is null and departamento_id is null)
    or (alcance = 'Cargo' and cargo_id is not null and empleado_id is null)
    or (alcance = 'Departamento' and departamento_id is not null and empleado_id is null and cargo_id is null));
create index objetivos_empleado on public.objetivos (empleado_id);
create index objetivos_limite on public.objetivos (limite);
create index avances_objetivo on public.objetivo_avances (objetivo_id);
create index evidencias_objetivo on public.objetivo_evidencias (objetivo_id);

-- Dos ciclos abiertos de la misma periodicidad no pueden solaparse.
alter table public.ciclos add constraint ciclos_sin_solape exclude using gist (
  periodicidad with =, daterange(inicio, cierre, '[]') with &&) where (estado = 'Abierto');

alter table public.evaluaciones
  add constraint evaluaciones_validacion check ((estado in ('Validada', 'Cerrada')) = (validada_por is not null and validada_en is not null)),
  add constraint evaluaciones_cierre check ((estado = 'Cerrada') = (cerrada_por is not null and cerrada_en is not null)),
  add constraint evaluaciones_no_autovalidada check (validada_por is distinct from empleado_id);
create index evaluaciones_empleado on public.evaluaciones (empleado_id);
create index evaluaciones_evaluador on public.evaluaciones (evaluador_id);

-- ---------- Bonos ----------
alter table public.planes_bono
  add constraint planes_alcance check (
    (alcance = 'General' and empleado_id is null and cargo_id is null)
    or (alcance = 'Departamento' and departamento_id is not null and empleado_id is null and cargo_id is null)
    or (alcance = 'Cargo' and cargo_id is not null and empleado_id is null)
    or (alcance = 'Empleado' and empleado_id is not null)),
  add constraint planes_monto_fijo check (modalidad <> 'Monto fijo' or meta_fija is not null);
alter table public.plan_variables
  add constraint variables_meta check (
    (tipo in ('Reconocimientos ordinarios', 'Reconocimientos de inducción') and meta between 1 and 50)
    or (tipo = 'Puntualidad' and meta between 0 and 20 and penalizacion is not null)
    or (tipo not in ('Reconocimientos ordinarios', 'Reconocimientos de inducción', 'Puntualidad')));

create index tasas_fecha on public.tasas_bcv (fecha desc, registrada_en desc);
create index verificaciones_busqueda on public.verificaciones_condicion (plan_id, empleado_id, periodo_desde);

alter table public.bonos
  -- Ningún cálculo, revisión, aprobación ni pago lo hace la persona beneficiaria.
  add constraint bonos_no_propios check (
    calculado_por <> empleado_id and revisado_por is distinct from empleado_id
    and aprobado_por is distinct from empleado_id and pago_por is distinct from empleado_id and anulado_por is distinct from empleado_id),
  add constraint bonos_revision check (estado not in ('En revisión', 'Aprobado', 'Rechazado', 'Pago registrado') or revisado_por is not null),
  add constraint bonos_aprobacion check ((estado in ('Aprobado', 'Pago registrado')) <= (aprobado_por is not null and aprobado_en is not null)),
  add constraint bonos_pago check ((estado = 'Pago registrado') = (pago_fecha is not null and pago_referencia is not null and pago_por is not null)),
  add constraint bonos_anulacion check ((estado = 'Anulado') = (anulado_en is not null and anulado_por is not null and char_length(trim(coalesce(anulado_motivo, ''))) >= 10)),
  add constraint bonos_tope check (monto <= (plan_copia ->> 'montoMaximo')::numeric),
  add constraint bonos_no_elegible_sin_monto check (estado <> 'No elegible' or monto = 0);
-- Un solo cálculo vigente por plan, período y persona (los anulados quedan como historial).
create unique index bonos_vigente_unico on public.bonos (plan_id, periodo_desde, empleado_id) where estado <> 'Anulado';
create index bonos_empleado on public.bonos (empleado_id);
create index ajustes_bono on public.ajustes_pago (bono_id);

-- Sin reconocimientos duplicados para la misma persona, categoría, título y fecha.
create unique index distinciones_sin_duplicados on public.distinciones (empleado_id, categoria, lower(titulo), fecha) where estado in ('Propuesto', 'Validado');
create index distinciones_empleado on public.distinciones (empleado_id);
alter table public.distinciones
  add constraint distinciones_revision check ((estado = 'Propuesto') = (revisado_por is null)),
  add constraint distinciones_justificadas check (estado not in ('Rechazado', 'Anulado') or char_length(trim(coalesce(justificacion, ''))) >= 10);

-- ---------- Compensación y vacaciones ----------
create index condiciones_empleado on public.compensacion_condiciones (empleado_id, vigente_desde desc);
create index salarios_empleado on public.salarios_mensuales (empleado_id, mes, registrado_en desc);
create index ajustes_saldo_empleado on public.ajustes_saldo (empleado_id);
create index estimaciones_empleado on public.estimaciones_vacacionales (empleado_id);
-- El bono vacacional de un período se paga una sola vez (art. 192), aunque el disfrute tenga tramos.
create unique index estimaciones_bono_unico on public.estimaciones_vacacionales (empleado_id, periodo) where incluye_bono and estado = 'Revisada';
alter table public.estimaciones_vacacionales
  add constraint estimaciones_anulacion check ((estado = 'Anulada') = (anulada_en is not null and anulada_por is not null and char_length(trim(coalesce(anulada_motivo, ''))) >= 10)),
  add constraint estimaciones_no_propias check (creada_por <> empleado_id);

commit;
