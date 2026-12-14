-- =====================================================================
-- Portal360 | 12: fase 5 (integración de los módulos con Supabase)
-- Ejecutar DESPUÉS de 10_fase4_acceso.sql, una sola vez, desde el SQL Editor.
-- Todo el archivo es una transacción: si algo falla, no se guarda nada.
--
-- No crea tablas, no cambia políticas RLS y no modifica datos existentes.
-- Solo agrega funciones para guardar de forma atómica (todo o nada) lo que antes
-- necesitaba varias escrituras sueltas desde el navegador:
--   1. guardar_configuracion        configuración, feriados, permisos, umbrales y categorías
--   2. guardar_plantilla_induccion  plantilla con sus etapas y tareas
--   3. guardar_matriz               matriz de desempeño con sus indicadores (solo en borrador)
--   4. guardar_plan_bono            plan de bonos con variables, condiciones y tramos (solo en borrador)
--   5. reasignar_evaluador          pasa la evaluación al supervisor directo actual
--   6. aplicar_borrador (interna)   ahora conserva la evidencia adjunta a cada indicador
-- Cada función valida la identidad con auth.uid() y vuelve a comprobar el rol en la base.
-- Para deshacerla: 12_revertir_fase5.sql (en supabase/respaldo-fase5/).
-- =====================================================================
begin;

do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'mi_cuenta') then
    raise exception 'Primero instala 10_fase4_acceso.sql.';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'guardar_configuracion') then
    raise exception 'La migración 12 ya está instalada.';
  end if;
end $$;

-- Ayudas internas: departamento y cargo por nombre (el navegador trabaja con nombres).
create function privado.departamento_por_nombre(p_nombre text) returns smallint
language plpgsql stable security definer set search_path = '' as $$
declare v smallint;
begin
  if nullif(trim(coalesce(p_nombre, '')), '') is null then return null; end if;
  select id into v from public.departamentos where nombre = trim(p_nombre);
  if v is null then raise exception 'El departamento «%» no existe.', trim(p_nombre) using errcode = 'P0002'; end if;
  return v;
end $$;

create function privado.cargo_por_nombre(p_nombre text, p_departamento smallint) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare v integer;
begin
  if nullif(trim(coalesce(p_nombre, '')), '') is null then return null; end if;
  select id into v from public.cargos where lower(nombre) = lower(trim(p_nombre))
  order by (departamento_id is not distinct from p_departamento) desc, id limit 1;
  if v is null then raise exception 'Elige un cargo del catálogo.' using errcode = 'P0002'; end if;
  return v;
end $$;

-- =====================================================================
-- 1. Configuración (una sola transacción; los mínimos legales los protege 02)
-- =====================================================================
create function public.guardar_configuracion(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  v jsonb := p -> 'vacaciones';
  x record;
begin
  if jsonb_typeof(p -> 'diasLaborables') is distinct from 'array' or jsonb_typeof(v) is distinct from 'object' then
    raise exception 'La configuración está incompleta.' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_array_elements(coalesce(p #> '{desempeno,categorias}', '[]'))) not between 2 and 6 then
    raise exception 'Define entre 2 y 6 categorías de desempeño.' using errcode = '22023';
  end if;
  if not exists (select 1 from jsonb_array_elements(p #> '{desempeno,categorias}') c where (c ->> 'minimo')::numeric = 0) then
    raise exception 'Una categoría debe empezar en 0 para que todo resultado tenga categoría.' using errcode = '22023';
  end if;

  update public.configuracion set
    dias_laborables = (select coalesce(array_agg(distinct d::smallint order by d::smallint), '{}') from jsonb_array_elements_text(p -> 'diasLaborables') d),
    umbral_bono = (p #>> '{desempeno,umbralBono}')::smallint,
    max_correcciones = (p #>> '{induccion,maxCorrecciones}')::smallint,
    vac_dias_base = (v ->> 'diasBase')::smallint,
    vac_incremento = (v ->> 'incrementoAnual')::smallint,
    vac_maximo = (v ->> 'maximoVacaciones')::smallint,
    vac_bono_base = (v ->> 'bonoBase')::smallint,
    vac_bono_incremento = (v ->> 'bonoIncremento')::smallint,
    vac_bono_maximo = (v ->> 'maximoBono')::smallint,
    vac_criterio_bono = (v ->> 'criterioBonoPrimerAnio')::public.criterio_bono,
    vac_divisor = (v ->> 'divisorDiario')::smallint,
    vac_remunerar_descansos = (v ->> 'remunerarDescansos')::boolean,
    vac_plazo_meses = (v ->> 'plazoMeses')::smallint,
    vac_max_acumulados = (v ->> 'maximoAcumulados')::smallint,
    vac_dias_adicionales_empresa = (v ->> 'diasAdicionalesEmpresa')::smallint,
    vac_bono_adicional_empresa = (v ->> 'bonoAdicionalEmpresa')::smallint,
    vac_convenio_empresa = left(trim(coalesce(v ->> 'convenioEmpresa', '')), 300)
  where id = 1;

  -- Feriados: se quitan los que ya no están y se agregan o corrigen los demás.
  delete from public.feriados where fecha not in (
    select (f ->> 'fecha')::date from jsonb_array_elements(coalesce(p -> 'feriados', '[]')) f);
  insert into public.feriados (fecha, nombre, origen)
  select (f ->> 'fecha')::date, trim(f ->> 'nombre'), (f ->> 'origen')::public.origen_feriado from jsonb_array_elements(coalesce(p -> 'feriados', '[]')) f
  on conflict (fecha) do update set nombre = excluded.nombre, origen = excluded.origen
  where (public.feriados.nombre, public.feriados.origen) is distinct from (excluded.nombre, excluded.origen);

  for x in select * from jsonb_array_elements(coalesce(p -> 'permisos', '[]')) loop
    insert into public.config_permisos (tipo, requiere_soporte, documento, plazo_dias, protegido, retroactivo_dias)
    values ((x.value ->> 'tipo')::public.tipo_solicitud, (x.value ->> 'requiereSoporte')::boolean, trim(coalesce(x.value ->> 'documento', '')),
            (x.value ->> 'plazoDias')::smallint, (x.value ->> 'protegido')::boolean, (x.value ->> 'retroactivoDias')::smallint)
    on conflict (tipo) do update set requiere_soporte = excluded.requiere_soporte, documento = excluded.documento, plazo_dias = excluded.plazo_dias,
      protegido = excluded.protegido, retroactivo_dias = excluded.retroactivo_dias
    where (public.config_permisos.requiere_soporte, public.config_permisos.documento, public.config_permisos.plazo_dias, public.config_permisos.protegido, public.config_permisos.retroactivo_dias)
      is distinct from (excluded.requiere_soporte, excluded.documento, excluded.plazo_dias, excluded.protegido, excluded.retroactivo_dias);
  end loop;

  for x in select * from jsonb_each(coalesce(p -> 'umbrales', '{}')) loop
    insert into public.umbrales_cobertura (departamento_id, atencion, critica)
    values (privado.departamento_por_nombre(x.key), (x.value ->> 'atencion')::smallint, (x.value ->> 'critica')::smallint)
    on conflict (departamento_id) do update set atencion = excluded.atencion, critica = excluded.critica
    where (public.umbrales_cobertura.atencion, public.umbrales_cobertura.critica) is distinct from (excluded.atencion, excluded.critica);
  end loop;

  -- Categorías: se reemplazan completas (nombres y mínimos son únicos).
  if (select coalesce(jsonb_agg(jsonb_build_object('nombre', nombre, 'minimo', minimo) order by minimo), '[]') from public.categorias_desempeno)
     is distinct from (select coalesce(jsonb_agg(jsonb_build_object('nombre', trim(c ->> 'nombre'), 'minimo', (c ->> 'minimo')::smallint) order by (c ->> 'minimo')::smallint), '[]')
                       from jsonb_array_elements(p #> '{desempeno,categorias}') c) then
    delete from public.categorias_desempeno;
    insert into public.categorias_desempeno (nombre, minimo)
    select trim(c ->> 'nombre'), (c ->> 'minimo')::smallint from jsonb_array_elements(p #> '{desempeno,categorias}') c;
  end if;
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'Revisa los valores: hay un número o una opción que no es válida.' using errcode = '22023';
  when unique_violation then raise exception 'Hay valores repetidos (feriados o categorías).' using errcode = '23505';
  when not_null_violation then raise exception 'Faltan datos: revisa que cada feriado, permiso y categoría esté completo.' using errcode = '22023';
  when check_violation then raise exception 'Algún valor está fuera de los límites permitidos (los mínimos legales no se pueden reducir).' using errcode = '23514';
end $$;

-- =====================================================================
-- 2. Plantillas de inducción (la ruta asignada es una copia: no cambia)
-- =====================================================================
create function public.guardar_plantilla_induccion(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  v_dep smallint := privado.departamento_por_nombre(p ->> 'departamento');
  v_cargo integer := privado.cargo_por_nombre(p ->> 'cargo', v_dep);
  v_id uuid;
  e jsonb;
  t jsonb;
  v_etapa uuid;
  i integer := 0;
  j integer;
begin
  if jsonb_typeof(p -> 'etapas') is distinct from 'array' or jsonb_array_length(p -> 'etapas') = 0 then
    raise exception 'La plantilla necesita al menos una etapa.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.plantillas_induccion (nombre, descripcion, departamento_id, cargo_id, actualizada)
    values (privado.exigir_texto(p ->> 'nombre', 4, 'Escribe un nombre de al menos 4 caracteres.'), trim(coalesce(p ->> 'descripcion', '')), v_dep, v_cargo, privado.hoy())
    returning id into v_id;
  else
    update public.plantillas_induccion set nombre = privado.exigir_texto(p ->> 'nombre', 4, 'Escribe un nombre de al menos 4 caracteres.'),
      descripcion = trim(coalesce(p ->> 'descripcion', '')), departamento_id = v_dep, cargo_id = v_cargo, version = version + 1, actualizada = privado.hoy()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'La plantilla no existe.' using errcode = 'P0002'; end if;
    delete from public.plantilla_etapas where plantilla_id = v_id;
  end if;
  for e in select * from jsonb_array_elements(p -> 'etapas') loop
    i := i + 1;
    insert into public.plantilla_etapas (plantilla_id, clave, orden, dia, nombre, objetivo, explicacion, instrucciones, criterios, revisor)
    values (v_id, coalesce(nullif(e ->> 'id', ''), 'etapa-' || i), i, (e ->> 'dia')::smallint, trim(e ->> 'nombre'), trim(coalesce(e ->> 'objetivo', '')),
            trim(coalesce(e ->> 'explicacion', '')), trim(coalesce(e ->> 'instrucciones', '')),
            array(select trim(c) from jsonb_array_elements_text(coalesce(e -> 'criterios', '[]')) c where trim(c) <> ''), (e ->> 'revisor')::public.revisor_etapa)
    returning id into v_etapa;
    j := 0;
    for t in select * from jsonb_array_elements(coalesce(e -> 'tareas', '[]')) loop
      j := j + 1;
      insert into public.plantilla_tareas (etapa_id, clave, orden, titulo, descripcion, evidencia, restringida)
      values (v_etapa, coalesce(nullif(t ->> 'id', ''), 'tarea-' || i || '-' || j), j, trim(t ->> 'titulo'), trim(coalesce(t ->> 'descripcion', '')),
              trim(coalesce(t ->> 'evidencia', '')), coalesce((t ->> 'restringida')::boolean, false));
    end loop;
  end loop;
  return v_id;
exception
  when check_violation or not_null_violation then raise exception 'Revisa la plantilla: cada etapa necesita nombre, día (1 a 30) y al menos un criterio; cada tarea, un título de 4 a 80 caracteres.' using errcode = '23514';
  when unique_violation then raise exception 'Dos etapas no pueden vencer el mismo día.' using errcode = '23505';
  when invalid_text_representation then raise exception 'Revisa los valores de la plantilla.' using errcode = '22023';
end $$;

-- =====================================================================
-- 3. Matrices de desempeño (contenido editable solo en borrador)
-- =====================================================================
create function public.guardar_matriz(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  v_alcance public.alcance := (p ->> 'alcance')::public.alcance;
  v_dep smallint := case when v_alcance in ('Departamento', 'Cargo') then privado.departamento_por_nombre(p ->> 'departamento') end;
  v_cargo integer := case when v_alcance = 'Cargo' then privado.cargo_por_nombre(p ->> 'cargo', v_dep) end;
  v_emp uuid := case when v_alcance = 'Empleado' then nullif(p ->> 'empleadoId', '')::uuid end;
  v_estado public.estado_version;
  v_id uuid;
  x jsonb;
  i integer := 0;
begin
  if v_alcance = 'Empleado' and not exists (select 1 from public.empleados where id = v_emp and activo) then
    raise exception 'El empleado no existe o está inactivo.' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p -> 'indicadores') is distinct from 'array' or jsonb_array_length(p -> 'indicadores') not between 1 and 12 then
    raise exception 'La matriz debe tener entre 1 y 12 indicadores.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.matrices (nombre, descripcion, alcance, departamento_id, cargo_id, empleado_id, actualizada)
    values (privado.exigir_texto(p ->> 'nombre', 4, 'Escribe un nombre de al menos 4 caracteres.'), trim(coalesce(p ->> 'descripcion', '')), v_alcance, v_dep, v_cargo, v_emp, privado.hoy())
    returning id into v_id;
  else
    select estado into v_estado from public.matrices where id = p_id for update;
    if not found then raise exception 'La matriz no existe.' using errcode = 'P0002'; end if;
    if v_estado = 'Archivada' then raise exception 'Una matriz archivada no se edita: duplícala para reutilizarla.' using errcode = 'P0001'; end if;
    if v_estado = 'Activa' then
      raise exception 'Una matriz activa no se edita directamente: pásala a borrador, modifícala y vuelve a activarla (se guarda una nueva versión).' using errcode = 'P0001';
    end if;
    update public.matrices set nombre = privado.exigir_texto(p ->> 'nombre', 4, 'Escribe un nombre de al menos 4 caracteres.'), descripcion = trim(coalesce(p ->> 'descripcion', '')),
      alcance = v_alcance, departamento_id = v_dep, cargo_id = v_cargo, empleado_id = v_emp, actualizada = privado.hoy()
    where id = p_id returning id into v_id;
    delete from public.matriz_indicadores where matriz_id = v_id;
  end if;
  for x in select * from jsonb_array_elements(p -> 'indicadores') loop
    i := i + 1;
    insert into public.matriz_indicadores (matriz_id, clave, orden, nombre, descripcion, objetivo, tipo, unidad, meta, sentido, peso, criterio, evidencia, responsable)
    values (v_id, coalesce(nullif(x ->> 'id', ''), 'i' || i), i, trim(x ->> 'nombre'), trim(coalesce(x ->> 'descripcion', '')), trim(coalesce(x ->> 'objetivo', '')),
            (x ->> 'tipo')::public.tipo_indicador, trim(coalesce(x ->> 'unidad', '')),
            case when x ->> 'tipo' = 'Cuantitativo' then (x ->> 'meta')::numeric end, coalesce((x ->> 'sentido')::public.sentido, 'Mayor es mejor'),
            (x ->> 'peso')::numeric, trim(coalesce(x ->> 'criterio', '')), trim(coalesce(x ->> 'evidencia', '')),
            coalesce((x ->> 'responsable')::public.responsable_dato, 'Supervisor directo'));
  end loop;
  return v_id;
exception
  when check_violation or not_null_violation then raise exception 'Revisa la matriz: cada indicador necesita nombre, ponderación (mayor que 0) y, si es cuantitativo, meta y unidad.' using errcode = '23514';
  when unique_violation then raise exception 'Hay indicadores repetidos.' using errcode = '23505';
  when invalid_text_representation then raise exception 'Revisa los valores de la matriz.' using errcode = '22023';
end $$;

-- =====================================================================
-- 4. Planes de bonos (contenido editable solo en borrador)
-- =====================================================================
create function public.guardar_plan_bono(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  v_alcance public.alcance := (p ->> 'alcance')::public.alcance;
  v_dep smallint := case when v_alcance in ('Departamento', 'Cargo') then privado.departamento_por_nombre(p ->> 'departamento') end;
  v_cargo integer := case when v_alcance = 'Cargo' then privado.cargo_por_nombre(p ->> 'cargo', v_dep) end;
  v_emp uuid := case when v_alcance = 'Empleado' then nullif(p ->> 'empleadoId', '')::uuid end;
  v_modalidad public.modalidad_bono := (p ->> 'modalidad')::public.modalidad_bono;
  v_estado public.estado_version;
  v_id uuid;
begin
  if v_alcance = 'Empleado' and not exists (select 1 from public.empleados where id = v_emp and activo) then
    raise exception 'El empleado no existe o está inactivo.' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p -> 'variables') is distinct from 'array' or jsonb_array_length(p -> 'variables') not between 1 and 6 then
    raise exception 'El plan debe tener entre 1 y 6 variables.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.planes_bono (nombre, descripcion, alcance, departamento_id, cargo_id, empleado_id, periodicidad, vigencia_desde, vigencia_hasta, monto_maximo,
      moneda, modalidad, meta_fija, redondeo, modo_redondeo, actualizada)
    values (privado.exigir_texto(p ->> 'nombre', 4, 'Escribe un nombre de al menos 4 caracteres.'), trim(coalesce(p ->> 'descripcion', '')), v_alcance, v_dep, v_cargo, v_emp,
      (p ->> 'periodicidad')::public.periodicidad, (p ->> 'vigenciaDesde')::date, (p ->> 'vigenciaHasta')::date, (p ->> 'montoMaximo')::numeric,
      (p ->> 'moneda')::public.moneda, v_modalidad, case when v_modalidad = 'Monto fijo' then (p ->> 'metaFija')::numeric end,
      (p ->> 'redondeo')::public.redondeo, (p ->> 'modoRedondeo')::public.modo_redondeo, privado.hoy())
    returning id into v_id;
  else
    select estado into v_estado from public.planes_bono where id = p_id for update;
    if not found then raise exception 'El plan no existe.' using errcode = 'P0002'; end if;
    if v_estado = 'Archivada' then raise exception 'Un plan archivado no se edita: duplícalo para reutilizarlo.' using errcode = 'P0001'; end if;
    if v_estado = 'Activa' then
      raise exception 'Un plan activo no se edita directamente: pásalo a borrador, modifícalo y vuelve a activarlo (se guarda una nueva versión).' using errcode = 'P0001';
    end if;
    update public.planes_bono set nombre = privado.exigir_texto(p ->> 'nombre', 4, 'Escribe un nombre de al menos 4 caracteres.'), descripcion = trim(coalesce(p ->> 'descripcion', '')),
      alcance = v_alcance, departamento_id = v_dep, cargo_id = v_cargo, empleado_id = v_emp, periodicidad = (p ->> 'periodicidad')::public.periodicidad,
      vigencia_desde = (p ->> 'vigenciaDesde')::date, vigencia_hasta = (p ->> 'vigenciaHasta')::date, monto_maximo = (p ->> 'montoMaximo')::numeric,
      moneda = (p ->> 'moneda')::public.moneda, modalidad = v_modalidad, meta_fija = case when v_modalidad = 'Monto fijo' then (p ->> 'metaFija')::numeric end,
      redondeo = (p ->> 'redondeo')::public.redondeo, modo_redondeo = (p ->> 'modoRedondeo')::public.modo_redondeo, actualizada = privado.hoy()
    where id = p_id returning id into v_id;
    delete from public.plan_variables where plan_id = v_id;
    delete from public.plan_condiciones where plan_id = v_id;
    delete from public.plan_tramos where plan_id = v_id;
  end if;
  insert into public.plan_variables (plan_id, clave, tipo, peso, meta, penalizacion)
  select v_id, coalesce(nullif(x ->> 'id', ''), 'v' || n), (x ->> 'tipo')::public.tipo_variable, (x ->> 'peso')::numeric,
         (x ->> 'meta')::numeric::smallint, (x ->> 'penalizacion')::numeric::smallint
  from jsonb_array_elements(p -> 'variables') with ordinality as v(x, n);
  insert into public.plan_condiciones (plan_id, clave, tipo, valor, descripcion)
  select v_id, coalesce(nullif(x ->> 'id', ''), 'c' || n), (x ->> 'tipo')::public.tipo_condicion, (x ->> 'valor')::numeric, trim(coalesce(x ->> 'descripcion', ''))
  from jsonb_array_elements(coalesce(p -> 'condiciones', '[]')) with ordinality as c(x, n);
  if v_modalidad = 'Escala' then
    insert into public.plan_tramos (plan_id, desde, porcentaje)
    select v_id, (x ->> 'desde')::numeric, (x ->> 'porcentaje')::numeric from jsonb_array_elements(coalesce(p -> 'escala', '[]')) x;
  end if;
  return v_id;
exception
  when check_violation or not_null_violation then
    raise exception 'Revisa el plan: vigencia, monto máximo (mayor que 0), meta del monto fijo, ponderaciones y metas de las variables.' using errcode = '23514';
  when unique_violation then raise exception 'Una variable, condición o tramo está repetido.' using errcode = '23505';
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then raise exception 'Revisa los valores del plan.' using errcode = '22023';
end $$;

-- =====================================================================
-- 5. Reasignar la evaluación al supervisor directo actual
-- =====================================================================
create function public.reasignar_evaluador(p_evaluacion uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_rrhh();
  ev public.evaluaciones;
  v_sup public.empleados;
begin
  select * into ev from public.evaluaciones where id = p_evaluacion for update;
  if not found then raise exception 'La evaluación no existe.' using errcode = 'P0002'; end if;
  if ev.estado in ('Validada', 'Cerrada') then raise exception 'La evaluación ya fue validada.' using errcode = '23514'; end if;
  if (select estado from public.ciclos where id = ev.ciclo_id) <> 'Abierto' then raise exception 'El ciclo está cerrado.' using errcode = '23514'; end if;
  select s.* into v_sup from public.empleados e join public.empleados s on s.id = e.supervisor_id where e.id = ev.empleado_id;
  if v_sup.id is null or v_sup.id = ev.evaluador_id then raise exception 'El evaluador ya es el supervisor directo actual.' using errcode = '23514'; end if;
  if not v_sup.activo then raise exception 'El supervisor directo actual está inactivo.' using errcode = '23514'; end if;
  if ev.estado = 'Enviada' then raise exception 'Devuelve primero la evaluación enviada.' using errcode = '23514'; end if;
  update public.evaluaciones set evaluador_id = v_sup.id where id = ev.id;
  perform privado.evento('evaluacion', ev.id, v_yo, 'Evaluador reasignado', 'Nuevo evaluador: ' || v_sup.nombre);
end $$;

-- =====================================================================
-- 6. Borrador de evaluación: conserva la evidencia de cada indicador
--    (misma firma y mismas reglas que en 04; solo agrega ruta_archivo y nombre_archivo)
-- =====================================================================
create or replace function privado.aplicar_borrador(p_evaluacion uuid, p_calificaciones jsonb, p_fortalezas text, p_mejoras text, p_observaciones text) returns public.evaluaciones
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_sesion();
  ev public.evaluaciones;
  v_claves text[];
  c jsonb;
  v_ruta text;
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
    v_ruta := nullif(c ->> 'rutaArchivo', '');
    -- La evidencia vive en la carpeta de la persona evaluada (bucket evidencias-desempeno).
    if v_ruta is not null and privado.carpeta_empleado(v_ruta) is distinct from ev.empleado_id then
      raise exception 'La evidencia debe guardarse en la carpeta de la persona evaluada.' using errcode = '42501';
    end if;
    insert into public.calificaciones (evaluacion_id, indicador_clave, nota, alcanzado, comentario, ruta_archivo, nombre_archivo)
    values (ev.id, c ->> 'indicadorId', (c ->> 'nota')::smallint, (c ->> 'alcanzado')::numeric, coalesce(trim(c ->> 'comentario'), ''),
            v_ruta, case when v_ruta is not null then left(trim(coalesce(c ->> 'nombreArchivo', 'evidencia')), 200) end);
  end loop;
  update public.evaluacion_contenido set fortalezas = trim(coalesce(p_fortalezas, '')), mejoras = trim(coalesce(p_mejoras, '')),
    observaciones = trim(coalesce(p_observaciones, '')) where evaluacion_id = ev.id;
  return ev;
exception when unique_violation then raise exception 'Un indicador solo puede calificarse una vez.' using errcode = '23505';
end $$;

-- =====================================================================
-- 7. Permisos: solo cuentas con sesión (nunca anon); las ayudas internas no se publican
-- =====================================================================
revoke all on function public.guardar_configuracion(jsonb), public.guardar_plantilla_induccion(uuid, jsonb), public.guardar_matriz(uuid, jsonb),
  public.guardar_plan_bono(uuid, jsonb), public.reasignar_evaluador(uuid) from public, anon;
grant execute on function public.guardar_configuracion(jsonb), public.guardar_plantilla_induccion(uuid, jsonb), public.guardar_matriz(uuid, jsonb),
  public.guardar_plan_bono(uuid, jsonb), public.reasignar_evaluador(uuid) to authenticated;
revoke all on function privado.departamento_por_nombre(text), privado.cargo_por_nombre(text, smallint) from public, anon, authenticated;
grant execute on function privado.departamento_por_nombre(text), privado.cargo_por_nombre(text, smallint) to service_role;

commit;
