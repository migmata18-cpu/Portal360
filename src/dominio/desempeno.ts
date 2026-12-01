// Desempeño: matrices, cálculo ponderado, objetivos, ciclos y elegibilidad preliminar para bonos.
import type {
  Borrador, Calificacion, CategoriaDesempeno, Ciclo, Configuracion, CopiaMatriz, Datos, Empleado, EstadoEvaluacion,
  EstadoObjetivo, Evaluacion, Indicador, Matriz, Objetivo, Periodicidad, Resultado, ResultadoIndicador, Sentido,
} from '@/tipos'
import { aFecha, sumarDias } from '@/utilidades/fechas'

/* ---------- Escala ---------- */

export const ESCALA: { nivel: number; nombre: string; descripcion: string }[] = [
  { nivel: 1, nombre: 'Muy por debajo de lo esperado', descripcion: 'No alcanza el criterio y requiere un plan de mejora inmediato.' },
  { nivel: 2, nombre: 'Por debajo de lo esperado', descripcion: 'Cumple parcialmente el criterio; necesita apoyo y seguimiento.' },
  { nivel: 3, nombre: 'Cumple lo esperado', descripcion: 'Alcanza el criterio de forma consistente.' },
  { nivel: 4, nombre: 'Supera lo esperado', descripcion: 'Supera el criterio con frecuencia y aporta mejoras.' },
  { nivel: 5, nombre: 'Excepcional', descripcion: 'Resultados sobresalientes y sostenidos; es referente para el equipo.' },
]
/** Cada nivel vale 20 puntos: 1 = 20, 3 = 60, 5 = 100. */
export const PUNTOS_POR_NIVEL = 20

const num = (n: number) => n.toLocaleString('es-VE', { maximumFractionDigits: 2 })
const redondear = (n: number) => Math.round(n * 10) / 10

/* ---------- Matrices ---------- */

/** Las evaluaciones no pueden medir ausencias protegidas ni datos sensibles. */
const SENSIBLE = /m[ée]dic|maternidad|paternidad|embaraz|lactancia|duelo|reposo|diagn[óo]stic|enfermedad|discapacidad|ausencias? protegid|licencia|sindical|religi|pol[íi]tic/i

export const sumaPesos = (indicadores: Pick<Indicador, 'peso'>[]) => redondear(indicadores.reduce((s, i) => s + i.peso, 0))

/** Errores de una matriz. Los borradores solo exigen nombre; para activarla debe estar completa. */
export function validarMatriz(m: Matriz, completa = m.estado === 'Activa'): string[] {
  const errores: string[] = []
  if (m.nombre.trim().length < 4) errores.push('Escribe un nombre de al menos 4 caracteres.')
  if (m.alcance === 'Departamento' && !m.departamento) errores.push('Selecciona el departamento de la matriz.')
  if (m.alcance === 'Cargo' && !m.cargo?.trim()) errores.push('Indica el cargo de la matriz.')
  if (m.alcance === 'Empleado' && !m.empleadoId) errores.push('Selecciona el empleado de la matriz.')
  if (!completa) return errores
  if (m.indicadores.length < 1 || m.indicadores.length > 12) errores.push('La matriz debe tener entre 1 y 12 indicadores.')
  const total = sumaPesos(m.indicadores)
  if (total !== 100) errores.push(`Las ponderaciones deben sumar exactamente 100 % (ahora suman ${num(total)} %).`)
  const nombres = new Set<string>()
  m.indicadores.forEach((i, k) => {
    const n = `Indicador ${k + 1}`
    if (i.nombre.trim().length < 3) errores.push(`${n}: escribe el nombre.`)
    // Un mismo indicador repetido penalizaría dos veces lo mismo.
    else if (nombres.has(i.nombre.trim().toLowerCase())) errores.push(`${n}: «${i.nombre.trim()}» está repetido; un mismo resultado no puede contarse dos veces.`)
    nombres.add(i.nombre.trim().toLowerCase())
    if (!(i.peso > 0 && i.peso <= 100)) errores.push(`${n}: la ponderación debe ser mayor que 0 y como máximo 100.`)
    if (i.criterio.trim().length < 10) errores.push(`${n}: describe el criterio de cumplimiento.`)
    if (i.objetivo.trim().length < 5) errores.push(`${n}: describe el objetivo.`)
    if (i.tipo === 'Cuantitativo') {
      if (i.meta === null || !Number.isFinite(i.meta) || i.meta <= 0) errores.push(`${n}: el valor objetivo debe ser mayor que 0.`)
      if (i.unidad.trim().length < 1) errores.push(`${n}: indica la unidad de medida.`)
    }
    if (SENSIBLE.test(`${i.nombre} ${i.descripcion} ${i.objetivo} ${i.criterio}`))
      errores.push(`${n}: no se pueden evaluar permisos médicos, maternidad, duelo, ausencias protegidas ni información sensible.`)
  })
  return errores
}

/** La matriz activa más específica: empleado, luego cargo, luego departamento, luego general. */
export function matrizSugerida(e: Pick<Empleado, 'id' | 'departamento' | 'cargo'>, matrices: Matriz[]): Matriz | undefined {
  const puntos = (m: Matriz) => {
    if (m.estado !== 'Activa') return -1
    if (m.alcance === 'Empleado') return m.empleadoId === e.id ? 4 : -1
    if (m.alcance === 'Cargo') return m.cargo?.toLowerCase() === e.cargo.toLowerCase() && (!m.departamento || m.departamento === e.departamento) ? 3 : -1
    if (m.alcance === 'Departamento') return m.departamento === e.departamento ? 2 : -1
    return 1
  }
  return matrices.filter((m) => puntos(m) > 0).sort((a, b) => puntos(b) - puntos(a))[0]
}

export const copiaDe = (m: Matriz): CopiaMatriz => structuredClone({ id: m.id, nombre: m.nombre, version: m.version, indicadores: m.indicadores })

export function alcanceDe(m: Pick<Matriz, 'alcance' | 'departamento' | 'cargo' | 'empleadoId'>, nombre: (id: string) => string): string {
  if (m.alcance === 'Departamento') return `Departamento: ${m.departamento}`
  if (m.alcance === 'Cargo') return `Cargo: ${m.cargo}`
  if (m.alcance === 'Empleado') return `Empleado: ${nombre(m.empleadoId ?? '')}`
  return 'General'
}

/* ---------- Cálculo ---------- */

/**
 * Cumplimiento de un valor cuantitativo, con reglas explícitas:
 * - Mayor es mejor: alcanzado ÷ objetivo × 100.
 * - Menor es mejor: 100 % si alcanzado ≤ objetivo; si no, objetivo ÷ alcanzado × 100.
 * Se limita a 0–100: superar la meta no compensa otros indicadores.
 */
export function cumplimiento(meta: number, alcanzado: number, sentido: Sentido): { porcentaje: number; regla: string } {
  if (sentido === 'Mayor es mejor') {
    const bruto = (alcanzado / meta) * 100
    return { porcentaje: redondear(Math.min(Math.max(bruto, 0), 100)), regla: `${num(alcanzado)} ÷ ${num(meta)} × 100 = ${num(redondear(bruto))} %${bruto > 100 ? ' (tope 100 %)' : ''}` }
  }
  if (alcanzado <= meta) return { porcentaje: 100, regla: `${num(alcanzado)} ≤ ${num(meta)}: meta cumplida = 100 %` }
  const bruto = (meta / alcanzado) * 100
  return { porcentaje: redondear(bruto), regla: `${num(meta)} ÷ ${num(alcanzado)} × 100 = ${num(redondear(bruto))} %` }
}

/** Puntos de 0 a 100 de un indicador, o null si falta el dato. */
export function puntosIndicador(i: Indicador, c: Calificacion | undefined): { puntos: number; regla: string } | null {
  if (!c) return null
  if (i.tipo === 'Cualitativo') {
    if (c.nota === null || !Number.isInteger(c.nota) || c.nota < 1 || c.nota > 5) return null
    return { puntos: c.nota * PUNTOS_POR_NIVEL, regla: `Nivel ${c.nota} (${ESCALA[c.nota - 1].nombre}) × ${PUNTOS_POR_NIVEL} = ${c.nota * PUNTOS_POR_NIVEL} puntos` }
  }
  if (c.alcanzado === null || !Number.isFinite(c.alcanzado) || c.alcanzado < 0 || !i.meta) return null
  const r = cumplimiento(i.meta, c.alcanzado, i.sentido)
  return { puntos: r.porcentaje, regla: `${r.regla} → ${num(r.porcentaje)} puntos` }
}

export function categoriaDe(puntuacion: number, categorias: CategoriaDesempeno[]): string {
  return [...categorias].sort((a, b) => b.minimo - a.minimo).find((c) => puntuacion >= c.minimo)?.nombre ?? 'Sin categoría'
}

/**
 * Resultado ponderado entre 0 y 100. Si falta algún dato no hay resultado:
 * un total parcial sería engañoso. Solo usa la matriz y las calificaciones:
 * no recibe permisos, ausencias ni incidencias, así que no puede penalizarlos.
 */
export function calcular(matriz: CopiaMatriz, calificaciones: Calificacion[], categorias: CategoriaDesempeno[]): { resultado: Resultado | null; faltantes: string[] } {
  const faltantes: string[] = []
  const detalle: ResultadoIndicador[] = []
  if (sumaPesos(matriz.indicadores) !== 100) return { resultado: null, faltantes: ['Las ponderaciones de la matriz no suman 100 %.'] }
  for (const i of matriz.indicadores) {
    const p = puntosIndicador(i, calificaciones.find((c) => c.indicadorId === i.id))
    if (!p) { faltantes.push(i.nombre); continue }
    detalle.push({ indicadorId: i.id, puntos: p.puntos, aporte: redondear((p.puntos * i.peso) / 100), regla: p.regla })
  }
  if (faltantes.length) return { resultado: null, faltantes }
  const puntuacion = redondear(matriz.indicadores.reduce((s, i) => s + (detalle.find((d) => d.indicadorId === i.id)!.puntos * i.peso) / 100, 0))
  return { resultado: { puntuacion, categoria: categoriaDe(puntuacion, categorias), detalle }, faltantes }
}

/** Lo que se exige antes de enviar a RR. HH. */
export function validarEnvio(matriz: CopiaMatriz, b: Borrador, categorias: CategoriaDesempeno[]): string[] {
  const errores: string[] = []
  const { faltantes } = calcular(matriz, b.calificaciones, categorias)
  if (faltantes.length) errores.push(`Completa: ${faltantes.join(', ')}.`)
  for (const i of matriz.indicadores) {
    const c = b.calificaciones.find((x) => x.indicadorId === i.id)
    // Los extremos de la escala deben justificarse para evitar calificaciones sin sustento.
    if (c && i.tipo === 'Cualitativo' && (c.nota === 1 || c.nota === 5) && c.comentario.trim().length < 10)
      errores.push(`${i.nombre}: justifica el nivel ${c.nota} con al menos 10 caracteres.`)
  }
  if (b.fortalezas.trim().length < 10) errores.push('Describe las fortalezas (al menos 10 caracteres).')
  if (b.mejoras.trim().length < 10) errores.push('Describe las oportunidades de mejora (al menos 10 caracteres).')
  return errores
}

/** Valores fuera de rango que nunca se aceptan, ni siquiera en un borrador. */
export function validarValores(matriz: CopiaMatriz, calificaciones: Calificacion[]): string | undefined {
  const ids = new Set(matriz.indicadores.map((i) => i.id))
  if (calificaciones.some((c) => !ids.has(c.indicadorId))) return 'Hay calificaciones de indicadores que no pertenecen a la matriz.'
  if (new Set(calificaciones.map((c) => c.indicadorId)).size !== calificaciones.length) return 'Un indicador solo puede calificarse una vez.'
  for (const c of calificaciones) {
    if (c.nota !== null && !(Number.isInteger(c.nota) && c.nota >= 1 && c.nota <= 5)) return 'El nivel debe ser un entero de 1 a 5.'
    if (c.alcanzado !== null && !(Number.isFinite(c.alcanzado) && c.alcanzado >= 0 && c.alcanzado <= 1e9)) return 'El valor alcanzado debe ser un número positivo.'
    if (c.comentario.length > 500) return 'Cada comentario admite hasta 500 caracteres.'
  }
  return undefined
}

/* ---------- Estados de la evaluación ---------- */

export type AccionEvaluacion = 'guardar' | 'enviar' | 'validar' | 'devolver' | 'cerrar'

export function transicionEvaluacion(estado: EstadoEvaluacion, accion: AccionEvaluacion): EstadoEvaluacion | null {
  const editable = estado === 'Pendiente' || estado === 'En progreso' || estado === 'Devuelta'
  if (accion === 'guardar') return editable ? 'En progreso' : null
  if (accion === 'enviar') return editable ? 'Enviada' : null
  if (accion === 'validar') return estado === 'Enviada' ? 'Validada' : null
  if (accion === 'devolver') return estado === 'Enviada' ? 'Devuelta' : null
  return estado === 'Validada' ? 'Cerrada' : null
}

export const ESTADOS_EVALUACION: EstadoEvaluacion[] = ['Pendiente', 'En progreso', 'Enviada', 'Devuelta', 'Validada', 'Cerrada']
export const definitiva = (e: Pick<Evaluacion, 'estado'>) => e.estado === 'Validada' || e.estado === 'Cerrada'

/* ---------- Objetivos ---------- */

export function cumplimientoObjetivo(o: Pick<Objetivo, 'meta' | 'alcanzado' | 'sentido' | 'avances'>): number {
  if (o.sentido === 'Menor es mejor' && !o.avances.length) return 0
  return cumplimiento(o.meta, o.alcanzado, o.sentido).porcentaje
}

export function estadoObjetivo(o: Objetivo, hoy: string): EstadoObjetivo {
  const pct = cumplimientoObjetivo(o)
  if (pct >= 100) return 'Cumplido'
  if (hoy > o.limite) return 'Vencido'
  return o.avances.length || o.alcanzado > 0 ? 'En progreso' : 'Pendiente'
}

/** Objetivos que aplican a la persona: los suyos, los de su cargo y los de su departamento. */
export const aplicaA = (o: Objetivo, e: Pick<Empleado, 'id' | 'cargo' | 'departamento'>) =>
  (o.alcance === 'Empleado' && o.empleadoId === e.id)
  || (o.alcance === 'Cargo' && o.cargo?.toLowerCase() === e.cargo.toLowerCase())
  || (o.alcance === 'Departamento' && o.departamento === e.departamento)

export function validarObjetivo(o: Objetivo): string[] {
  const errores: string[] = []
  if (o.titulo.trim().length < 4) errores.push('Escribe un título de al menos 4 caracteres.')
  if (o.alcance === 'Empleado' && !o.empleadoId) errores.push('Selecciona el empleado.')
  if (o.alcance === 'Cargo' && !o.cargo?.trim()) errores.push('Indica el cargo.')
  if (o.alcance === 'Departamento' && !o.departamento) errores.push('Selecciona el departamento.')
  if (!Number.isFinite(o.meta) || o.meta <= 0) errores.push('El valor objetivo debe ser mayor que 0.')
  if (!Number.isFinite(o.alcanzado) || o.alcanzado < 0) errores.push('El valor alcanzado no puede ser negativo.')
  if (o.unidad.trim().length < 1) errores.push('Indica la unidad de medida.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.limite)) errores.push('Indica la fecha límite.')
  if (SENSIBLE.test(`${o.titulo} ${o.descripcion}`)) errores.push('Un objetivo no puede referirse a permisos médicos, ausencias protegidas ni información sensible.')
  return errores
}

/* ---------- Ciclos ---------- */

const MESES: Record<Periodicidad, number> = { Mensual: 1, Trimestral: 3, Semestral: 6, Anual: 12 }

/** Último día del período que empieza en `inicio`. */
export function cierreSugerido(inicio: string, periodicidad: Periodicidad): string {
  const d = aFecha(inicio)
  const fin = new Date(d.getFullYear(), d.getMonth() + MESES[periodicidad], d.getDate())
  const iso = `${fin.getFullYear()}-${String(fin.getMonth() + 1).padStart(2, '0')}-${String(fin.getDate()).padStart(2, '0')}`
  return sumarDias(iso, -1)
}

const diasIncluidos = (a: string, b: string) => Math.round((aFecha(b).getTime() - aFecha(a).getTime()) / 86_400_000) + 1

export function validarCiclo(c: Pick<Ciclo, 'nombre' | 'periodicidad' | 'inicio' | 'cierre'>): string[] {
  const errores: string[] = []
  if (c.nombre.trim().length < 4) errores.push('Escribe un nombre de al menos 4 caracteres.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(c.cierre)) return [...errores, 'Indica las fechas de inicio y cierre.']
  if (c.cierre <= c.inicio) return [...errores, 'El cierre debe ser posterior al inicio.']
  const esperado = diasIncluidos(c.inicio, cierreSugerido(c.inicio, c.periodicidad))
  // Admite unos días de holgura para ajustar el cierre a un día hábil.
  if (Math.abs(diasIncluidos(c.inicio, c.cierre) - esperado) > 7)
    errores.push(`Un ciclo ${c.periodicidad.toLowerCase()} dura unos ${esperado} días; revisa la fecha de cierre.`)
  return errores
}

/* ---------- Resultados y preparación para bonos (fase 2F) ---------- */

export function distribucion(evaluaciones: Evaluacion[], categorias: CategoriaDesempeno[]) {
  const ordenadas = [...categorias].sort((a, b) => b.minimo - a.minimo)
  return ordenadas.map((c) => ({ categoria: c.nombre, minimo: c.minimo, cantidad: evaluaciones.filter((e) => e.resultado?.categoria === c.nombre).length }))
}

export interface Insumos {
  /** Evaluaciones validadas o cerradas, más recientes primero. */
  evaluaciones: { id: string; cicloId: string; puntuacion: number; categoria: string; cumpleUmbral: boolean }[]
  objetivosCumplidos: { id: string; titulo: string }[]
  /** Cada reconocimiento aparece una sola vez, con una clave estable por origen. */
  reconocimientos: { clave: string; origen: 'Inducción' | 'Ordinario'; tipo: string; fecha: string }[]
  umbral: number
  estado: 'Cumple la puntuación mínima' | 'No alcanza la puntuación mínima' | 'Sin evaluación validada'
}

/**
 * Datos que usará el futuro motor de bonos. Separa la puntuación (desempeño) de las condiciones
 * adicionales (fase 2F). No otorga bonos ni calcula montos.
 */
export function insumosBono(e: Pick<Empleado, 'id' | 'cargo' | 'departamento'>, d: Pick<Datos, 'evaluaciones' | 'objetivos' | 'reconocimientos' | 'incidencias' | 'ciclos'>, config: Configuracion, hoy: string): Insumos {
  const cierre = (id: string) => d.ciclos.find((c) => c.id === id)?.cierre ?? ''
  const evaluaciones = d.evaluaciones
    .filter((x) => x.empleadoId === e.id && definitiva(x) && x.resultado)
    .sort((a, b) => cierre(b.cicloId).localeCompare(cierre(a.cicloId)))
    .map((x) => ({ id: x.id, cicloId: x.cicloId, puntuacion: x.resultado!.puntuacion, categoria: x.resultado!.categoria, cumpleUmbral: x.resultado!.puntuacion >= config.desempeno.umbralBono }))
  const vistos = new Map<string, Insumos['reconocimientos'][number]>()
  for (const r of d.reconocimientos.filter((x) => x.empleadoId === e.id && !x.anulado))
    vistos.set(`induccion:${r.rutaId}:${r.tipo}`, { clave: `induccion:${r.rutaId}:${r.tipo}`, origen: 'Inducción', tipo: r.tipo, fecha: r.fecha.slice(0, 10) })
  for (const i of d.incidencias.filter((x) => x.empleadoId === e.id && x.tipo === 'Reconocimiento'))
    vistos.set(`incidencia:${i.id}`, { clave: `incidencia:${i.id}`, origen: 'Ordinario', tipo: i.descripcion, fecha: i.fecha })
  const [ultima] = evaluaciones
  return {
    evaluaciones,
    objetivosCumplidos: d.objetivos.filter((o) => aplicaA(o, e) && estadoObjetivo(o, hoy) === 'Cumplido').map((o) => ({ id: o.id, titulo: o.titulo })),
    reconocimientos: [...vistos.values()],
    umbral: config.desempeno.umbralBono,
    estado: !ultima ? 'Sin evaluación validada' : ultima.cumpleUmbral ? 'Cumple la puntuación mínima' : 'No alcanza la puntuación mínima',
  }
}
