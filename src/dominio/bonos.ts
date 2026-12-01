// Motor de bonos: variables ponderadas, condiciones de elegibilidad, modalidades y redondeo.
// No otorga pagos: calcula, explica y deja la aprobación a una persona de RR. HH.
import type {
  Bono, Calculo, CategoriaReconocimiento, Ciclo, CondicionPlan, PeriodoBono, CopiaPlan, Datos, Empleado, EstadoBono, EstadoCondicion, Evaluacion,
  Incidencia, Moneda, ModoRedondeo, Objetivo, PlanBono, Redondeo, ResultadoCondicion, ResultadoVariable, Tasa, TipoCondicion, TipoVariable,
  Verificacion,
} from '@/tipos'
import { formatear, sumarDias } from '@/utilidades/fechas'
import { cierreSugerido, cumplimientoObjetivo, definitiva, estadoObjetivo } from './desempeno'

export const TIPOS_VARIABLE: TipoVariable[] = ['Desempeño', 'Objetivos individuales', 'Objetivos departamentales', 'Reconocimientos ordinarios', 'Reconocimientos de inducción', 'Puntualidad']
export const TIPOS_CONDICION: TipoCondicion[] = ['Puntuación mínima', 'Objetivos cumplidos (%)', 'Reconocimientos mínimos', 'Evaluación validada', 'Evidencias presentadas', 'Condición específica']
export const ESTADOS_BONO: EstadoBono[] = ['Pendiente de datos', 'No elegible', 'Elegible', 'Calculado', 'En revisión', 'Aprobado', 'Rechazado', 'Anulado', 'Pago registrado']
/** Valor inicial de la penalización por retardo; cada plan la configura (1 a 50 puntos). */
export const PENALIZACION_RETARDO = 25

const num = (n: number) => n.toLocaleString('es-VE', { maximumFractionDigits: 2 })
const r1 = (n: number) => Math.round(n * 10) / 10
const r2 = (n: number) => Math.round(n * 100) / 100
export const dinero = (n: number, moneda: Moneda) => `${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${moneda}`

/* ---------- Reconocimientos unificados ---------- */

export interface ReconocimientoUnificado {
  clave: string
  empleadoId: string
  categoria: CategoriaReconocimiento
  titulo: string
  fecha: string
  origen: 'Inducción' | 'Historial de incidencias' | 'Propuesta'
  estado: 'Validado' | 'Anulado' | 'Propuesto' | 'Rechazado'
}

/**
 * Une los tres orígenes con una clave estable por registro. Un mismo registro nunca aparece dos veces,
 * y solo los validados cuentan para bonos.
 */
export function reconocimientosDe(empleadoId: string | null, d: Pick<Datos, 'reconocimientos' | 'incidencias' | 'distinciones'>): ReconocimientoUnificado[] {
  const todos = new Map<string, ReconocimientoUnificado>()
  const de = <T extends { empleadoId: string }>(xs: T[]) => xs.filter((x) => !empleadoId || x.empleadoId === empleadoId)
  for (const r of de(d.reconocimientos))
    todos.set(`induccion:${r.rutaId}:${r.tipo}`, { clave: `induccion:${r.rutaId}:${r.tipo}`, empleadoId: r.empleadoId, categoria: 'Inducción', titulo: r.tipo, fecha: r.fecha.slice(0, 10), origen: 'Inducción', estado: r.anulado ? 'Anulado' : 'Validado' })
  for (const i of de(d.incidencias).filter((x) => x.tipo === 'Reconocimiento'))
    todos.set(`incidencia:${i.id}`, { clave: `incidencia:${i.id}`, empleadoId: i.empleadoId, categoria: 'Ordinario', titulo: i.descripcion, fecha: i.fecha, origen: 'Historial de incidencias', estado: 'Validado' })
  for (const x of de(d.distinciones))
    todos.set(`distincion:${x.id}`, { clave: `distincion:${x.id}`, empleadoId: x.empleadoId, categoria: x.categoria, titulo: x.titulo, fecha: x.fecha, origen: 'Propuesta', estado: x.estado })
  return [...todos.values()].sort((a, b) => b.fecha.localeCompare(a.fecha))
}

/* ---------- Planes ---------- */

const SENSIBLE = /m[ée]dic|maternidad|paternidad|embaraz|lactancia|duelo|reposo|vacacion|diagn[óo]stic|enfermedad|discapacidad|ausencias? protegid|licencia|sindical|religi|pol[íi]tic/i

export const sumaPesosPlan = (p: Pick<PlanBono, 'variables'>) => r1(p.variables.reduce((s, v) => s + v.peso, 0))

/**
 * Períodos de cálculo del plan: se cuentan desde el inicio de su vigencia según su periodicidad
 * (mensual, trimestral, semestral o anual) y se recortan al final de la vigencia.
 */
export function periodosDe(p: Pick<PlanBono, 'periodicidad' | 'vigenciaDesde' | 'vigenciaHasta'>): PeriodoBono[] {
  const lista: PeriodoBono[] = []
  for (let desde = p.vigenciaDesde; desde <= p.vigenciaHasta && lista.length < 400;) {
    const fin = cierreSugerido(desde, p.periodicidad)
    const hasta = fin > p.vigenciaHasta ? p.vigenciaHasta : fin
    lista.push({ desde, hasta, etiqueta: `${p.periodicidad}: ${formatear(desde)} al ${formatear(hasta)}` })
    desde = sumarDias(fin, 1)
  }
  return lista
}

/** Período que contiene la fecha (0) o el inmediatamente anterior (-1). */
export function periodoRelativo(p: Pick<PlanBono, 'periodicidad' | 'vigenciaDesde' | 'vigenciaHasta'>, fecha: string, desplazamiento: 0 | -1): PeriodoBono | null {
  const lista = periodosDe(p)
  const i = lista.findIndex((x) => x.desde <= fecha && fecha <= x.hasta)
  if (i === -1) return desplazamiento === -1 && lista.length && lista.at(-1)!.hasta < fecha ? lista.at(-1)! : null
  return lista[i + desplazamiento] ?? null
}

export function planAplica(p: Pick<PlanBono, 'estado' | 'alcance' | 'departamento' | 'cargo' | 'empleadoId' | 'vigenciaDesde' | 'vigenciaHasta'>, e: Pick<Empleado, 'id' | 'departamento' | 'cargo' | 'activo'>, periodo?: Pick<PeriodoBono, 'desde' | 'hasta'>): boolean {
  if (p.estado !== 'Activa' || !e.activo) return false
  if (periodo && (p.vigenciaDesde > periodo.hasta || p.vigenciaHasta < periodo.desde)) return false
  if (p.alcance === 'Empleado') return p.empleadoId === e.id
  if (p.alcance === 'Cargo') return p.cargo?.toLowerCase() === e.cargo.toLowerCase() && (!p.departamento || p.departamento === e.departamento)
  if (p.alcance === 'Departamento') return p.departamento === e.departamento
  return true
}

/** Errores del plan. Un borrador solo exige lo básico; para activarlo debe estar completo. */
export function validarPlanBono(p: PlanBono, completa = p.estado === 'Activa'): string[] {
  const e: string[] = []
  if (p.nombre.trim().length < 4) e.push('Escribe un nombre de al menos 4 caracteres.')
  if (p.alcance === 'Departamento' && !p.departamento) e.push('Selecciona el departamento del plan.')
  if (p.alcance === 'Cargo' && !p.cargo?.trim()) e.push('Indica el cargo del plan.')
  if (p.alcance === 'Empleado' && !p.empleadoId) e.push('Selecciona el empleado del plan.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.vigenciaDesde) || !/^\d{4}-\d{2}-\d{2}$/.test(p.vigenciaHasta)) e.push('Indica la vigencia del plan.')
  else if (p.vigenciaHasta < p.vigenciaDesde) e.push('La vigencia debe terminar después de empezar.')
  if (!Number.isFinite(p.montoMaximo) || p.montoMaximo <= 0 || p.montoMaximo > 1_000_000) e.push('El monto máximo debe ser mayor que 0 y razonable (hasta 1.000.000).')
  if (!completa) return e
  if (p.variables.length < 1 || p.variables.length > 6) e.push('El plan debe tener entre 1 y 6 variables.')
  const total = sumaPesosPlan(p)
  if (total !== 100) e.push(`Las ponderaciones de las variables deben sumar exactamente 100 % (ahora suman ${num(total)} %).`)
  if (new Set(p.variables.map((v) => v.tipo)).size !== p.variables.length) e.push('Una variable no puede repetirse: contaría dos veces lo mismo.')
  for (const v of p.variables) {
    if (!(v.peso > 0 && v.peso <= 100)) e.push(`${v.tipo}: la ponderación debe ser mayor que 0 y como máximo 100.`)
    if (v.tipo.startsWith('Reconocimientos') && !(Number.isInteger(v.meta) && v.meta! >= 1 && v.meta! <= 50)) e.push(`${v.tipo}: indica cuántos reconocimientos equivalen al 100 % (1 a 50).`)
    if (v.tipo === 'Puntualidad' && !(Number.isInteger(v.meta) && v.meta! >= 0 && v.meta! <= 20)) e.push('Puntualidad: indica los retardos tolerados (0 a 20).')
    if (v.tipo === 'Puntualidad' && !(Number.isInteger(v.penalizacion) && v.penalizacion! >= 1 && v.penalizacion! <= 50)) e.push('Puntualidad: indica cuántos puntos resta cada retardo (1 a 50).')
  }
  const tipos = p.condiciones.filter((c) => c.tipo !== 'Condición específica').map((c) => c.tipo)
  if (new Set(tipos).size !== tipos.length) e.push('Una condición no puede repetirse.')
  for (const c of p.condiciones) {
    if ((c.tipo === 'Puntuación mínima' || c.tipo === 'Objetivos cumplidos (%)') && !(c.valor !== null && c.valor >= 0 && c.valor <= 100)) e.push(`${c.tipo}: el valor debe estar entre 0 y 100.`)
    if (c.tipo === 'Reconocimientos mínimos' && !(Number.isInteger(c.valor) && c.valor! >= 1 && c.valor! <= 50)) e.push('Reconocimientos mínimos: indica una cantidad entera de 1 a 50.')
    if (c.tipo === 'Condición específica' && c.descripcion.trim().length < 10) e.push('Describe cada condición específica (al menos 10 caracteres).')
  }
  if (p.modalidad === 'Monto fijo' && !(p.metaFija !== null && p.metaFija > 0 && p.metaFija <= 100)) e.push('Monto fijo: indica el cumplimiento mínimo (1 a 100 %).')
  if (p.modalidad === 'Escala') {
    if (p.escala.length < 1 || p.escala.length > 6) e.push('La escala debe tener entre 1 y 6 tramos.')
    if (p.escala.some((t) => !(t.desde >= 0 && t.desde <= 100 && t.porcentaje > 0 && t.porcentaje <= 100))) e.push('Cada tramo necesita un «desde» de 0 a 100 y un porcentaje mayor que 0 y hasta 100.')
    if (new Set(p.escala.map((t) => t.desde)).size !== p.escala.length) e.push('Dos tramos no pueden empezar en el mismo cumplimiento.')
  }
  const texto = [p.nombre, p.descripcion, ...p.condiciones.map((c) => c.descripcion)].join(' ')
  if (SENSIBLE.test(texto)) e.push('El plan no puede condicionarse a permisos médicos, reposos, maternidad, duelo, vacaciones, ausencias protegidas ni datos sensibles.')
  return e
}

export const copiaPlan = (p: PlanBono): CopiaPlan => {
  const { estado: _e, actualizada: _a, ...resto } = structuredClone(p)
  return resto
}

/* ---------- Redondeo y moneda ---------- */

export function redondear(monto: number, unidad: Redondeo, modo: ModoRedondeo): number {
  const f = unidad === 'Centavo' ? 0.01 : unidad === 'Unidad' ? 1 : 10
  const pasos = monto / f
  const n = modo === 'Hacia abajo' ? Math.floor(pasos + 1e-9) : Math.round(pasos)
  return r2(Math.max(n * f, 0))
}

/** Tasa vigente en una fecha: la más reciente con fecha igual o anterior. Nunca se inventa una. */
export function tasaVigente(tasas: Tasa[], fecha: string): Tasa | null {
  return [...tasas].filter((t) => t.fecha <= fecha).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.registradaEn.localeCompare(a.registradaEn))[0] ?? null
}

export function validarTasa(t: Pick<Tasa, 'fecha' | 'valor' | 'fuente'>, hoy: string): string[] {
  const e: string[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.fecha)) e.push('Indica la fecha de vigencia.')
  else if (t.fecha > hoy) e.push('La fecha de vigencia no puede ser futura.')
  if (!Number.isFinite(t.valor) || t.valor <= 0 || t.valor > 1e9) e.push('La tasa debe ser un número mayor que 0.')
  if (t.fuente.trim().length < 5) e.push('Indica la fuente consultada (por ejemplo, la publicación del BCV del día).')
  return e
}

export function convertir(monto: number, moneda: Moneda, tasa: Tasa | null): { usd: number | null; bs: number | null } {
  if (moneda === 'USD') return { usd: monto, bs: tasa ? r2(monto * tasa.valor) : null }
  return { bs: monto, usd: tasa ? r2(monto / tasa.valor) : null }
}

/* ---------- Motor ---------- */

export interface Contexto {
  empleado: Empleado
  periodo: PeriodoBono
  ciclos: Ciclo[]
  evaluaciones: Evaluacion[]
  objetivos: Objetivo[]
  reconocimientos: ReconocimientoUnificado[]
  incidencias: Incidencia[]
  verificaciones: Verificacion[]
  /** Objetivos y reconocimientos ya usados por otro bono definitivo del mismo período. */
  usados: Set<string>
  tasa: Tasa | null
  hoy: string
}

const enPeriodo = (fecha: string, p: Pick<PeriodoBono, 'desde' | 'hasta'>) => fecha >= p.desde && fecha <= p.hasta

/**
 * Calcula un bono. En modo «Estimación» acepta datos provisionales (evaluación enviada, período abierto)
 * y lo indica; en modo «Definitivo» exige evaluación validada o cerrada y período terminado.
 * Solo lee datos objetivos: no recibe permisos, reposos, vacaciones ni ausencias.
 */
export function calcularBono(plan: CopiaPlan, ctx: Contexto, modo: Calculo['modo']): Calculo {
  const { empleado: e, periodo } = ctx
  const faltantes: string[] = []
  let provisional = ctx.hoy <= periodo.hasta
  if (modo === 'Definitivo' && provisional) faltantes.push(`El período aún no termina (cierra el ${periodo.hasta}).`)
  // Desempeño: la evaluación del ciclo que cierra dentro del período del plan (la más reciente).
  const cierreDe = (id: string) => ctx.ciclos.find((c) => c.id === id)?.cierre ?? ''
  const ev = ctx.evaluaciones.filter((x) => x.empleadoId === e.id && enPeriodo(cierreDe(x.cicloId), periodo)).sort((a, b) => cierreDe(b.cicloId).localeCompare(cierreDe(a.cicloId)))[0]
  const evValida = ev && definitiva(ev) && ev.resultado ? ev : undefined
  const evUsable = evValida ?? (modo === 'Estimación' && ev?.resultado ? ev : undefined)
  if (evUsable && !evValida) provisional = true

  const libres = <T extends { clave: string }>(xs: T[]) => ({ usar: xs.filter((x) => !ctx.usados.has(x.clave)), excluidos: xs.filter((x) => ctx.usados.has(x.clave)).map((x) => x.clave) })
  const objetivosDe = (alcance: 'Empleado' | 'Departamento') => ctx.objetivos
    .filter((o) => o.alcance === alcance && (alcance === 'Empleado' ? o.empleadoId === e.id : o.departamento === e.departamento) && enPeriodo(o.limite, periodo))
    .map((o) => ({ clave: `objetivo:${o.id}`, o }))
  const validos = ctx.reconocimientos.filter((r) => r.empleadoId === e.id && r.estado === 'Validado' && enPeriodo(r.fecha, periodo))

  const variables: ResultadoVariable[] = plan.variables.map((v) => {
    const base = { variableId: v.id, tipo: v.tipo, peso: v.peso, elementos: [] as string[], excluidos: [] as string[] }
    const listo = (cumplimiento: number, detalle: string, elementos: string[] = [], excluidos: string[] = []): ResultadoVariable =>
      ({ ...base, cumplimiento: r1(cumplimiento), aporte: r1((cumplimiento * v.peso) / 100), detalle, elementos, excluidos })
    const falta = (detalle: string, excluidos: string[] = []): ResultadoVariable => { faltantes.push(`${v.tipo}: ${detalle}`); return { ...base, cumplimiento: null, aporte: null, detalle, excluidos } }

    if (v.tipo === 'Desempeño') {
      if (!evUsable) return falta(ev ? 'la evaluación del período aún no está validada.' : 'no hay una evaluación cuyo ciclo cierre en este período.')
      return listo(evUsable.resultado!.puntuacion, `Puntuación ${num(evUsable.resultado!.puntuacion)} de 100${evValida ? '' : ' (provisional: aún no validada)'}.`, [`evaluacion:${evUsable.id}`])
    }
    if (v.tipo === 'Objetivos individuales' || v.tipo === 'Objetivos departamentales') {
      const { usar, excluidos } = libres(objetivosDe(v.tipo === 'Objetivos individuales' ? 'Empleado' : 'Departamento'))
      if (!usar.length) return falta(excluidos.length ? 'sus objetivos ya se usaron en otro bono del período.' : 'no hay objetivos con fecha límite en el período.', excluidos)
      const prom = usar.reduce((s, x) => s + cumplimientoObjetivo(x.o), 0) / usar.length
      return listo(prom, `Promedio de ${usar.length} ${usar.length === 1 ? 'objetivo' : 'objetivos'}: ${usar.map((x) => `${x.o.titulo} ${num(cumplimientoObjetivo(x.o))} %`).join('; ')}.`, usar.map((x) => x.clave), excluidos)
    }
    if (v.tipo === 'Reconocimientos ordinarios' || v.tipo === 'Reconocimientos de inducción') {
      const { usar, excluidos } = libres(validos.filter((r) => (v.tipo === 'Reconocimientos de inducción') === (r.categoria === 'Inducción')))
      const meta = v.meta ?? 1
      return listo(Math.min(usar.length / meta, 1) * 100, `${usar.length} de ${meta} reconocimientos validados en el período (tope 100 %).${excluidos.length ? ` ${excluidos.length} ya usados en otro bono.` : ''}`, usar.map((r) => r.clave), excluidos)
    }
    // Puntualidad: solo retardos registrados por RR. HH., cada uno una vez. Los reposos nunca se leen.
    const registrados = [...new Map(ctx.incidencias.filter((i) => i.empleadoId === e.id && i.tipo === 'Retardo' && enPeriodo(i.fecha, periodo)).map((i) => [i.id, { clave: `incidencia:${i.id}` }])).values()]
    const { usar: retardos, excluidos } = libres(registrados)
    const tolerancia = v.meta ?? 0
    const penalizacion = v.penalizacion ?? PENALIZACION_RETARDO
    const exceso = Math.max(retardos.length - tolerancia, 0)
    return listo(Math.max(100 - exceso * penalizacion, 0), `${retardos.length} retardos registrados por RR. HH.; tolerancia ${tolerancia}; cada retardo adicional resta ${penalizacion} puntos (mínimo 0).${excluidos.length ? ` ${excluidos.length} ya considerados en otro bono: no se penalizan otra vez.` : ''}`, retardos.map((x) => x.clave), excluidos)
  })

  const individuales = objetivosDe('Empleado').filter((x) => !ctx.usados.has(x.clave)).map((x) => x.o)
  const condiciones: ResultadoCondicion[] = plan.condiciones.map((c: CondicionPlan) => {
    const r = (estado: EstadoCondicion, detalle: string): ResultadoCondicion => ({ condicionId: c.id, tipo: c.tipo, descripcion: c.descripcion || c.tipo, estado, detalle })
    switch (c.tipo) {
      case 'Puntuación mínima':
        if (!evUsable) return r('Pendiente', 'Sin evaluación validada en el período.')
        return r(evUsable.resultado!.puntuacion >= c.valor! ? 'Cumple' : 'No cumple', `${num(evUsable.resultado!.puntuacion)} frente a un mínimo de ${num(c.valor!)}.`)
      case 'Objetivos cumplidos (%)': {
        if (!individuales.length) return r('Pendiente', 'No hay objetivos individuales en el período.')
        const pct = r1((individuales.filter((o) => estadoObjetivo(o, ctx.hoy) === 'Cumplido').length / individuales.length) * 100)
        return r(pct >= c.valor! ? 'Cumple' : 'No cumple', `${num(pct)} % de objetivos cumplidos frente a un mínimo de ${num(c.valor!)} %.`)
      }
      case 'Reconocimientos mínimos':
        return r(validos.length >= c.valor! ? 'Cumple' : 'No cumple', `${validos.length} reconocimientos validados frente a un mínimo de ${c.valor}.`)
      case 'Evaluación validada':
        return evValida ? r('Cumple', `Evaluación ${evValida.estado.toLowerCase()}.`) : r('Pendiente', ev ? `Evaluación en estado «${ev.estado}».` : 'Sin evaluación cuyo ciclo cierre en el período.')
      case 'Evidencias presentadas': {
        const cumplidos = individuales.filter((o) => estadoObjetivo(o, ctx.hoy) === 'Cumplido')
        const sin = cumplidos.filter((o) => !o.evidencias.length)
        return sin.length ? r('Pendiente', `Falta evidencia en: ${sin.map((o) => o.titulo).join(', ')}.`) : r('Cumple', cumplidos.length ? 'Todos los objetivos cumplidos tienen evidencia.' : 'No hay objetivos cumplidos que requieran evidencia.')
      }
      default: {
        const v = ctx.verificaciones.filter((x) => x.condicionId === c.id && x.empleadoId === e.id && x.periodo === periodo.desde).sort((a, b) => b.fecha.localeCompare(a.fecha))[0]
        return v ? r(v.cumple ? 'Cumple' : 'No cumple', `Verificada por RR. HH.: ${v.nota}`) : r('Pendiente', 'Pendiente de verificación por RR. HH.')
      }
    }
  })
  for (const c of condiciones.filter((x) => x.estado === 'Pendiente')) faltantes.push(`${c.descripcion}: ${c.detalle}`)

  const completas = variables.every((v) => v.cumplimiento !== null)
  const cumplimiento = completas ? r1(variables.reduce((s, v) => s + (v.cumplimiento! * v.peso) / 100, 0)) : null
  let porcentaje: number | null = null
  const formula: string[] = []
  if (cumplimiento !== null) {
    formula.push(`Cumplimiento ponderado = ${variables.map((v) => `${v.tipo} ${num(v.cumplimiento!)} % × ${num(v.peso)} %`).join(' + ')} = ${num(cumplimiento)} %.`)
    if (plan.modalidad === 'Proporcional') {
      porcentaje = cumplimiento
      formula.push(`Proporcional: se paga el ${num(cumplimiento)} % del monto máximo.`)
    } else if (plan.modalidad === 'Monto fijo') {
      porcentaje = cumplimiento >= (plan.metaFija ?? 100) ? 100 : 0
      formula.push(`Monto fijo: ${num(cumplimiento)} % ${porcentaje ? '≥' : '<'} ${num(plan.metaFija ?? 100)} % → ${porcentaje ? 'se alcanza' : 'no se alcanza'} la meta.`)
    } else {
      const tramo = [...plan.escala].sort((a, b) => b.desde - a.desde).find((t) => cumplimiento >= t.desde)
      porcentaje = tramo?.porcentaje ?? 0
      formula.push(tramo ? `Escala: desde ${num(tramo.desde)} % de cumplimiento corresponde el ${num(tramo.porcentaje)} % del máximo.` : 'Escala: el cumplimiento no alcanza el primer tramo.')
    }
  }
  const noCumple = condiciones.some((c) => c.estado === 'No cumple')
  const estado = noCumple ? 'No elegible' : faltantes.length ? 'Pendiente de datos' : 'Elegible'
  let monto: number | null = null
  if (porcentaje !== null) {
    const bruto = (plan.montoMaximo * porcentaje) / 100
    monto = noCumple ? 0 : redondear(bruto, plan.redondeo, plan.modoRedondeo)
    formula.push(noCumple
      ? 'No se otorga monto: hay condiciones obligatorias que no se cumplen.'
      : `${dinero(plan.montoMaximo, plan.moneda)} × ${num(porcentaje)} % = ${dinero(r2(bruto), plan.moneda)} → redondeo a la ${plan.redondeo.toLowerCase()}, ${plan.modoRedondeo.toLowerCase()} = ${dinero(monto, plan.moneda)}.`)
  }
  if (noCumple && monto === null) {
    monto = 0
    formula.push('No se otorga monto: hay condiciones obligatorias que no se cumplen.')
  }
  const metaMonetaria = estado === 'Elegible' && monto !== null ? (monto > 0 ? 'Con monto' : 'Meta no alcanzada') : null
  if (metaMonetaria === 'Meta no alcanzada') formula.push('Es elegible, pero el cumplimiento no alcanza la meta monetaria del plan: el monto es 0.')
  const conv = monto === null ? { usd: null, bs: null } : convertir(monto, plan.moneda, ctx.tasa)
  if (monto !== null && monto > 0) formula.push(ctx.tasa ? `Tasa de referencia ${num(ctx.tasa.valor)} Bs./USD del ${ctx.tasa.fecha} (${ctx.tasa.fuente}).` : 'Sin tasa BCV registrada: no se muestra la equivalencia en la otra moneda.')
  return { modo, provisional, estado, faltantes, variables, condiciones, cumplimiento, porcentaje, monto, montoUsd: conv.usd, montoBs: conv.bs, metaMonetaria, formula }
}

/**
 * Contexto a partir de los datos visibles. Cada objetivo, reconocimiento o retardo alimenta como máximo
 * un bono definitivo vigente: se excluye lo ya usado por bonos de otros planes o de otros períodos.
 */
export function contextoDe(d: Pick<Datos, 'evaluaciones' | 'objetivos' | 'reconocimientos' | 'incidencias' | 'distinciones' | 'verificaciones' | 'bonos' | 'tasas' | 'ciclos'>, empleado: Empleado, periodo: PeriodoBono, planId: string, hoy: string): Contexto {
  const usados = new Set(d.bonos.filter((b) => b.empleadoId === empleado.id && !(b.planId === planId && b.periodo.desde === periodo.desde) && b.estado !== 'Anulado').flatMap((b) => b.usos))
  return {
    empleado, periodo, ciclos: d.ciclos, evaluaciones: d.evaluaciones, objetivos: d.objetivos, reconocimientos: reconocimientosDe(empleado.id, d),
    incidencias: d.incidencias, verificaciones: d.verificaciones, usados, tasa: tasaVigente(d.tasas, hoy), hoy,
  }
}

/**
 * Objetivos, reconocimientos y retardos usados en un bono definitivo quedan reservados para ese período:
 * no suman dos veces ni penalizan dos veces. La evaluación sí puede alimentar varios planes.
 */
export const usosDe = (c: Calculo) => [...new Set(c.variables.flatMap((v) => v.elementos).filter((x) => !x.startsWith('evaluacion:')))]

/* ---------- Flujo de aprobación ---------- */

export type AccionBono = 'revisar' | 'aprobar' | 'rechazar' | 'pagar' | 'anular'

export function transicionBono(estado: EstadoBono, accion: AccionBono): EstadoBono | null {
  if (accion === 'revisar') return estado === 'Calculado' ? 'En revisión' : null
  if (accion === 'aprobar') return estado === 'En revisión' ? 'Aprobado' : null
  if (accion === 'rechazar') return estado === 'En revisión' ? 'Rechazado' : null
  if (accion === 'pagar') return estado === 'Aprobado' ? 'Pago registrado' : null
  return estado === 'Anulado' || estado === 'Pago registrado' ? null : 'Anulado'
}

/**
 * Separación de funciones. Nadie actúa sobre su propio bono. Quien aprueba debe ser distinto de quien calculó
 * cuando la configuración lo exige o hay más de una persona activa en RR. HH.
 */
export function errorSeparacion(b: Pick<Bono, 'empleadoId' | 'calculadoPor' | 'revisadoPor'>, actorId: string, accion: AccionBono, personasRRHH: number, estricta: boolean): string | undefined {
  if (b.empleadoId === actorId) return 'Nadie puede calcular, revisar, aprobar ni registrar su propio bono.'
  if (accion === 'aprobar' && (estricta || personasRRHH > 1) && (b.calculadoPor === actorId || b.revisadoPor === actorId))
    return 'Debe aprobar una persona de RR. HH. distinta de quien calculó y revisó.'
  return undefined
}

export const conMonto = (b: Pick<Bono, 'estado'>) => b.estado === 'Aprobado' || b.estado === 'Pago registrado'
