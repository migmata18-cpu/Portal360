// Inducción de 30 días: etapas, plazos, doble validación y reconocimientos.
import type {
  Empleado, EstadoTarea, EtapaPlantilla, EtapaRuta, PlantillaInduccion, Reconocimiento,
  RutaInduccion, TareaRuta, TipoReconocimiento,
} from '@/tipos'
import { aFecha, aISO, sumarDias } from '@/utilidades/fechas'

export const DURACION = 30
/** Valor inicial de la calidad de Onboarding Estrella; RR. HH. lo cambia en Configuración. */
export const MAX_CORRECCIONES = 1
export const textoCorrecciones = (n: number) => (n === 0 ? 'ninguna corrección' : n === 1 ? '1 corrección' : `${n} correcciones`)

/* ---------- Plantillas ---------- */

type Base = Omit<EtapaPlantilla, 'tareas'> & { tareas: [string, string, string, boolean][] }

// [título, descripción, evidencia requerida ('' = ninguna), documento personal restringido]
const ETAPAS_BASE: Base[] = [
  {
    id: 'bienvenida', dia: 1, nombre: 'Bienvenida',
    objetivo: 'Conocer la empresa, su misión, sus valores y la forma de trabajo.',
    explicacion: 'El primer día presenta la organización, la estructura de los departamentos, los canales de comunicación y el uso de Portal360. Es la base para el resto del recorrido: aquí recibes tus accesos y conoces a las personas que te acompañarán durante el mes.',
    instrucciones: 'Asiste a la sesión de bienvenida, lee el manual de convivencia y revisa que tus datos en Portal360 sean correctos. Marca cada tarea como realizada y adjunta la evidencia cuando se solicite.',
    criterios: ['Asistió a la sesión de bienvenida completa.', 'Entregó la constancia de lectura del manual de convivencia.', 'Revisó su ficha en Portal360 y reportó cualquier error.'],
    revisor: 'Recursos Humanos',
    tareas: [
      ['Asistir a la sesión de bienvenida', 'Presentación de la empresa, su historia y su organización.', '', false],
      ['Leer el manual de convivencia', 'Conoce las normas, los horarios y los valores de la empresa.', 'Constancia de lectura firmada', false],
      ['Revisar tus datos en Portal360', 'Confirma que tu cargo, departamento y supervisor sean correctos.', '', false],
    ],
  },
  {
    id: 'documentacion', dia: 3, nombre: 'Documentación',
    objetivo: 'Completar el expediente laboral con los documentos requeridos.',
    explicacion: 'Recursos Humanos necesita tus documentos para formalizar la relación laboral, registrar tu nómina y cumplir las obligaciones de la empresa. Estos documentos son personales: solo los revisa Recursos Humanos y tu supervisor no tiene acceso a ellos.',
    instrucciones: 'Adjunta cada documento en formato PDF, JPG o PNG de hasta 5 MB. Verifica que sean legibles y estén vigentes. Si Recursos Humanos solicita una corrección, vuelve a entregarlo desde esta misma etapa.',
    criterios: ['Todos los documentos son legibles y están vigentes.', 'Los datos coinciden con la ficha del empleado.', 'El contrato y las políticas están firmados.'],
    revisor: 'Recursos Humanos',
    tareas: [
      ['Entregar los documentos de identidad', 'Cédula de identidad y Registro de Información Fiscal.', 'Copia de la cédula y del RIF', true],
      ['Consignar los datos bancarios', 'Cuenta donde se depositará la nómina.', 'Certificación bancaria', true],
      ['Firmar el contrato y las políticas', 'Contrato de trabajo, política de privacidad y uso de equipos.', 'Contrato firmado', true],
    ],
  },
  {
    id: 'seguridad', dia: 7, nombre: 'Seguridad laboral',
    objetivo: 'Conocer los riesgos del puesto y las normas de seguridad y salud en el trabajo.',
    explicacion: 'Antes de asumir todas las funciones del cargo debes conocer las rutas de evacuación, los riesgos de tu área y el uso del equipo de protección. Tu supervisor confirma el recorrido por las instalaciones y Recursos Humanos valida el curso.',
    instrucciones: 'Completa el curso introductorio de seguridad, realiza el recorrido de evacuación con tu supervisor y firma el acta de entrega del equipo de protección o de trabajo.',
    criterios: ['Aprobó el curso de seguridad y salud laboral.', 'Su supervisor confirmó el recorrido de evacuación.', 'Firmó el acta de entrega del equipo.'],
    revisor: 'Supervisor y RR. HH.',
    tareas: [
      ['Completar el curso de seguridad laboral', 'Formación introductoria sobre riesgos y prevención.', 'Certificado del curso', false],
      ['Recorrer las rutas de evacuación', 'Recorrido guiado por tu supervisor.', '', false],
      ['Recibir el equipo de trabajo', 'Equipo de protección o herramientas asignadas.', 'Acta de entrega firmada', false],
    ],
  },
  {
    id: 'capacitacion', dia: 15, nombre: 'Capacitación para el cargo',
    objetivo: 'Adquirir los conocimientos y herramientas necesarios para el puesto.',
    explicacion: 'En esta etapa aprendes los procesos, sistemas y responsabilidades propios de tu cargo. Al terminar, acuerdas con tu supervisor los objetivos del primer trimestre, que servirán de base para tu evaluación de desempeño.',
    instrucciones: 'Completa la formación asignada a tu cargo y reúnete con tu supervisor para definir objetivos medibles. Adjunta las constancias solicitadas.',
    criterios: ['Completó la formación técnica del cargo.', 'Tiene objetivos del trimestre acordados por escrito.', 'El supervisor confirma que conoce los procesos básicos.'],
    revisor: 'Supervisor y RR. HH.',
    tareas: [
      ['Completar la formación del cargo', 'Procesos, sistemas y responsabilidades del puesto.', 'Constancia de la formación', false],
      ['Acordar los objetivos del trimestre', 'Metas medibles definidas con tu supervisor.', 'Acta de objetivos firmada', false],
    ],
  },
  {
    id: 'integracion', dia: 21, nombre: 'Integración con el equipo',
    objetivo: 'Integrarse al equipo y participar activamente en su dinámica.',
    explicacion: 'La integración busca que conozcas a tus compañeros, sus funciones y la manera en que colaboran. El supervisor observa tu participación y aporta sus observaciones antes de que Recursos Humanos valide la etapa.',
    instrucciones: 'Participa en las reuniones del equipo, mantén una reunión de seguimiento con tu supervisor y comparte un aprendizaje o una propuesta de mejora.',
    criterios: ['Participó en las reuniones del equipo.', 'Realizó la reunión de seguimiento con su supervisor.', 'Presentó un aprendizaje o una propuesta de mejora.'],
    revisor: 'Supervisor y RR. HH.',
    tareas: [
      ['Participar en las reuniones del equipo', 'Al menos dos reuniones de planificación o seguimiento.', '', false],
      ['Reunión de seguimiento con tu supervisor', 'Conversación sobre avances, dudas y apoyo necesario.', '', false],
      ['Presentar un aprendizaje o una mejora', 'Resumen breve de lo aprendido o de una propuesta.', 'Resumen en PDF', false],
    ],
  },
  {
    id: 'evaluacion', dia: 30, nombre: 'Evaluación final',
    objetivo: 'Cerrar la inducción y evaluar la experiencia y el aprendizaje.',
    explicacion: 'La evaluación final revisa si alcanzaste los objetivos del recorrido y recoge tu opinión para mejorar el proceso. Con esta etapa validada se completa la inducción y se registran los reconocimientos que correspondan.',
    instrucciones: 'Completa la autoevaluación, responde la encuesta de experiencia y asiste a la reunión de cierre con Recursos Humanos.',
    criterios: ['Entregó la autoevaluación completa.', 'Respondió la encuesta de experiencia.', 'Asistió a la reunión de cierre.'],
    revisor: 'Recursos Humanos',
    tareas: [
      ['Completar la autoevaluación', 'Reflexión sobre tus logros y oportunidades de mejora.', 'Formulario de autoevaluación', false],
      ['Responder la encuesta de experiencia', 'Encuesta anónima sobre el proceso de inducción.', '', false],
      ['Reunión de cierre con RR. HH.', 'Conversación final sobre el recorrido.', '', false],
    ],
  },
]

const aEtapa = (b: Base): EtapaPlantilla => ({
  ...b,
  criterios: [...b.criterios],
  tareas: b.tareas.map(([titulo, descripcion, evidencia, restringida], i) => ({ id: `${b.id}-${i + 1}`, titulo, descripcion, evidencia, restringida })),
})

export const etapasBase = (): EtapaPlantilla[] => ETAPAS_BASE.map(aEtapa)

/** Plantillas iniciales. RR. HH. puede modificarlas o crear otras. */
export function plantillasIniciales(fecha: string): PlantillaInduccion[] {
  const conCapacitacion = (tareas: [string, string, string][]) => etapasBase().map((e) => e.id !== 'capacitacion' ? e : {
    ...e, tareas: tareas.map(([titulo, descripcion, evidencia], i) => ({ id: `capacitacion-${i + 1}`, titulo, descripcion, evidencia, restringida: false })),
  })
  return [
    { id: 'p-general', nombre: 'Inducción general', descripcion: 'Recorrido estándar de 30 días para cualquier cargo.', departamento: null, cargo: null, etapas: etapasBase(), actualizada: fecha },
    {
      id: 'p-tecnologia', nombre: 'Inducción de Tecnología', descripcion: 'Incluye la configuración del entorno y las herramientas del área.', departamento: 'Tecnología', cargo: null, actualizada: fecha,
      etapas: conCapacitacion([
        ['Configurar el entorno de trabajo', 'Accesos, repositorios y herramientas de soporte.', 'Captura de la configuración'],
        ['Completar la formación en las herramientas del área', 'Mesa de ayuda, inventario y procedimientos.', 'Constancia de la formación'],
        ['Acordar los objetivos del trimestre', 'Metas medibles definidas con tu supervisor.', 'Acta de objetivos firmada'],
      ]),
    },
    {
      id: 'p-ventas', nombre: 'Inducción comercial', descripcion: 'Incluye el portafolio de productos y el acompañamiento en visitas.', departamento: 'Ventas', cargo: null, actualizada: fecha,
      etapas: conCapacitacion([
        ['Estudiar el portafolio de productos', 'Productos, precios de referencia y condiciones comerciales.', 'Constancia de la evaluación'],
        ['Acompañar visitas a clientes', 'Al menos tres visitas junto a un asesor con experiencia.', ''],
        ['Acordar los objetivos del trimestre', 'Metas comerciales definidas con tu supervisor.', 'Acta de objetivos firmada'],
      ]),
    },
  ]
}

/** La plantilla más específica para la persona: cargo y departamento, luego departamento, luego general. */
export function plantillaSugerida(e: Pick<Empleado, 'departamento' | 'cargo'>, plantillas: PlantillaInduccion[]): PlantillaInduccion | undefined {
  const puntos = (p: PlantillaInduccion) => {
    if (p.departamento && p.departamento !== e.departamento) return -1
    if (p.cargo && p.cargo.toLowerCase() !== e.cargo.toLowerCase()) return -1
    return (p.departamento ? 2 : 0) + (p.cargo ? 1 : 0)
  }
  return plantillas.filter((p) => puntos(p) >= 0).sort((a, b) => puntos(b) - puntos(a))[0]
}

export function validarPlantilla(p: PlantillaInduccion): string[] {
  const errores: string[] = []
  if (p.nombre.trim().length < 4) errores.push('Escribe un nombre de al menos 4 caracteres.')
  if (p.etapas.length < 1 || p.etapas.length > 10) errores.push('La plantilla debe tener entre 1 y 10 etapas.')
  p.etapas.forEach((e, i) => {
    const n = `Etapa ${i + 1}`
    if (!Number.isInteger(e.dia) || e.dia < 1 || e.dia > DURACION) errores.push(`${n}: el día debe estar entre 1 y ${DURACION}.`)
    else if (i > 0 && e.dia <= p.etapas[i - 1].dia) errores.push(`${n}: el día debe ser posterior al de la etapa anterior.`)
    if (e.nombre.trim().length < 3) errores.push(`${n}: escribe el nombre.`)
    if (e.objetivo.trim().length < 10) errores.push(`${n}: describe el objetivo (al menos 10 caracteres).`)
    if (e.explicacion.trim().length < 20) errores.push(`${n}: amplía la explicación (al menos 20 caracteres).`)
    if (e.instrucciones.trim().length < 10) errores.push(`${n}: escribe las instrucciones.`)
    if (!e.criterios.some((c) => c.trim())) errores.push(`${n}: agrega al menos un criterio de cumplimiento.`)
    if (e.tareas.length < 1) errores.push(`${n}: agrega al menos una tarea.`)
    if (e.tareas.some((t) => t.titulo.trim().length < 4)) errores.push(`${n}: cada tarea necesita un título de al menos 4 caracteres.`)
  })
  return errores
}

/* ---------- Rutas ---------- */

export const cohorteDe = (fecha: string) => fecha.slice(0, 7)

export function nombreCohorte(cohorte: string): string {
  const texto = aFecha(`${cohorte}-01`).toLocaleDateString('es-VE', { month: 'long', year: 'numeric' }).replace(' de ', ' ')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export function crearRuta(id: string, plantilla: PlantillaInduccion, empleadoId: string, inicio: string): RutaInduccion {
  return {
    id, empleadoId, inicio, cohorte: cohorteDe(inicio), plantillaId: plantilla.id, plantillaNombre: plantilla.nombre,
    etapas: plantilla.etapas.map((e) => ({
      ...structuredClone(e),
      criterios: e.criterios.filter((c) => c.trim()),
      tareas: e.tareas.map((t) => ({ ...t, estado: 'Pendiente', correcciones: 0, observaciones: [] })),
    })),
    extensiones: [], historial: [],
  }
}

export const tareasDe = (r: RutaInduccion) => r.etapas.flatMap((e) => e.tareas)
export const diasExtension = (r: RutaInduccion) => r.extensiones.reduce((s, x) => s + x.dias, 0)

/** Las extensiones justificadas desplazan todos los plazos. */
export const limiteEtapa = (r: RutaInduccion, e: Pick<EtapaRuta, 'dia'>) => sumarDias(r.inicio, e.dia - 1 + diasExtension(r))
export const finRuta = (r: RutaInduccion) => sumarDias(r.inicio, DURACION - 1 + diasExtension(r))

/** Fecha local (AAAA-MM-DD) de un momento ISO. */
export const fechaLocal = (momento: string) => aISO(new Date(momento))

/** Se juzga por la entrega del trabajador: las demoras de revisión de RR. HH. o del supervisor no lo penalizan. */
export const entregaATiempo = (r: RutaInduccion, e: EtapaRuta, t: TareaRuta) =>
  !!t.entregadaEn && fechaLocal(t.entregadaEn) <= limiteEtapa(r, e)

export const tareaVencida = (r: RutaInduccion, e: EtapaRuta, t: TareaRuta, hoy: string) =>
  (t.estado === 'Pendiente' || t.estado === 'Corrección') && hoy > limiteEtapa(r, e)

export type EstadoEtapa = 'Completada' | 'Vencida' | 'Corrección' | 'Por validar' | 'En curso' | 'Pendiente'

export function estadoEtapa(r: RutaInduccion, e: EtapaRuta, hoy: string): EstadoEtapa {
  const estados = e.tareas.map((t) => t.estado)
  if (estados.every((s) => s === 'Validada')) return 'Completada'
  if (e.tareas.some((t) => tareaVencida(r, e, t, hoy))) return 'Vencida'
  if (estados.includes('Corrección')) return 'Corrección'
  if (estados.every((s) => s === 'Realizada' || s === 'Validada')) return 'Por validar'
  if (estados.some((s) => s !== 'Pendiente')) return 'En curso'
  return 'Pendiente'
}

export const rutaCompleta = (r: RutaInduccion) => tareasDe(r).every((t) => t.estado === 'Validada')

/** Estaciones que el personaje ya alcanzó: etapas completas consecutivas desde el inicio. */
export function estacionesAlcanzadas(r: RutaInduccion): number {
  const i = r.etapas.findIndex((e) => !e.tareas.every((t) => t.estado === 'Validada'))
  return i === -1 ? r.etapas.length : i
}

export type EstadoRuta = 'Completada' | 'Vencida' | 'En curso' | 'Por iniciar'

export interface Resumen {
  progreso: number
  validadas: number
  total: number
  etapasCompletas: number
  dia: number
  diasRestantes: number
  fin: string
  pendientes: number
  porValidar: number
  correcciones: number
  vencidas: number
  estado: EstadoRuta
  etapaActual: EtapaRuta | undefined
}

/** Diferencia en días naturales entre dos fechas AAAA-MM-DD. */
export const diasEntre = (desde: string, hasta: string) => Math.round((aFecha(hasta).getTime() - aFecha(desde).getTime()) / 86_400_000)

export function resumenRuta(r: RutaInduccion, hoy: string): Resumen {
  const tareas = tareasDe(r)
  const validadas = tareas.filter((t) => t.estado === 'Validada').length
  const fin = finRuta(r)
  const completa = validadas === tareas.length
  const vencidas = r.etapas.reduce((n, e) => n + e.tareas.filter((t) => tareaVencida(r, e, t, hoy)).length, 0)
  return {
    // Solo cuentan las tareas con doble validación: marcadas por el trabajador y validadas por RR. HH.
    progreso: tareas.length ? Math.round((validadas / tareas.length) * 100) : 0,
    validadas,
    total: tareas.length,
    etapasCompletas: r.etapas.filter((e) => e.tareas.every((t) => t.estado === 'Validada')).length,
    dia: Math.min(Math.max(diasEntre(r.inicio, hoy) + 1, 0), DURACION + diasExtension(r)),
    diasRestantes: Math.max(diasEntre(hoy, fin), 0),
    fin,
    pendientes: tareas.filter((t) => t.estado === 'Pendiente' || t.estado === 'Corrección').length,
    porValidar: tareas.filter((t) => t.estado === 'Realizada').length,
    correcciones: tareas.filter((t) => t.estado === 'Corrección').length,
    vencidas,
    estado: completa ? 'Completada' : hoy < r.inicio ? 'Por iniciar' : hoy > fin ? 'Vencida' : 'En curso',
    etapaActual: r.etapas.find((e) => !e.tareas.every((t) => t.estado === 'Validada')),
  }
}

/* ---------- Doble validación ---------- */

export type AccionTarea = 'entregar' | 'validar' | 'rechazar'

export function transicionTarea(estado: EstadoTarea, accion: AccionTarea): EstadoTarea | null {
  if (accion === 'entregar') return estado === 'Pendiente' || estado === 'Corrección' ? 'Realizada' : null
  if (estado !== 'Realizada') return null
  return accion === 'validar' ? 'Validada' : 'Corrección'
}

/**
 * La conformidad del supervisor es obligatoria cuando la etapa la exige y hay un supervisor activo distinto
 * de quien valida (si quien valida es el propio supervisor, su validación ya la incluye).
 */
export function faltaConformidad(e: EtapaRuta, t: TareaRuta, supervisor: Empleado | undefined, validadorId: string): boolean {
  if (e.revisor !== 'Supervisor y RR. HH.' || !supervisor?.activo || supervisor.id === validadorId) return false
  return !t.observaciones.some((o) => o.conformidad && o.actorId === supervisor.id)
}

/* ---------- Reconocimientos ---------- */

/** Completó a tiempo: cada tarea se entregó, en su versión aceptada, dentro del plazo de su etapa. */
export const completoATiempo = (r: RutaInduccion) =>
  rutaCompleta(r) && r.etapas.every((e) => e.tareas.every((t) => entregaATiempo(r, e, t)))

export const correccionesTotales = (r: RutaInduccion) => tareasDe(r).reduce((n, t) => n + t.correcciones, 0)
export const cumpleCalidad = (r: RutaInduccion, maxCorrecciones = MAX_CORRECCIONES) => correccionesTotales(r) <= maxCorrecciones

/** Momento en que el trabajador terminó su parte: su última entrega. */
const ultimaEntrega = (r: RutaInduccion) => tareasDe(r).reduce((m, t) => (t.entregadaEn && t.entregadaEn > m ? t.entregadaEn : m), '')

const todoEntregado = (r: RutaInduccion) => tareasDe(r).every((t) => t.estado === 'Realizada' || t.estado === 'Validada')

export type NuevoReconocimiento = Omit<Reconocimiento, 'id' | 'fecha' | 'bono'>

/**
 * Reconocimientos que corresponden y aún no están registrados (ni siquiera anulados): cada uno se otorga una sola vez.
 * Campeón: el primero de la cohorte en terminar a tiempo, según su última entrega y no según cuándo validó RR. HH.
 * Si otra persona entregó todo antes y espera validación, el título queda en suspenso hasta que se resuelva.
 */
export function reconocimientosNuevos(rutas: RutaInduccion[], existentes: Reconocimiento[], maxCorrecciones = MAX_CORRECCIONES): NuevoReconocimiento[] {
  const nuevos: NuevoReconocimiento[] = []
  const tiene = (rutaId: string, tipo: TipoReconocimiento) =>
    existentes.some((x) => x.rutaId === rutaId && x.tipo === tipo) || nuevos.some((x) => x.rutaId === rutaId && x.tipo === tipo)
  const dar = (r: RutaInduccion, tipo: TipoReconocimiento, detalle: string) => {
    if (!tiene(r.id, tipo)) nuevos.push({ empleadoId: r.empleadoId, tipo, rutaId: r.id, cohorte: r.cohorte, detalle })
  }

  for (const r of rutas.filter(rutaCompleta)) {
    dar(r, 'Inducción completada', `Completó la ${r.plantillaNombre.toLowerCase()}.`)
    if (completoATiempo(r) && cumpleCalidad(r, maxCorrecciones))
      dar(r, 'Onboarding Estrella', `Completó todas las etapas a tiempo con ${textoCorrecciones(correccionesTotales(r))} (máximo permitido: ${maxCorrecciones}).`)
  }

  for (const cohorte of new Set(rutas.map((r) => r.cohorte))) {
    if (existentes.some((x) => x.tipo === 'Campeón de inducción' && x.cohorte === cohorte)) continue
    const grupo = rutas.filter((r) => r.cohorte === cohorte)
    const [primero] = grupo.filter(completoATiempo).sort((a, b) => ultimaEntrega(a).localeCompare(ultimaEntrega(b)))
    if (!primero) continue
    const enEspera = grupo.some((r) => !rutaCompleta(r) && todoEntregado(r)
      && r.etapas.every((e) => e.tareas.every((t) => entregaATiempo(r, e, t))) && ultimaEntrega(r) < ultimaEntrega(primero))
    if (!enEspera) dar(primero, 'Campeón de inducción', `Primera persona de la cohorte ${nombreCohorte(cohorte)} en completar el recorrido a tiempo.`)
  }
  return nuevos
}

/** Días naturales de una ausencia que caen dentro del recorrido. */
export function diasSolapados(r: RutaInduccion, desde: string, hasta: string): number {
  const ini = desde > r.inicio ? desde : r.inicio
  const fin = finRuta(r)
  const ter = hasta < fin ? hasta : fin
  return ini > ter ? 0 : diasEntre(ini, ter) + 1
}

export const DEPARTAMENTO_TODOS = 'Todos los departamentos'
export const etiquetaAlcance = (p: Pick<PlantillaInduccion, 'departamento' | 'cargo'>) =>
  [p.departamento ?? DEPARTAMENTO_TODOS, p.cargo ?? 'todos los cargos'].join(', ')

/* ---------- Posiciones en la pista (0 a 100) ---------- */

/** Las estaciones (inicio y etapas) se reparten a la misma distancia para que la pista sea legible. */
export const estaciones = (r: RutaInduccion) => r.etapas.map((_, i) => ((i + 1) / r.etapas.length) * 100)

/**
 * Posición del personaje. Sin detalle, avanza solo al completar una etapa;
 * con detalle (carrera de RR. HH.) también refleja las tareas validadas de la etapa en curso.
 */
export function posicionPersonaje(r: RutaInduccion, detalle = false): number {
  const n = r.etapas.length
  if (!n) return 0
  const alcanzadas = estacionesAlcanzadas(r)
  const siguiente = r.etapas[alcanzadas]
  const fraccion = detalle && siguiente ? siguiente.tareas.filter((t) => t.estado === 'Validada').length / siguiente.tareas.length : 0
  return ((alcanzadas + fraccion) / n) * 100
}

/** Posición de «hoy» entre las estaciones, según el día del recorrido y los plazos de cada etapa. */
export function posicionHoy(r: RutaInduccion, dia: number): number {
  const ext = diasExtension(r)
  const limites = [0, ...r.etapas.map((e) => e.dia + ext)]
  const n = r.etapas.length
  if (!n || dia <= 0) return 0
  for (let k = 1; k < limites.length; k++) {
    if (dia <= limites[k]) return ((k - 1 + (dia - limites[k - 1]) / Math.max(limites[k] - limites[k - 1], 1)) / n) * 100
  }
  return 100
}

/* ---------- Indicadores ---------- */

export function indicadoresInduccion(rutas: RutaInduccion[], hoy: string) {
  const resumenes = rutas.map((r) => resumenRuta(r, hoy))
  const entregas = rutas.flatMap((r) => r.etapas.flatMap((e) => e.tareas.filter((t) => t.entregadaEn).map((t) => entregaATiempo(r, e, t))))
  return {
    enCurso: resumenes.filter((r) => r.estado !== 'Completada').length,
    completadas: resumenes.filter((r) => r.estado === 'Completada').length,
    porValidar: resumenes.reduce((n, r) => n + r.porValidar, 0),
    vencidas: resumenes.reduce((n, r) => n + r.vencidas, 0),
    /** Porcentaje de entregas hechas dentro del plazo de su etapa. */
    cumplimiento: entregas.length ? Math.round((entregas.filter(Boolean).length / entregas.length) * 100) : 100,
  }
}
