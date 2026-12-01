-- =====================================================================
-- Portal360 | 01 de 09: estructura (tipos, tablas y relaciones)
-- Ejecutar primero, en un proyecto sin tablas de Portal360.
-- Todo el archivo es una transacción: si algo falla, no se guarda nada.
-- =====================================================================
begin;

-- Exclusión de solapes en solicitudes (rango de fechas por empleado).
create extension if not exists btree_gist with schema extensions;

-- Esquema interno: la Data API de Supabase no lo publica (solo expone «public»).
create schema if not exists privado;
revoke all on schema privado from public;

-- ---------------------------------------------------------------------
-- Tipos enumerados (mismos valores que la aplicación)
-- ---------------------------------------------------------------------
create type public.rol_app as enum ('trabajador', 'supervisor', 'admin');
create type public.tipo_solicitud as enum ('Vacaciones', 'Permiso personal', 'Permiso médico', 'Permiso por estudios', 'Permiso por duelo');
create type public.estado_solicitud as enum ('Pendiente', 'Aprobada', 'Rechazada');
create type public.estado_soporte as enum ('Cargado', 'En revisión', 'Validado', 'Rechazado');
create type public.tipo_incidencia as enum ('Retardo', 'Reposo', 'Reconocimiento');
create type public.origen_feriado as enum ('Nacional', 'Empresa');
create type public.revisor_etapa as enum ('Recursos Humanos', 'Supervisor y RR. HH.');
create type public.estado_tarea as enum ('Pendiente', 'Realizada', 'Validada', 'Corrección');
create type public.atribuible as enum ('Recursos Humanos', 'Supervisor', 'Ausencia protegida', 'Otro');
create type public.tipo_reconocimiento as enum ('Campeón de inducción', 'Onboarding Estrella', 'Inducción completada');
create type public.alcance as enum ('General', 'Departamento', 'Cargo', 'Empleado');
create type public.estado_version as enum ('Borrador', 'Activa', 'Archivada');
create type public.tipo_indicador as enum ('Cuantitativo', 'Cualitativo');
create type public.sentido as enum ('Mayor es mejor', 'Menor es mejor');
create type public.responsable_dato as enum ('Supervisor directo', 'Recursos Humanos');
create type public.periodicidad as enum ('Mensual', 'Trimestral', 'Semestral', 'Anual');
create type public.estado_ciclo as enum ('Abierto', 'Cerrado');
create type public.estado_evaluacion as enum ('Pendiente', 'En progreso', 'Enviada', 'Devuelta', 'Validada', 'Cerrada');
create type public.categoria_distincion as enum ('Ordinario', 'Objetivos', 'Trabajo en equipo', 'Calidad');
create type public.estado_distincion as enum ('Propuesto', 'Validado', 'Rechazado', 'Anulado');
create type public.tipo_variable as enum ('Desempeño', 'Objetivos individuales', 'Objetivos departamentales', 'Reconocimientos ordinarios', 'Reconocimientos de inducción', 'Puntualidad');
create type public.tipo_condicion as enum ('Puntuación mínima', 'Objetivos cumplidos (%)', 'Reconocimientos mínimos', 'Evaluación validada', 'Evidencias presentadas', 'Condición específica');
create type public.modalidad_bono as enum ('Proporcional', 'Monto fijo', 'Escala');
create type public.moneda as enum ('USD', 'Bs.');
create type public.redondeo as enum ('Centavo', 'Unidad', 'Decena');
create type public.modo_redondeo as enum ('Hacia abajo', 'Al más cercano');
-- «Pendiente de datos» y «Elegible» son estimaciones: no se guardan como cálculos definitivos.
create type public.estado_bono as enum ('Calculado', 'No elegible', 'En revisión', 'Aprobado', 'Rechazado', 'Anulado', 'Pago registrado');
create type public.tipo_ajuste as enum ('Corrección de datos del pago', 'Pago complementario');
create type public.modalidad_salarial as enum ('Salario fijo mensual', 'Comisión', 'Unidad de obra', 'Pieza', 'Destajo');
create type public.motivo_postergacion as enum ('Acumulación (art. 199)', 'Vacaciones escolares (art. 199)');
create type public.estado_estimacion as enum ('Revisada', 'Anulada');
create type public.criterio_bono as enum ('Igual que vacaciones', 'Literal');

-- ---------------------------------------------------------------------
-- Organización
-- ---------------------------------------------------------------------
create table public.departamentos (
  id smallint generated always as identity primary key,
  nombre text not null unique check (char_length(trim(nombre)) between 3 and 60)
);

create table public.cargos (
  id integer generated always as identity primary key,
  nombre text not null check (char_length(trim(nombre)) between 2 and 80),
  departamento_id smallint references public.departamentos (id) on delete restrict
);

-- Ficha del empleado. La identidad de acceso (Supabase Auth) se vincula aparte:
-- puede haber empleados sin cuenta y nunca se confía en un rol enviado por el navegador.
create table public.empleados (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  nombre text not null check (char_length(trim(nombre)) between 3 and 120),
  correo text not null unique check (correo = lower(correo) and correo like '%_@_%'),
  cargo_id integer not null references public.cargos (id) on delete restrict,
  departamento_id smallint not null references public.departamentos (id) on delete restrict,
  rol public.rol_app not null default 'trabajador',
  supervisor_id uuid references public.empleados (id) on delete restrict,
  ingreso date not null,
  -- Saldo operativo registrado (fases anteriores). El saldo legal se calcula por períodos causados.
  dias_vacaciones integer not null default 0 check (dias_vacaciones between 0 and 365),
  activo boolean not null default true,
  avatar_color smallint check (avatar_color between 0 and 5),
  avatar_estilo smallint check (avatar_estilo between 0 and 3),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint empleados_no_autosupervision check (supervisor_id is distinct from id)
);

-- ---------------------------------------------------------------------
-- Configuración empresarial y calendario laboral
-- ---------------------------------------------------------------------
create table public.configuracion (
  id smallint primary key default 1 check (id = 1),
  -- 0 = domingo … 6 = sábado (igual que la aplicación).
  dias_laborables smallint[] not null default '{1,2,3,4,5}',
  umbral_bono smallint not null default 75 check (umbral_bono between 0 and 100),
  max_correcciones smallint not null default 1 check (max_correcciones between 0 and 10),
  separacion_estricta boolean not null default false,
  -- Parámetros vacacionales (LOTTT). Los mínimos se protegen en 02_restricciones.
  vac_dias_base smallint not null default 15,
  vac_incremento smallint not null default 1,
  vac_maximo smallint not null default 30,
  vac_bono_base smallint not null default 15,
  vac_bono_incremento smallint not null default 1,
  vac_bono_maximo smallint not null default 30,
  vac_criterio_bono public.criterio_bono not null default 'Igual que vacaciones',
  vac_divisor smallint not null default 30,
  vac_remunerar_descansos boolean not null default true,
  vac_plazo_meses smallint not null default 3,
  vac_max_acumulados smallint not null default 2,
  vac_dias_adicionales_empresa smallint not null default 0,
  vac_bono_adicional_empresa smallint not null default 0,
  vac_convenio_empresa text not null default '',
  actualizado_en timestamptz not null default now()
);

create table public.config_permisos (
  tipo public.tipo_solicitud primary key check (tipo <> 'Vacaciones'),
  requiere_soporte boolean not null,
  documento text not null default '',
  plazo_dias smallint not null check (plazo_dias between 0 and 60),
  protegido boolean not null,
  retroactivo_dias smallint not null check (retroactivo_dias between 0 and 60)
);

create table public.umbrales_cobertura (
  departamento_id smallint primary key references public.departamentos (id) on delete cascade,
  atencion smallint not null,
  critica smallint not null
);

create table public.feriados (
  fecha date primary key,
  nombre text not null check (char_length(trim(nombre)) between 3 and 80),
  origen public.origen_feriado not null
);

create table public.categorias_desempeno (
  id smallint generated always as identity primary key,
  nombre text not null unique check (char_length(trim(nombre)) between 3 and 30),
  minimo smallint not null unique check (minimo between 0 and 100)
);

-- ---------------------------------------------------------------------
-- Permisos, vacaciones, soportes e incidencias
-- ---------------------------------------------------------------------
create table public.solicitudes (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  tipo public.tipo_solicitud not null,
  desde date not null,
  hasta date not null,
  motivo text not null check (char_length(trim(motivo)) between 5 and 300),
  estado public.estado_solicitud not null default 'Pendiente',
  urgente boolean not null default false,
  -- Agrupa los tramos de unas vacaciones planificadas por períodos.
  plan_id uuid,
  creada_en timestamptz not null default now(),
  resuelta_por uuid references public.empleados (id) on delete restrict,
  resuelta_en timestamptz,
  comentario text check (char_length(comentario) <= 300)
);

-- Metadatos del archivo; el contenido vive en Supabase Storage (bucket privado).
create table public.soportes (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references public.solicitudes (id) on delete restrict,
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  version smallint not null check (version >= 1),
  ruta_archivo text not null,
  nombre_archivo text not null check (char_length(nombre_archivo) between 1 and 200),
  tamano integer not null check (tamano > 0 and tamano <= 5242880),
  tipo_mime text not null check (tipo_mime in ('application/pdf', 'image/jpeg', 'image/png')),
  cargado_en timestamptz not null default now(),
  fuera_de_plazo boolean not null default false,
  estado public.estado_soporte not null default 'Cargado',
  observacion text check (char_length(observacion) <= 300),
  revisado_por uuid references public.empleados (id) on delete restrict,
  revisado_en timestamptz
);

create table public.incidencias (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  tipo public.tipo_incidencia not null,
  fecha date not null,
  descripcion text not null check (char_length(trim(descripcion)) between 10 and 300),
  registrada_por uuid references public.empleados (id) on delete restrict,
  creada_en timestamptz not null default now()
);

-- Línea de tiempo funcional de cada registro (lo que ve la aplicación).
-- «privado» oculta el detalle al supervisor (motivos médicos, documentos personales).
create table public.historial_eventos (
  id bigint generated always as identity primary key,
  entidad text not null check (entidad in ('solicitud', 'ruta', 'evaluacion', 'bono', 'distincion')),
  entidad_id uuid not null,
  actor_id uuid references public.empleados (id) on delete restrict,
  accion text not null check (char_length(accion) between 3 and 120),
  detalle text check (char_length(detalle) <= 1000),
  privado boolean not null default false,
  fecha timestamptz not null default now()
);

-- Auditoría técnica de cambios en tablas sensibles (solo RR. HH. la consulta).
create table public.auditoria (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro text not null,
  operacion text not null check (operacion in ('INSERT', 'UPDATE', 'DELETE')),
  actor_auth uuid,
  antes jsonb,
  despues jsonb,
  fecha timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Inducción
-- ---------------------------------------------------------------------
create table public.plantillas_induccion (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(trim(nombre)) between 4 and 80),
  descripcion text not null default '' check (char_length(descripcion) <= 300),
  departamento_id smallint references public.departamentos (id) on delete restrict,
  cargo_id integer references public.cargos (id) on delete restrict,
  version integer not null default 1 check (version >= 1),
  actualizada date not null default current_date
);

create table public.plantilla_etapas (
  id uuid primary key default gen_random_uuid(),
  plantilla_id uuid not null references public.plantillas_induccion (id) on delete cascade,
  clave text not null,
  orden smallint not null check (orden >= 1),
  dia smallint not null check (dia between 1 and 30),
  nombre text not null check (char_length(trim(nombre)) >= 3),
  objetivo text not null,
  explicacion text not null,
  instrucciones text not null,
  criterios text[] not null check (cardinality(criterios) >= 1),
  revisor public.revisor_etapa not null,
  unique (plantilla_id, orden),
  unique (plantilla_id, dia),
  unique (plantilla_id, clave)
);

create table public.plantilla_tareas (
  id uuid primary key default gen_random_uuid(),
  etapa_id uuid not null references public.plantilla_etapas (id) on delete cascade,
  clave text not null,
  orden smallint not null check (orden >= 1),
  titulo text not null check (char_length(trim(titulo)) between 4 and 80),
  descripcion text not null default '',
  evidencia text not null default '',
  restringida boolean not null default false,
  unique (etapa_id, orden)
);

-- La ruta es una COPIA de la plantilla: cambios posteriores no la alteran.
create table public.rutas_induccion (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  plantilla_id uuid references public.plantillas_induccion (id) on delete set null,
  plantilla_nombre text not null,
  plantilla_version integer not null,
  inicio date not null,
  cohorte text not null check (cohorte ~ '^\d{4}-\d{2}$'),
  creada_en timestamptz not null default now()
);

create table public.ruta_etapas (
  id uuid primary key default gen_random_uuid(),
  ruta_id uuid not null references public.rutas_induccion (id) on delete cascade,
  clave text not null,
  orden smallint not null,
  dia smallint not null check (dia between 1 and 30),
  nombre text not null,
  objetivo text not null,
  explicacion text not null,
  instrucciones text not null,
  criterios text[] not null,
  revisor public.revisor_etapa not null,
  unique (ruta_id, orden),
  unique (ruta_id, clave)
);

create table public.ruta_tareas (
  id uuid primary key default gen_random_uuid(),
  etapa_id uuid not null references public.ruta_etapas (id) on delete cascade,
  clave text not null,
  orden smallint not null,
  titulo text not null,
  descripcion text not null default '',
  evidencia text not null default '',
  restringida boolean not null default false,
  estado public.estado_tarea not null default 'Pendiente',
  entregada_en timestamptz,
  validada_por uuid references public.empleados (id) on delete restrict,
  validada_en timestamptz,
  correcciones smallint not null default 0 check (correcciones >= 0),
  unique (etapa_id, orden)
);

-- Contenido privado de la tarea: archivo, nota y observación de RR. HH.
-- El supervisor no lo ve cuando la tarea es un documento personal restringido.
create table public.ruta_tarea_detalle (
  tarea_id uuid primary key references public.ruta_tareas (id) on delete cascade,
  ruta_archivo text,
  nombre_archivo text,
  tamano integer check (tamano > 0 and tamano <= 5242880),
  tipo_mime text check (tipo_mime in ('application/pdf', 'image/jpeg', 'image/png')),
  nota text check (char_length(nota) <= 300),
  observacion text check (char_length(observacion) <= 300)
);

create table public.tarea_observaciones (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.ruta_tareas (id) on delete cascade,
  actor_id uuid not null references public.empleados (id) on delete restrict,
  texto text not null check (char_length(trim(texto)) between 5 and 300),
  conformidad boolean not null default false,
  ruta_archivo text,
  nombre_archivo text,
  fecha timestamptz not null default now()
);

create table public.extensiones_plazo (
  id uuid primary key default gen_random_uuid(),
  ruta_id uuid not null references public.rutas_induccion (id) on delete cascade,
  dias smallint not null check (dias between 1 and 60),
  atribuible public.atribuible not null,
  actor_id uuid references public.empleados (id) on delete restrict,
  fecha timestamptz not null default now()
);

-- Motivo separado: el supervisor ve los días, nunca la justificación (puede ser médica).
create table public.extension_motivos (
  extension_id uuid primary key references public.extensiones_plazo (id) on delete cascade,
  motivo text not null check (char_length(trim(motivo)) between 10 and 300)
);

create table public.reconocimientos_induccion (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  tipo public.tipo_reconocimiento not null,
  ruta_id uuid not null references public.rutas_induccion (id) on delete restrict,
  cohorte text not null,
  fecha timestamptz not null default now(),
  detalle text not null default '',
  anulado_en timestamptz,
  anulado_por uuid references public.empleados (id) on delete restrict,
  anulado_motivo text,
  -- Cada reconocimiento se registra una sola vez por ruta, aunque luego se anule.
  unique (ruta_id, tipo)
);

-- ---------------------------------------------------------------------
-- Desempeño
-- ---------------------------------------------------------------------
create table public.matrices (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(trim(nombre)) between 4 and 80),
  descripcion text not null default '',
  alcance public.alcance not null,
  departamento_id smallint references public.departamentos (id) on delete restrict,
  cargo_id integer references public.cargos (id) on delete restrict,
  empleado_id uuid references public.empleados (id) on delete restrict,
  estado public.estado_version not null default 'Borrador',
  version integer not null default 1 check (version >= 1),
  actualizada date not null default current_date
);

create table public.matriz_indicadores (
  id uuid primary key default gen_random_uuid(),
  matriz_id uuid not null references public.matrices (id) on delete cascade,
  clave text not null,
  orden smallint not null,
  nombre text not null check (char_length(trim(nombre)) between 3 and 80),
  descripcion text not null default '',
  objetivo text not null default '',
  tipo public.tipo_indicador not null,
  unidad text not null default '',
  meta numeric(18, 4),
  sentido public.sentido not null default 'Mayor es mejor',
  peso numeric(5, 2) not null check (peso > 0 and peso <= 100),
  criterio text not null default '',
  evidencia text not null default '',
  responsable public.responsable_dato not null default 'Supervisor directo',
  unique (matriz_id, orden),
  unique (matriz_id, clave)
);

-- Versiones históricas: cada guardado conserva una copia completa.
create table public.matriz_versiones (
  matriz_id uuid not null references public.matrices (id) on delete restrict,
  version integer not null,
  contenido jsonb not null,
  guardada_por uuid references public.empleados (id) on delete restrict,
  guardada_en timestamptz not null default now(),
  primary key (matriz_id, version)
);

create table public.objetivos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(trim(titulo)) between 4 and 100),
  descripcion text not null default '' check (char_length(descripcion) <= 300),
  alcance public.alcance not null check (alcance <> 'General'),
  empleado_id uuid references public.empleados (id) on delete restrict,
  cargo_id integer references public.cargos (id) on delete restrict,
  departamento_id smallint references public.departamentos (id) on delete restrict,
  unidad text not null check (char_length(trim(unidad)) between 1 and 30),
  meta numeric(18, 4) not null check (meta > 0),
  sentido public.sentido not null default 'Mayor es mejor',
  alcanzado numeric(18, 4) not null default 0 check (alcanzado >= 0),
  limite date not null,
  creado_por uuid references public.empleados (id) on delete restrict,
  creado_en timestamptz not null default now()
);

create table public.objetivo_avances (
  id uuid primary key default gen_random_uuid(),
  objetivo_id uuid not null references public.objetivos (id) on delete cascade,
  actor_id uuid not null references public.empleados (id) on delete restrict,
  valor numeric(18, 4) not null check (valor >= 0),
  observacion text not null check (char_length(trim(observacion)) between 5 and 300),
  fecha timestamptz not null default now()
);

create table public.objetivo_evidencias (
  id uuid primary key default gen_random_uuid(),
  objetivo_id uuid not null references public.objetivos (id) on delete cascade,
  actor_id uuid not null references public.empleados (id) on delete restrict,
  ruta_archivo text not null,
  nombre_archivo text not null,
  tamano integer not null check (tamano > 0 and tamano <= 5242880),
  tipo_mime text not null check (tipo_mime in ('application/pdf', 'image/jpeg', 'image/png')),
  nota text not null default '' check (char_length(nota) <= 300),
  fecha timestamptz not null default now()
);

create table public.ciclos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(trim(nombre)) between 4 and 80),
  periodicidad public.periodicidad not null,
  inicio date not null,
  cierre date not null,
  estado public.estado_ciclo not null default 'Abierto',
  check (cierre > inicio)
);

create table public.evaluaciones (
  id uuid primary key default gen_random_uuid(),
  ciclo_id uuid not null references public.ciclos (id) on delete restrict,
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  evaluador_id uuid not null references public.empleados (id) on delete restrict,
  estado public.estado_evaluacion not null default 'Pendiente',
  validada_por uuid references public.empleados (id) on delete restrict,
  validada_en timestamptz,
  cerrada_por uuid references public.empleados (id) on delete restrict,
  cerrada_en timestamptz,
  creada_en timestamptz not null default now(),
  -- Sin duplicados dentro del mismo ciclo.
  unique (ciclo_id, empleado_id),
  check (evaluador_id <> empleado_id)
);

-- Contenido separado: la persona evaluada solo lo ve cuando RR. HH. valida.
create table public.evaluacion_contenido (
  evaluacion_id uuid primary key references public.evaluaciones (id) on delete cascade,
  matriz_id uuid references public.matrices (id) on delete set null,
  -- Copia congelada de la matriz asignada (versión histórica).
  matriz_copia jsonb not null,
  fortalezas text not null default '' check (char_length(fortalezas) <= 1000),
  mejoras text not null default '' check (char_length(mejoras) <= 1000),
  observaciones text not null default '' check (char_length(observaciones) <= 1000),
  -- Lo calcula la base de datos al enviar (03_funciones).
  puntuacion numeric(5, 1) check (puntuacion between 0 and 100),
  categoria text,
  resultado jsonb
);

create table public.calificaciones (
  evaluacion_id uuid not null references public.evaluaciones (id) on delete cascade,
  indicador_clave text not null,
  nota smallint check (nota between 1 and 5),
  alcanzado numeric(18, 4) check (alcanzado >= 0),
  comentario text not null default '' check (char_length(comentario) <= 500),
  ruta_archivo text,
  nombre_archivo text,
  primary key (evaluacion_id, indicador_clave)
);

-- Cada envío conserva las calificaciones y el resultado: nada se sobrescribe en silencio.
create table public.evaluacion_envios (
  evaluacion_id uuid not null references public.evaluaciones (id) on delete restrict,
  numero smallint not null check (numero >= 1),
  actor_id uuid not null references public.empleados (id) on delete restrict,
  calificaciones jsonb not null,
  puntuacion numeric(5, 1) not null,
  categoria text not null,
  resultado jsonb not null,
  fecha timestamptz not null default now(),
  primary key (evaluacion_id, numero)
);

create table public.evaluacion_observaciones (
  evaluacion_id uuid not null references public.evaluaciones (id) on delete restrict,
  numero smallint not null,
  texto text not null check (char_length(trim(texto)) between 10 and 1000),
  fecha timestamptz not null default now(),
  respuesta text check (char_length(respuesta) <= 1000),
  respondida_por uuid references public.empleados (id) on delete restrict,
  respondida_en timestamptz,
  primary key (evaluacion_id, numero)
);

-- ---------------------------------------------------------------------
-- Bonos, reconocimientos y tasa BCV
-- ---------------------------------------------------------------------
create table public.planes_bono (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(trim(nombre)) between 4 and 80),
  descripcion text not null default '',
  alcance public.alcance not null,
  departamento_id smallint references public.departamentos (id) on delete restrict,
  cargo_id integer references public.cargos (id) on delete restrict,
  empleado_id uuid references public.empleados (id) on delete restrict,
  periodicidad public.periodicidad not null,
  vigencia_desde date not null,
  vigencia_hasta date not null,
  monto_maximo numeric(14, 2) not null check (monto_maximo > 0 and monto_maximo <= 1000000),
  moneda public.moneda not null default 'USD',
  modalidad public.modalidad_bono not null default 'Proporcional',
  meta_fija numeric(5, 2) check (meta_fija > 0 and meta_fija <= 100),
  redondeo public.redondeo not null default 'Unidad',
  modo_redondeo public.modo_redondeo not null default 'Hacia abajo',
  estado public.estado_version not null default 'Borrador',
  version integer not null default 1,
  actualizada date not null default current_date,
  check (vigencia_hasta >= vigencia_desde)
);

create table public.plan_variables (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.planes_bono (id) on delete cascade,
  clave text not null,
  tipo public.tipo_variable not null,
  peso numeric(5, 2) not null check (peso > 0 and peso <= 100),
  meta smallint,
  penalizacion smallint check (penalizacion between 1 and 50),
  -- Una variable no puede repetirse: contaría dos veces lo mismo.
  unique (plan_id, tipo),
  unique (plan_id, clave)
);

create table public.plan_condiciones (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.planes_bono (id) on delete cascade,
  clave text not null,
  tipo public.tipo_condicion not null,
  valor numeric(7, 2),
  descripcion text not null default '',
  unique (plan_id, clave)
);

create table public.plan_tramos (
  plan_id uuid not null references public.planes_bono (id) on delete cascade,
  desde numeric(5, 2) not null check (desde between 0 and 100),
  porcentaje numeric(5, 2) not null check (porcentaje > 0 and porcentaje <= 100),
  primary key (plan_id, desde)
);

create table public.plan_versiones (
  plan_id uuid not null references public.planes_bono (id) on delete restrict,
  version integer not null,
  contenido jsonb not null,
  guardada_por uuid references public.empleados (id) on delete restrict,
  guardada_en timestamptz not null default now(),
  primary key (plan_id, version)
);

-- Tasa registrada a mano por RR. HH. con su fuente. Nunca se inventa.
create table public.tasas_bcv (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  valor numeric(18, 6) not null check (valor > 0),
  fuente text not null check (char_length(trim(fuente)) between 5 and 200),
  registrada_por uuid not null references public.empleados (id) on delete restrict,
  registrada_en timestamptz not null default now()
);

create table public.verificaciones_condicion (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.planes_bono (id) on delete restrict,
  condicion_clave text not null,
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  periodo_desde date not null,
  cumple boolean not null,
  nota text not null check (char_length(trim(nota)) between 5 and 300),
  actor_id uuid not null references public.empleados (id) on delete restrict,
  fecha timestamptz not null default now()
);

-- Cálculo definitivo: copia congelada del plan, el desglose y la tasa usada.
create table public.bonos (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.planes_bono (id) on delete restrict,
  periodo_desde date not null,
  periodo_hasta date not null,
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  plan_copia jsonb not null,
  calculo jsonb not null,
  moneda public.moneda not null,
  monto numeric(14, 2) not null check (monto >= 0),
  monto_usd numeric(14, 2) check (monto_usd >= 0),
  monto_bs numeric(18, 2) check (monto_bs >= 0),
  tasa_id uuid references public.tasas_bcv (id) on delete restrict,
  tasa_valor numeric(18, 6),
  estado public.estado_bono not null,
  calculado_por uuid not null references public.empleados (id) on delete restrict,
  calculado_en timestamptz not null default now(),
  revisado_por uuid references public.empleados (id) on delete restrict,
  revisado_en timestamptz,
  aprobado_por uuid references public.empleados (id) on delete restrict,
  aprobado_en timestamptz,
  pago_fecha date,
  pago_referencia text,
  pago_por uuid references public.empleados (id) on delete restrict,
  anulado_en timestamptz,
  anulado_por uuid references public.empleados (id) on delete restrict,
  anulado_motivo text,
  reemplaza_a uuid references public.bonos (id) on delete restrict,
  check (periodo_hasta >= periodo_desde)
);

-- Objetivos, reconocimientos y retardos usados por un bono vigente.
-- La clave primaria impide que el mismo elemento alimente dos bonos.
create table public.bono_usos (
  clave text primary key,
  bono_id uuid not null references public.bonos (id) on delete cascade
);

create table public.ajustes_pago (
  id uuid primary key default gen_random_uuid(),
  bono_id uuid not null references public.bonos (id) on delete restrict,
  tipo public.tipo_ajuste not null,
  monto numeric(14, 2) check (monto > 0),
  referencia text not null check (char_length(trim(referencia)) between 4 and 60),
  motivo text not null check (char_length(trim(motivo)) between 10 and 500),
  actor_id uuid not null references public.empleados (id) on delete restrict,
  fecha timestamptz not null default now(),
  check ((tipo = 'Pago complementario') = (monto is not null))
);

-- Reconocimientos ordinarios, por objetivos, trabajo en equipo y calidad.
create table public.distinciones (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  categoria public.categoria_distincion not null,
  titulo text not null check (char_length(trim(titulo)) between 4 and 80),
  motivo text not null check (char_length(trim(motivo)) between 10 and 500),
  fecha date not null,
  periodo text not null check (periodo ~ '^\d{4}-\d{2}$'),
  ruta_evidencia text,
  nombre_evidencia text,
  propuesto_por uuid not null references public.empleados (id) on delete restrict,
  propuesto_en timestamptz not null default now(),
  estado public.estado_distincion not null default 'Propuesto',
  revisado_por uuid references public.empleados (id) on delete restrict,
  revisado_en timestamptz,
  justificacion text check (char_length(justificacion) <= 500),
  check (propuesto_por <> empleado_id)
);

-- ---------------------------------------------------------------------
-- Compensación y vacaciones (LOTTT)
-- ---------------------------------------------------------------------
create table public.compensacion_condiciones (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  vigente_desde date not null,
  modalidad public.modalidad_salarial not null,
  moneda public.moneda not null default 'Bs.',
  dias_adicionales_vacaciones smallint not null default 0 check (dias_adicionales_vacaciones between 0 and 30),
  dias_adicionales_bono smallint not null default 0 check (dias_adicionales_bono between 0 and 30),
  convenio text not null default '' check (char_length(convenio) <= 160),
  alimentacion_mensual numeric(18, 2) check (alimentacion_mensual >= 0),
  comida_alojamiento_mensual numeric(18, 2) check (comida_alojamiento_mensual >= 0),
  registrado_por uuid references public.empleados (id) on delete restrict,
  registrado_en timestamptz not null default now()
);

-- Salario normal mensual (art. 104). Las correcciones se agregan; nunca se borra un registro.
create table public.salarios_mensuales (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  monto numeric(18, 2) not null check (monto > 0),
  nota text not null default '' check (char_length(nota) <= 160),
  registrado_por uuid references public.empleados (id) on delete restrict,
  registrado_en timestamptz not null default now()
);

create table public.ajustes_saldo (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  anterior integer not null,
  nuevo integer not null,
  motivo text not null check (char_length(trim(motivo)) between 10 and 300),
  actor_id uuid not null references public.empleados (id) on delete restrict,
  fecha timestamptz not null default now()
);

create table public.postergaciones (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  periodo smallint not null check (periodo >= 1),
  motivo public.motivo_postergacion not null,
  justificacion text not null check (char_length(trim(justificacion)) between 10 and 300),
  solicitada_por_trabajador boolean not null check (solicitada_por_trabajador),
  registrada_por uuid not null references public.empleados (id) on delete restrict,
  fecha timestamptz not null default now(),
  unique (empleado_id, periodo)
);

-- Estimación revisada y congelada (fórmula, salario, parámetros, calendario y tasa).
create table public.estimaciones_vacacionales (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  periodo smallint not null check (periodo >= 1),
  inicio date not null,
  dias smallint not null check (dias >= 1),
  incluye_bono boolean not null,
  moneda public.moneda not null,
  total numeric(18, 2) not null check (total >= 0),
  costo_adicional numeric(18, 2) not null check (costo_adicional >= 0),
  monto_bono numeric(18, 2) not null check (monto_bono >= 0),
  calculo jsonb not null,
  parametros jsonb not null,
  calendario jsonb not null,
  condiciones jsonb,
  tasa_id uuid references public.tasas_bcv (id) on delete restrict,
  tasa_valor numeric(18, 6),
  creada_por uuid not null references public.empleados (id) on delete restrict,
  creada_en timestamptz not null default now(),
  estado public.estado_estimacion not null default 'Revisada',
  anulada_en timestamptz,
  anulada_por uuid references public.empleados (id) on delete restrict,
  anulada_motivo text,
  check (incluye_bono or monto_bono = 0)
);

commit;
