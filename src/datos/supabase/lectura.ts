// Lectura de Portal360 desde Supabase (fase 5). Convierte las filas de la base en los mismos tipos
// que usa el modo demostración, así las pantallas no cambian.
//
// * En el navegador cada consulta pasa por RLS: la base solo devuelve lo que la persona puede ver.
//   Aquí no se «filtra por seguridad»: solo se da forma a lo recibido (y se ocultan listas de gestión
//   que las pantallas personales no usan, igual que en la demostración).
// * El motor de cálculo del servidor (Edge Function motor-calculo) usa esta misma lectura con
//   `servidor: true`: allí ve todos los datos para calcular, y nunca los envía al navegador.
import type { SupabaseClient } from '@supabase/supabase-js'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { periodosDe } from '@/dominio/bonos'
import { crearConfiguracion } from '@/dominio/configuracion'
import type {
  Acceso, AjustePago, Archivo, Ausencia, Bono, Bucket, Calculo, CalculoVacacional, Calificacion, Ciclo, Compensacion, Configuracion, CopiaMatriz, CopiaPlan,
  Datos, Departamento, Distincion, Empleado, EstimacionVacacional, Evaluacion, Evento, Extension, Feriado, Incidencia, Matriz, Objetivo, ParametrosVacacionales,
  PlanBono, PlantillaInduccion, Postergacion, Reconocimiento, Resultado, Rol, RutaInduccion, Solicitud, Soporte, Tasa, Verificacion,
} from '@/tipos'

/** Fila tal como la devuelve PostgREST. */
// oxlint-disable-next-line typescript/no-explicit-any
export type Fila = Record<string, any>

/** Error al leer: la capa que llama decide cómo mostrarlo. */
export class ErrorLectura extends Error {
  readonly causa: { message?: string; code?: string }
  constructor(causa: { message?: string; code?: string }) {
    super(causa.message ?? 'Error de lectura')
    this.causa = causa
  }
}

const TAMANO_PAGINA = 1000

/** Lee una tabla completa en páginas (PostgREST limita cada respuesta a 1000 filas). */
async function todo(cliente: SupabaseClient, tabla: string, columnas = '*', orden?: string): Promise<Fila[]> {
  const filas: Fila[] = []
  for (let desde = 0; ; desde += TAMANO_PAGINA) {
    let consulta = cliente.from(tabla).select(columnas)
    if (orden) consulta = consulta.order(orden)
    const { data, error } = await consulta.range(desde, desde + TAMANO_PAGINA - 1)
    if (error) throw new ErrorLectura(error)
    filas.push(...((data ?? []) as unknown as Fila[]))
    if (!data || data.length < TAMANO_PAGINA) return filas
  }
}

async function funcion(cliente: SupabaseClient, nombre: string): Promise<Fila[]> {
  const { data, error } = await cliente.rpc(nombre)
  if (error) throw new ErrorLectura(error)
  return (data ?? []) as Fila[]
}

const agrupar = (filas: Fila[], clave: string) => {
  const m = new Map<string, Fila[]>()
  for (const f of filas) {
    const k = String(f[clave])
    const lista = m.get(k)
    if (lista) lista.push(f)
    else m.set(k, [f])
  }
  return (k: string | null | undefined) => (k == null ? [] : m.get(String(k)) ?? [])
}
const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v))
const numONull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))
const opcional = <K extends string, V>(clave: K, valor: V | null | undefined) => (valor === null || valor === undefined ? {} : { [clave]: valor } as Record<K, V>)

/** Archivo guardado en un bucket privado (solo metadatos: el contenido se pide con un enlace firmado). */
export function archivoDe(bucket: Bucket, ruta: string | null | undefined, nombre: string | null | undefined, tamano?: number | null, tipo?: string | null): Archivo | undefined {
  if (!ruta && !nombre) return undefined
  return { nombre: nombre ?? 'archivo', tamano: num(tamano), tipo: tipo ?? '', ...(ruta ? { almacen: { bucket, ruta } } : {}) }
}

/* ---------------- Empleados, accesos y catálogos ---------------- */

export const COLUMNAS_EMPLEADO = 'id, nombre, correo, rol, supervisor_id, ingreso, dias_vacaciones, activo, avatar_color, avatar_estilo, cargos(nombre), departamentos(nombre)'

export function aEmpleado(f: Fila): Empleado {
  return {
    id: f.id, nombre: f.nombre, correo: f.correo, cargo: f.cargos?.nombre ?? '', departamento: (f.departamentos?.nombre ?? 'Operaciones') as Departamento,
    rol: f.rol as Rol, supervisorId: f.supervisor_id, ingreso: f.ingreso, diasVacaciones: f.dias_vacaciones, activo: f.activo,
    ...(f.avatar_color !== null && f.avatar_estilo !== null && f.avatar_color !== undefined ? { avatar: { color: f.avatar_color, estilo: f.avatar_estilo } } : {}),
  }
}

const ESTADOS_ACCESO: Acceso['estado'][] = ['Sin cuenta', 'Invitación pendiente', 'Cuenta activa', 'Acceso desactivado']
export function aAcceso(f: Fila): Acceso {
  return {
    empleadoId: f.empleado_id, estado: ESTADOS_ACCESO.includes(f.estado) ? f.estado : 'Sin cuenta',
    accesoActivo: f.acceso_activo, invitacionEnviada: f.invitacion_enviada_en, invitacionVence: f.invitacion_vence_en,
    invitacionVencida: f.invitacion_vencida, ultimoAcceso: f.ultimo_acceso,
  }
}

/* ---------------- Configuración ---------------- */

/** Parámetros vacacionales guardados con los nombres de las columnas de «configuracion» (vac_*). */
export function parametrosDeFila(c: Fila, base: ParametrosVacacionales): ParametrosVacacionales {
  const n = (k: string, d: number) => (c[k] === undefined || c[k] === null ? d : Number(c[k]))
  return {
    diasBase: n('vac_dias_base', base.diasBase), incrementoAnual: n('vac_incremento', base.incrementoAnual), maximoVacaciones: n('vac_maximo', base.maximoVacaciones),
    bonoBase: n('vac_bono_base', base.bonoBase), bonoIncremento: n('vac_bono_incremento', base.bonoIncremento), maximoBono: n('vac_bono_maximo', base.maximoBono),
    criterioBonoPrimerAnio: c.vac_criterio_bono ?? base.criterioBonoPrimerAnio, divisorDiario: n('vac_divisor', base.divisorDiario),
    remunerarDescansos: c.vac_remunerar_descansos ?? base.remunerarDescansos, plazoMeses: n('vac_plazo_meses', base.plazoMeses),
    maximoAcumulados: n('vac_max_acumulados', base.maximoAcumulados), diasAdicionalesEmpresa: n('vac_dias_adicionales_empresa', base.diasAdicionalesEmpresa),
    bonoAdicionalEmpresa: n('vac_bono_adicional_empresa', base.bonoAdicionalEmpresa), convenioEmpresa: c.vac_convenio_empresa ?? base.convenioEmpresa,
  }
}

function aConfiguracion(cfg: Fila | undefined, feriados: Fila[], permisos: Fila[], umbrales: Fila[], categorias: Fila[], deptoDe: (id: number) => string | undefined): Configuracion {
  const base = crearConfiguracion()
  if (!cfg) return base
  const umbralesPorDepto = { ...base.umbrales }
  for (const u of umbrales) {
    const d = deptoDe(u.departamento_id) as Departamento | undefined
    if (d) umbralesPorDepto[d] = { atencion: u.atencion, critica: u.critica }
  }
  const orden = base.permisos.map((p) => p.tipo as string)
  return {
    diasLaborables: [...(cfg.dias_laborables ?? base.diasLaborables)].map(Number),
    feriados: feriados.map((f): Feriado => ({ fecha: f.fecha, nombre: f.nombre, origen: f.origen })).sort((a, b) => a.fecha.localeCompare(b.fecha)),
    permisos: permisos.length
      ? permisos.map((p) => ({ tipo: p.tipo, requiereSoporte: p.requiere_soporte, documento: p.documento, plazoDias: p.plazo_dias, protegido: p.protegido, retroactivoDias: p.retroactivo_dias }))
        .sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo))
      : base.permisos,
    umbrales: umbralesPorDepto,
    desempeno: {
      categorias: categorias.length ? categorias.map((c) => ({ nombre: c.nombre, minimo: c.minimo })).sort((a, b) => b.minimo - a.minimo) : base.desempeno.categorias,
      umbralBono: cfg.umbral_bono ?? base.desempeno.umbralBono,
    },
    induccion: { maxCorrecciones: cfg.max_correcciones ?? base.induccion.maxCorrecciones },
    vacaciones: parametrosDeFila(cfg, base.vacaciones),
    bonos: { separacionEstricta: cfg.separacion_estricta ?? true },
  }
}

/* ---------------- Historial (línea de tiempo) ---------------- */

const aEvento = (h: Fila): Evento => ({ fecha: h.fecha, actorId: h.actor_id ?? 'sistema', accion: h.accion, ...opcional('detalle', h.detalle) })

/* ---------------- Lectura completa ---------------- */

export interface OpcionesLectura {
  /** Persona en sesión (en el navegador). */
  usuarioId?: string
  /** Rol de la persona en sesión según la base. */
  rol?: Rol
  /** Motor del servidor (service_role): sin funciones que exigen sesión y con todos los datos. */
  servidor?: boolean
}

export async function leerDatos(cliente: SupabaseClient, op: OpcionesLectura = {}): Promise<Datos> {
  const gestor = op.servidor || op.rol === 'admin'
  const vacia = async () => [] as Fila[]
  const t = (tabla: string, columnas?: string, orden?: string) => todo(cliente, tabla, columnas, orden)

  const [
    filasEmpleados, cargos, departamentos, configuracion, feriados, configPermisos, umbrales, categorias,
    solicitudes, soportes, incidencias, historial,
    plantillas, plantillaEtapas, plantillaTareas, rutas, rutaEtapas, rutaTareas, detalles, observaciones, extensiones, motivos, reconocimientosInd,
    matrices, indicadores, objetivos, avances, evidencias, ciclos, evaluaciones, contenidos, calificaciones, envios, observacionesEv,
    planes, variables, condiciones, tramos, tasas, verificaciones, bonos, ajustes, usos, distinciones,
    condicionesComp, salarios, ajustesSaldo, postergaciones, estimaciones,
    ausencias, directorio, bonosEquipo, accesos,
  ] = await Promise.all([
    t('empleados', COLUMNAS_EMPLEADO, 'nombre'), t('cargos', 'id, nombre, departamento_id', 'nombre'), t('departamentos', 'id, nombre', 'nombre'),
    t('configuracion'), t('feriados', '*', 'fecha'), t('config_permisos'), t('umbrales_cobertura'), t('categorias_desempeno'),
    t('solicitudes', '*', 'creada_en'), t('soportes', '*', 'cargado_en'), t('incidencias', '*', 'fecha'),
    t('historial_eventos', 'entidad, entidad_id, actor_id, accion, detalle, fecha', 'id'),
    gestor ? t('plantillas_induccion') : vacia(), gestor ? t('plantilla_etapas', '*', 'orden') : vacia(), gestor ? t('plantilla_tareas', '*', 'orden') : vacia(),
    t('rutas_induccion', '*', 'inicio'), t('ruta_etapas', '*', 'orden'), t('ruta_tareas', '*', 'orden'), t('ruta_tarea_detalle'), t('tarea_observaciones', '*', 'fecha'),
    t('extensiones_plazo', '*', 'fecha'), t('extension_motivos'), t('reconocimientos_induccion', '*', 'fecha'),
    gestor ? t('matrices', '*', 'nombre') : vacia(), gestor ? t('matriz_indicadores', '*', 'orden') : vacia(),
    t('objetivos', '*', 'creado_en'), t('objetivo_avances', '*', 'fecha'), t('objetivo_evidencias', '*', 'fecha'), t('ciclos', '*', 'inicio'),
    t('evaluaciones', '*', 'creada_en'), t('evaluacion_contenido'), t('calificaciones'), t('evaluacion_envios', '*', 'numero'), t('evaluacion_observaciones', '*', 'numero'),
    t('planes_bono', '*', 'nombre'), t('plan_variables'), t('plan_condiciones'), t('plan_tramos'), t('tasas_bcv', '*', 'fecha'),
    gestor ? t('verificaciones_condicion', '*', 'fecha') : vacia(), t('bonos', '*', 'calculado_en'), t('ajustes_pago', '*', 'fecha'), gestor ? t('bono_usos') : vacia(),
    t('distinciones', '*', 'propuesto_en'),
    t('compensacion_condiciones', '*', 'registrado_en'), t('salarios_mensuales', '*', 'registrado_en'), t('ajustes_saldo', '*', 'fecha'), t('postergaciones', '*', 'fecha'),
    t('estimaciones_vacacionales', '*', 'creada_en'),
    op.servidor ? vacia() : funcion(cliente, 'ausencias_visibles'), op.servidor ? vacia() : funcion(cliente, 'directorio'),
    op.servidor || gestor ? vacia() : funcion(cliente, 'bonos_equipo'),
    op.servidor || !gestor ? vacia() : funcion(cliente, 'estado_accesos'),
  ])

  const nombreDepto = new Map(departamentos.map((d) => [Number(d.id), d.nombre as string]))
  const nombreCargo = new Map(cargos.map((c) => [Number(c.id), c.nombre as string]))
  const deptoDe = (id: number | null | undefined) => (id == null ? undefined : nombreDepto.get(Number(id)))
  const depto = (id: number | null | undefined) => (deptoDe(id) ?? null) as Departamento | null
  const cargo = (id: number | null | undefined) => (id == null ? null : nombreCargo.get(Number(id)) ?? null)
  const eventos = agrupar(historial, 'entidad_id')
  const historialDe = (entidad: string, id: string) => eventos(id).filter((h) => h.entidad === entidad).map(aEvento)

  const empleados = filasEmpleados.map(aEmpleado)
  const config = aConfiguracion(configuracion[0], feriados, configPermisos, umbrales, categorias, deptoDe)

  /* ---------- Solicitudes, soportes, incidencias ---------- */
  const listaSolicitudes = solicitudes.map((s): Solicitud => ({
    id: s.id, empleadoId: s.empleado_id, tipo: s.tipo, desde: s.desde, hasta: s.hasta, motivo: s.motivo, estado: s.estado,
    creada: String(s.creada_en).slice(0, 10), urgente: s.urgente, ...opcional('planId', s.plan_id), ...opcional('resueltaPor', s.resuelta_por),
    ...opcional('comentario', s.comentario), historial: historialDe('solicitud', s.id),
  })).reverse()
  const listaSoportes = soportes.map((d): Soporte => ({
    id: d.id, solicitudId: d.solicitud_id, empleadoId: d.empleado_id, version: d.version,
    archivo: archivoDe('soportes-permisos', d.ruta_archivo, d.nombre_archivo, d.tamano, d.tipo_mime)!, cargadoEn: d.cargado_en, fueraDePlazo: d.fuera_de_plazo,
    estado: d.estado, ...opcional('observacion', d.observacion), ...opcional('revisadoPor', d.revisado_por), ...opcional('revisadoEn', d.revisado_en),
  }))
  const listaIncidencias = incidencias.map((i): Incidencia => ({ id: i.id, empleadoId: i.empleado_id, tipo: i.tipo, fecha: i.fecha, descripcion: i.descripcion })).reverse()

  /* ---------- Inducción ---------- */
  const etapasDePlantilla = agrupar(plantillaEtapas, 'plantilla_id')
  const tareasDeEtapaPlantilla = agrupar(plantillaTareas, 'etapa_id')
  const listaPlantillas = plantillas.map((p): PlantillaInduccion => ({
    id: p.id, nombre: p.nombre, descripcion: p.descripcion, departamento: depto(p.departamento_id), cargo: cargo(p.cargo_id), actualizada: p.actualizada,
    etapas: etapasDePlantilla(p.id).map((e) => ({
      id: e.clave, dia: e.dia, nombre: e.nombre, objetivo: e.objetivo, explicacion: e.explicacion, instrucciones: e.instrucciones, criterios: e.criterios ?? [], revisor: e.revisor,
      tareas: tareasDeEtapaPlantilla(e.id).map((x) => ({ id: x.clave, titulo: x.titulo, descripcion: x.descripcion, evidencia: x.evidencia, restringida: x.restringida })),
    })),
  }))
  const etapasDeRuta = agrupar(rutaEtapas, 'ruta_id')
  const tareasDeEtapa = agrupar(rutaTareas, 'etapa_id')
  const detalleDe = new Map(detalles.map((d) => [d.tarea_id as string, d]))
  const observacionesDe = agrupar(observaciones, 'tarea_id')
  const extensionesDe = agrupar(extensiones, 'ruta_id')
  const motivoDe = new Map(motivos.map((m) => [m.extension_id as string, m.motivo as string]))
  const listaRutas = rutas.map((r): RutaInduccion => ({
    id: r.id, empleadoId: r.empleado_id, plantillaId: r.plantilla_id ?? '', plantillaNombre: r.plantilla_nombre, inicio: r.inicio, cohorte: r.cohorte,
    etapas: etapasDeRuta(r.id).map((e) => ({
      id: e.id, dia: e.dia, nombre: e.nombre, objetivo: e.objetivo, explicacion: e.explicacion, instrucciones: e.instrucciones, criterios: e.criterios ?? [], revisor: e.revisor,
      tareas: tareasDeEtapa(e.id).map((x) => {
        const d = detalleDe.get(x.id)
        const archivo = archivoDe('evidencias-induccion', d?.ruta_archivo, d?.nombre_archivo, d?.tamano, d?.tipo_mime)
        return {
          id: x.id, titulo: x.titulo, descripcion: x.descripcion, evidencia: x.evidencia, restringida: x.restringida, estado: x.estado, correcciones: x.correcciones,
          ...opcional('entregadaEn', x.entregada_en), ...opcional('validadaPor', x.validada_por), ...opcional('validadaEn', x.validada_en),
          ...opcional('nota', d?.nota), ...opcional('observacion', d?.observacion), ...opcional('archivo', archivo),
          observaciones: observacionesDe(x.id).map((o) => ({
            fecha: o.fecha, actorId: o.actor_id, texto: o.texto, conformidad: o.conformidad,
            ...opcional('archivo', archivoDe('evidencias-induccion', o.ruta_archivo, o.nombre_archivo)),
          })),
        }
      }),
    })),
    // El supervisor no recibe el motivo (puede revelar una ausencia médica): RLS no se lo entrega.
    extensiones: extensionesDe(r.id).map((x): Extension => ({
      fecha: x.fecha, actorId: x.actor_id ?? 'sistema', dias: x.dias, atribuible: x.atribuible, motivo: motivoDe.get(x.id) ?? 'Justificación reservada a Recursos Humanos.',
    })),
    historial: historialDe('ruta', r.id),
  }))
  const listaReconocimientos = reconocimientosInd.map((x): Reconocimiento => ({
    id: x.id, empleadoId: x.empleado_id, tipo: x.tipo, rutaId: x.ruta_id, cohorte: x.cohorte, fecha: x.fecha, detalle: x.detalle, bono: 'Pendiente de la fase 2F',
    ...(x.anulado_en ? { anulado: { fecha: x.anulado_en, actorId: x.anulado_por, motivo: x.anulado_motivo ?? '' } } : {}),
  }))

  /* ---------- Desempeño ---------- */
  const indicadoresDe = agrupar(indicadores, 'matriz_id')
  const listaMatrices = matrices.map((m): Matriz => ({
    id: m.id, nombre: m.nombre, descripcion: m.descripcion, alcance: m.alcance, departamento: depto(m.departamento_id), cargo: cargo(m.cargo_id), empleadoId: m.empleado_id,
    estado: m.estado, version: m.version, actualizada: m.actualizada,
    indicadores: indicadoresDe(m.id).map((i) => ({
      id: i.clave, nombre: i.nombre, descripcion: i.descripcion, objetivo: i.objetivo, tipo: i.tipo, unidad: i.unidad, meta: numONull(i.meta), sentido: i.sentido,
      peso: num(i.peso), criterio: i.criterio, evidencia: i.evidencia, responsable: i.responsable,
    })),
  }))
  const avancesDe = agrupar(avances, 'objetivo_id')
  const evidenciasDe = agrupar(evidencias, 'objetivo_id')
  const listaObjetivos = objetivos.map((o): Objetivo => ({
    id: o.id, titulo: o.titulo, descripcion: o.descripcion, alcance: o.alcance, empleadoId: o.empleado_id, cargo: cargo(o.cargo_id), departamento: depto(o.departamento_id),
    unidad: o.unidad, meta: num(o.meta), sentido: o.sentido, alcanzado: num(o.alcanzado), limite: o.limite, creadoPor: o.creado_por ?? '',
    avances: avancesDe(o.id).map((a) => ({ fecha: a.fecha, actorId: a.actor_id, valor: num(a.valor), observacion: a.observacion })),
    evidencias: evidenciasDe(o.id).map((x) => ({
      fecha: x.fecha, actorId: x.actor_id, nota: x.nota, archivo: archivoDe('evidencias-desempeno', x.ruta_archivo, x.nombre_archivo, x.tamano, x.tipo_mime)!,
    })),
  }))
  const listaCiclos = ciclos.map((c): Ciclo => ({
    id: c.id, nombre: c.nombre, periodicidad: c.periodicidad, inicio: c.inicio, cierre: c.cierre, estado: c.estado, evaluador: 'Supervisor directo', validador: 'Recursos Humanos',
  }))
  const contenidoDe = new Map(contenidos.map((c) => [c.evaluacion_id as string, c]))
  const calificacionesDe = agrupar(calificaciones, 'evaluacion_id')
  const enviosDe = agrupar(envios, 'evaluacion_id')
  const observacionesDeEv = agrupar(observacionesEv, 'evaluacion_id')
  /** Calificación guardada (columna snake_case) o copiada en un envío (camelCase en los datos de demostración). */
  const aCalificacion = (c: Fila): Calificacion => ({
    indicadorId: c.indicadorId ?? c.indicador_clave, nota: numONull(c.nota), alcanzado: numONull(c.alcanzado), comentario: c.comentario ?? '',
    ...opcional('archivo', c.archivo ?? archivoDe('evidencias-desempeno', c.ruta_archivo, c.nombre_archivo)),
  })
  const aResultado = (r: Fila | null | undefined, puntuacion?: unknown, categoria?: unknown): Resultado | null => {
    if (!r && puntuacion == null) return null
    return {
      puntuacion: num(r?.puntuacion ?? puntuacion), categoria: (r?.categoria ?? categoria ?? '') as string,
      detalle: ((r?.detalle ?? []) as Fila[]).map((d) => ({ indicadorId: d.indicadorId, puntos: num(d.puntos), aporte: num(d.aporte), regla: d.regla ?? '' })),
    }
  }
  const SIN_MATRIZ: CopiaMatriz = { id: '', nombre: 'Se mostrará cuando RR. HH. valide la evaluación', version: 0, indicadores: [] }
  const listaEvaluaciones = evaluaciones.map((e): Evaluacion => {
    // La persona evaluada no recibe el contenido hasta la validación (RLS): solo ve el estado.
    const c = contenidoDe.get(e.id)
    return {
      id: e.id, cicloId: e.ciclo_id, empleadoId: e.empleado_id, evaluadorId: e.evaluador_id, estado: e.estado,
      matriz: c ? (c.matriz_copia as CopiaMatriz) : SIN_MATRIZ,
      calificaciones: calificacionesDe(e.id).map(aCalificacion),
      fortalezas: c?.fortalezas ?? '', mejoras: c?.mejoras ?? '', observaciones: c?.observaciones ?? '',
      resultado: c ? aResultado(c.resultado, c.puntuacion, c.categoria) : null,
      envios: enviosDe(e.id).map((x) => ({
        fecha: x.fecha, actorId: x.actor_id, calificaciones: ((x.calificaciones ?? []) as Fila[]).map(aCalificacion),
        resultado: aResultado(x.resultado, x.puntuacion, x.categoria)!,
      })),
      ...opcional('validadaPor', e.validada_por), ...opcional('validadaEn', e.validada_en), ...opcional('cerradaPor', e.cerrada_por), ...opcional('cerradaEn', e.cerrada_en),
      observacionesTrabajador: observacionesDeEv(e.id).map((o) => ({
        fecha: o.fecha, texto: o.texto, ...(o.respuesta ? { respuesta: { fecha: o.respondida_en, actorId: o.respondida_por, texto: o.respuesta } } : {}),
      })),
      historial: historialDe('evaluacion', e.id),
    }
  })

  /* ---------- Bonos y reconocimientos ---------- */
  const variablesDe = agrupar(variables, 'plan_id')
  const condicionesDe = agrupar(condiciones, 'plan_id')
  const tramosDe = agrupar(tramos, 'plan_id')
  const listaPlanes = planes.map((p): PlanBono => ({
    id: p.id, nombre: p.nombre, descripcion: p.descripcion, alcance: p.alcance, departamento: depto(p.departamento_id), cargo: cargo(p.cargo_id), empleadoId: p.empleado_id,
    periodicidad: p.periodicidad, vigenciaDesde: p.vigencia_desde, vigenciaHasta: p.vigencia_hasta, montoMaximo: num(p.monto_maximo), moneda: p.moneda,
    variables: variablesDe(p.id).sort((a, b) => String(a.clave).localeCompare(String(b.clave)))
      .map((v) => ({ id: v.clave, tipo: v.tipo, peso: num(v.peso), meta: numONull(v.meta), penalizacion: numONull(v.penalizacion) })),
    condiciones: condicionesDe(p.id).sort((a, b) => String(a.clave).localeCompare(String(b.clave)))
      .map((c) => ({ id: c.clave, tipo: c.tipo, valor: numONull(c.valor), descripcion: c.descripcion })),
    modalidad: p.modalidad, metaFija: numONull(p.meta_fija),
    escala: tramosDe(p.id).map((x) => ({ desde: num(x.desde), porcentaje: num(x.porcentaje) })).sort((a, b) => b.desde - a.desde),
    redondeo: p.redondeo, modoRedondeo: p.modo_redondeo, revisor: 'Recursos Humanos', aprobador: 'Recursos Humanos (otra persona)',
    estado: p.estado, version: p.version, actualizada: p.actualizada,
  }))
  const listaTasas = tasas.map((x): Tasa => ({ id: x.id, fecha: x.fecha, valor: num(x.valor), fuente: x.fuente, registradaPor: x.registrada_por, registradaEn: x.registrada_en }))
  const tasaPorId = new Map(listaTasas.map((x) => [x.id, x]))
  const tasaDe = (id: string | null, valor: unknown): Tasa | null => {
    if (!id) return null
    const x = tasaPorId.get(id)
    return x ? { ...x, valor: valor == null ? x.valor : num(valor) } : null
  }
  const ajustesDe = agrupar(ajustes, 'bono_id')
  const usosDe = agrupar(usos, 'bono_id')
  const aCopiaPlan = (c: Fila): CopiaPlan => ({
    ...(c as CopiaPlan), montoMaximo: num(c.montoMaximo), metaFija: numONull(c.metaFija),
    variables: ((c.variables ?? []) as Fila[]).map((v) => ({ id: v.id, tipo: v.tipo, peso: num(v.peso), meta: numONull(v.meta), penalizacion: numONull(v.penalizacion) })),
    condiciones: ((c.condiciones ?? []) as Fila[]).map((x) => ({ id: x.id, tipo: x.tipo, valor: numONull(x.valor), descripcion: x.descripcion ?? '' })),
    escala: ((c.escala ?? []) as Fila[]).map((x) => ({ desde: num(x.desde), porcentaje: num(x.porcentaje) })),
  })
  const etiquetaDe = (plan: Pick<PlanBono, 'periodicidad' | 'vigenciaDesde' | 'vigenciaHasta'>, desde: string, hasta: string) =>
    periodosDe(plan).find((x) => x.desde === desde)?.etiqueta ?? `${plan.periodicidad}: ${desde} al ${hasta}`
  const listaBonos = bonos.map((b): Bono => {
    const plan = aCopiaPlan(b.plan_copia ?? {})
    return {
      id: b.id, planId: b.plan_id, empleadoId: b.empleado_id, plan, calculo: b.calculo as Calculo, tasa: tasaDe(b.tasa_id, b.tasa_valor), estado: b.estado,
      periodo: { desde: b.periodo_desde, hasta: b.periodo_hasta, etiqueta: etiquetaDe(plan, b.periodo_desde, b.periodo_hasta) },
      calculadoPor: b.calculado_por, calculadoEn: b.calculado_en,
      ...opcional('revisadoPor', b.revisado_por), ...opcional('revisadoEn', b.revisado_en), ...opcional('aprobadoPor', b.aprobado_por), ...opcional('aprobadoEn', b.aprobado_en),
      ...(b.pago_fecha ? { pago: { fecha: b.pago_fecha, referencia: b.pago_referencia, actorId: b.pago_por } } : {}),
      ...(b.anulado_en ? { anulado: { fecha: b.anulado_en, actorId: b.anulado_por, motivo: b.anulado_motivo ?? '' } } : {}),
      ...opcional('reemplazaA', b.reemplaza_a),
      ajustes: ajustesDe(b.id).map((a): AjustePago => ({ fecha: a.fecha, actorId: a.actor_id, tipo: a.tipo, monto: numONull(a.monto), referencia: a.referencia, motivo: a.motivo })),
      usos: usosDe(b.id).map((u) => u.clave as string),
      historial: historialDe('bono', b.id),
    }
  })
  // El supervisor solo recibe el estado de los bonos de su equipo (bonos_equipo): nunca montos ni planes con montos.
  for (const b of bonosEquipo) {
    if (listaBonos.some((x) => x.id === b.bono_id)) continue
    const plan: CopiaPlan = {
      id: '', nombre: b.plan_nombre ?? 'Plan de bonos', descripcion: '', alcance: 'General', departamento: null, cargo: null, empleadoId: null, periodicidad: 'Trimestral',
      vigenciaDesde: b.periodo_desde, vigenciaHasta: b.periodo_hasta, montoMaximo: 0, moneda: 'USD', variables: [], condiciones: [], modalidad: 'Proporcional', metaFija: null,
      escala: [], redondeo: 'Unidad', modoRedondeo: 'Hacia abajo', revisor: 'Recursos Humanos', aprobador: 'Recursos Humanos (otra persona)', version: 1,
    }
    listaBonos.push({
      id: b.bono_id, planId: '', empleadoId: b.empleado_id, plan, tasa: null, estado: b.estado, calculadoPor: '', calculadoEn: '', ajustes: [], usos: [], historial: [], montosOcultos: true,
      periodo: { desde: b.periodo_desde, hasta: b.periodo_hasta, etiqueta: `${b.periodo_desde} al ${b.periodo_hasta}` },
      calculo: {
        modo: 'Definitivo', provisional: false, estado: b.estado === 'No elegible' ? 'No elegible' : 'Elegible', faltantes: [], variables: [], condiciones: [],
        cumplimiento: null, porcentaje: null, monto: null, montoUsd: null, montoBs: null, metaMonetaria: null, formula: [],
      },
    })
  }
  const listaVerificaciones = verificaciones.map((v): Verificacion => ({
    id: v.id, planId: v.plan_id, condicionId: v.condicion_clave, empleadoId: v.empleado_id, periodo: v.periodo_desde, cumple: v.cumple, nota: v.nota, actorId: v.actor_id, fecha: v.fecha,
  }))
  const listaDistinciones = distinciones.map((x): Distincion => ({
    id: x.id, empleadoId: x.empleado_id, categoria: x.categoria, titulo: x.titulo, motivo: x.motivo, fecha: x.fecha, periodo: x.periodo,
    ...opcional('evidencia', archivoDe('documentos-reconocimientos', x.ruta_evidencia, x.nombre_evidencia)),
    propuestoPor: x.propuesto_por, propuestoEn: x.propuesto_en, estado: x.estado, ...opcional('revisadoPor', x.revisado_por), ...opcional('revisadoEn', x.revisado_en),
    ...opcional('justificacion', x.justificacion), historial: historialDe('distincion', x.id),
  })).reverse()

  /* ---------- Compensación y vacaciones ---------- */
  const titulares = new Set([...condicionesComp, ...salarios, ...ajustesSaldo].map((x) => x.empleado_id as string))
  const condDe = agrupar(condicionesComp, 'empleado_id')
  const salDe = agrupar(salarios, 'empleado_id')
  const ajSaldoDe = agrupar(ajustesSaldo, 'empleado_id')
  const listaCompensaciones = [...titulares].map((id): Compensacion => ({
    empleadoId: id,
    condiciones: condDe(id).map((c) => ({
      vigenteDesde: c.vigente_desde, modalidad: c.modalidad, moneda: c.moneda, diasAdicionalesVacaciones: c.dias_adicionales_vacaciones, diasAdicionalesBono: c.dias_adicionales_bono,
      convenio: c.convenio, alimentacionMensual: numONull(c.alimentacion_mensual), comidaAlojamientoMensual: numONull(c.comida_alojamiento_mensual),
      registradoPor: c.registrado_por ?? '', registradoEn: c.registrado_en,
    })),
    salarios: salDe(id).map((s) => ({ mes: s.mes, monto: num(s.monto), registradoPor: s.registrado_por ?? '', registradoEn: s.registrado_en, nota: s.nota })),
    ajustesSaldo: ajSaldoDe(id).map((a) => ({ fecha: a.fecha, actorId: a.actor_id, anterior: a.anterior, nuevo: a.nuevo, motivo: a.motivo })),
  }))
  const listaPostergaciones = postergaciones.map((x): Postergacion => ({
    id: x.id, empleadoId: x.empleado_id, periodo: x.periodo, motivo: x.motivo, justificacion: x.justificacion, solicitadaPorTrabajador: x.solicitada_por_trabajador,
    fecha: x.fecha, registradaPor: x.registrada_por,
  }))
  const listaEstimaciones = estimaciones
    .filter((x) => gestor || x.estado === 'Revisada')
    .map((x): EstimacionVacacional => ({
      id: x.id, entrada: { empleadoId: x.empleado_id, periodo: x.periodo, inicio: x.inicio, dias: x.dias, incluyeBono: x.incluye_bono },
      calculo: x.calculo as CalculoVacacional, parametros: parametrosDeFila(x.parametros ?? {}, config.vacaciones),
      calendario: { diasLaborables: (x.calendario?.diasLaborables ?? []).map(Number), feriados: x.calendario?.feriados ?? [] },
      condiciones: x.condiciones ?? null, tasa: tasaDe(x.tasa_id, x.tasa_valor), creadaPor: x.creada_por, creadaEn: x.creada_en, estado: x.estado,
      ...(x.anulada_en ? { anulada: { fecha: x.anulada_en, actorId: x.anulada_por, motivo: x.anulada_motivo ?? '' } } : {}),
    })).reverse()

  /* ---------- Calendario y cobertura ---------- */
  const listaAusencias = ausencias.map((a, i): Ausencia => ({
    id: a.solicitud_id ? `a-${a.solicitud_id}` : `a-anonima-${i}`, solicitudId: a.solicitud_id, empleadoId: a.empleado_id,
    departamento: (deptoDe(a.departamento_id) ?? 'Operaciones') as Departamento, categoria: a.categoria, estado: a.estado, desde: a.desde, hasta: a.hasta,
  }))
  const yo = empleados.find((e) => e.id === op.usuarioId)
  const alcance = new Set<string>(gestor
    ? directorio.map((d) => d.departamento)
    : [yo?.departamento, ...directorio.filter((d) => d.supervisor_id === op.usuarioId).map((d) => d.departamento)].filter(Boolean) as string[])
  const plantilla: Datos['plantilla'] = {}
  for (const d of directorio) if (alcance.has(d.departamento)) plantilla[d.departamento as Departamento] = (plantilla[d.departamento as Departamento] ?? 0) + 1

  return {
    empleados, solicitudes: listaSolicitudes, soportes: listaSoportes, incidencias: listaIncidencias,
    inducciones: listaRutas, plantillas: listaPlantillas, reconocimientos: listaReconocimientos,
    matrices: listaMatrices, objetivos: listaObjetivos, ciclos: listaCiclos, evaluaciones: listaEvaluaciones,
    planes: listaPlanes, bonos: listaBonos, tasas: listaTasas, verificaciones: listaVerificaciones, distinciones: listaDistinciones,
    compensaciones: listaCompensaciones, postergaciones: listaPostergaciones, estimaciones: listaEstimaciones,
    ausencias: listaAusencias, plantilla, configuracion: config,
    accesos: accesos.map(aAcceso),
    cargos: [...new Set(cargos.map((c) => c.nombre as string))],
  }
}

/** Departamentos conocidos por la aplicación (para validar nombres antes de enviarlos). */
export const esDepartamento = (d: string): d is Departamento => (DEPARTAMENTOS as string[]).includes(d)
