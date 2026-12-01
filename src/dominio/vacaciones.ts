// Motor vacacional según la LOTTT (G. O. Extraordinaria N.º 6.076, 7 de mayo de 2012).
// Independiente del motor de bonos por desempeño. Todos los resultados son REFERENCIALES
// hasta contar con una revisión laboral profesional (ver docs/fundamentos-legales-venezuela.md).
import type {
  CalculoVacacional, Compensacion, CondicionesCompensacion, ConceptoVacacional, Configuracion, Empleado, EntradaVacacional,
  ParametrosVacacionales, Postergacion, Solicitud, Tasa,
} from '@/tipos'
import { aFecha, aISO, fechasEntre, sumarDias } from '@/utilidades/fechas'
import { diasHabiles, esLaborable, feriadoEn, finDePeriodo, type CalendarioLaboral } from './calendario'
import { convertir, tasaVigente } from './bonos'

/** Mínimos legales: la empresa puede mejorarlos, nunca reducirlos. */
export const MINIMOS_LEGALES: ParametrosVacacionales = {
  diasBase: 15, incrementoAnual: 1, maximoVacaciones: 30,
  bonoBase: 15, bonoIncremento: 1, maximoBono: 30,
  criterioBonoPrimerAnio: 'Igual que vacaciones',
  divisorDiario: 30, remunerarDescansos: true,
  plazoMeses: 3, maximoAcumulados: 2,
  diasAdicionalesEmpresa: 0, bonoAdicionalEmpresa: 0, convenioEmpresa: '',
}

/** Meses del promedio para salarios variables (art. 121). Fijado por la ley: no es configurable. */
export const MESES_PROMEDIO_VARIABLE = 3
export const MODALIDADES_VARIABLES = ['Comisión', 'Unidad de obra', 'Pieza', 'Destajo'] as const

const r2 = (n: number) => Math.round(n * 100) / 100
const num = (n: number) => n.toLocaleString('es-VE', { maximumFractionDigits: 2 })

export function validarParametros(p: ParametrosVacacionales): string[] {
  const e: string[] = []
  const entero = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
  if (!entero(p.diasBase, 15, 60)) e.push('Los días de vacaciones del primer año no pueden ser menos de 15 (art. 190).')
  if (!entero(p.incrementoAnual, 1, 10)) e.push('El incremento anual de vacaciones no puede ser menor de 1 día (art. 190).')
  if (!entero(p.maximoVacaciones, 30, 90)) e.push('El máximo de vacaciones no puede ser menor de 30 días hábiles (art. 190).')
  if (!entero(p.bonoBase, 15, 90)) e.push('El bono vacacional no puede ser menor de 15 días de salario (art. 192).')
  if (!entero(p.bonoIncremento, 1, 10)) e.push('El incremento anual del bono no puede ser menor de 1 día (art. 192).')
  if (!entero(p.maximoBono, 30, 120)) e.push('El máximo del bono vacacional no puede ser menor de 30 días (art. 192).')
  // Un divisor mayor que 30 reduciría el salario diario: solo se admite 30 o menos.
  if (!entero(p.divisorDiario, 28, 30)) e.push('El divisor del salario diario debe estar entre 28 y 30: uno mayor reduciría el salario diario.')
  if (!entero(p.plazoMeses, 0, 3)) e.push('El plazo de disfrute no puede superar los 3 meses desde que nace el derecho (art. 200).')
  if (!entero(p.maximoAcumulados, 1, 2)) e.push('La acumulación admite hasta dos períodos (art. 199).')
  if (!entero(p.diasAdicionalesEmpresa, 0, 30) || !entero(p.bonoAdicionalEmpresa, 0, 60)) e.push('Los beneficios contractuales deben ser días enteros, nunca negativos.')
  if (!p.remunerarDescansos) e.push('No se puede dejar de remunerar los descansos y feriados comprendidos en las vacaciones mientras no exista una validación legal que lo respalde.')
  return e
}

/* ---------- Antigüedad y períodos ---------- */

/** N-ésimo aniversario. Un ingreso el 29 de febrero cumple el 28 en los años no bisiestos. */
export function aniversario(ingreso: string, anios: number): string {
  const [a, m, d] = ingreso.split('-').map(Number)
  const ultimo = new Date(a + anios, m, 0).getDate()
  return aISO(new Date(a + anios, m - 1, Math.min(d, ultimo)))
}

export function antiguedad(ingreso: string, fecha: string): { anios: number; meses: number; dias: number } {
  if (fecha < ingreso) return { anios: 0, meses: 0, dias: 0 }
  let anios = 0
  while (aniversario(ingreso, anios + 1) <= fecha) anios++
  const base = aniversario(ingreso, anios)
  const b = aFecha(base), f = aFecha(fecha)
  let meses = (f.getFullYear() - b.getFullYear()) * 12 + f.getMonth() - b.getMonth()
  if (f.getDate() < b.getDate()) meses--
  const desdeMes = new Date(b.getFullYear(), b.getMonth() + meses, b.getDate())
  const dias = Math.round((f.getTime() - desdeMes.getTime()) / 86_400_000)
  return { anios, meses: Math.max(meses, 0), dias: Math.max(dias, 0) }
}

export const textoAntiguedad = (a: { anios: number; meses: number; dias: number }) =>
  [a.anios && `${a.anios} ${a.anios === 1 ? 'año' : 'años'}`, a.meses && `${a.meses} ${a.meses === 1 ? 'mes' : 'meses'}`, `${a.dias} ${a.dias === 1 ? 'día' : 'días'}`].filter(Boolean).join(', ')

/** Art. 190: 15 días hábiles al cumplir el primer año y uno más por cada año sucesivo, hasta 15 adicionales. */
export function diasVacacionesLegales(anio: number, p: ParametrosVacacionales): number {
  if (anio < 1) return 0
  return Math.min(p.diasBase + (anio - 1) * p.incrementoAnual, p.maximoVacaciones)
}

/**
 * Art. 192: mínimo 15 días de salario normal más un día por cada año de servicios, hasta 30.
 * «Igual que vacaciones» (habitual): 15 el primer año. «Literal»: 16 el primer año. Pendiente de validación.
 */
export function diasBonoLegales(anio: number, p: ParametrosVacacionales): number {
  if (anio < 1) return 0
  const extra = p.criterioBonoPrimerAnio === 'Literal' ? anio : anio - 1
  return Math.min(p.bonoBase + extra * p.bonoIncremento, p.maximoBono)
}

/** Condiciones de compensación vigentes en una fecha (la más reciente con vigencia igual o anterior). */
export function condicionesEn(c: Compensacion | undefined, fecha: string): CondicionesCompensacion | null {
  return [...(c?.condiciones ?? [])].filter((x) => x.vigenteDesde <= fecha).sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde) || b.registradoEn.localeCompare(a.registradoEn))[0] ?? null
}

export interface PeriodoCausado {
  numero: number
  desde: string
  hasta: string
  causadoEl: string
  /** Art. 200: hasta 3 meses desde que nace el derecho, salvo acumulación o postergación (art. 199). */
  limite: string
  postergado: boolean
  derecho: number
  disfrutados: number
  programados: number
  comprometidos: number
  pendientes: number
  disponibles: number
  alertas: string[]
}

const sumarMeses = (fecha: string, meses: number) => {
  const d = aFecha(fecha)
  const ultimo = new Date(d.getFullYear(), d.getMonth() + meses + 1, 0).getDate()
  return aISO(new Date(d.getFullYear(), d.getMonth() + meses, Math.min(d.getDate(), ultimo)))
}

export interface Saldos {
  periodos: PeriodoCausado[]
  causados: number
  disfrutados: number
  programados: number
  comprometidos: number
  disponibles: number
  /** Días usados o solicitados que no tienen período causado (disfrute anticipado). */
  anticipados: number
  alertas: string[]
}

/**
 * Períodos anuales causados y su saldo. Cada día de una solicitud se imputa una sola vez,
 * al período más antiguo con saldo: así no hay duplicidades.
 */
export function saldosVacacionales(e: Pick<Empleado, 'id' | 'ingreso'>, solicitudes: Solicitud[], postergaciones: Postergacion[], c: Compensacion | undefined,
  p: ParametrosVacacionales, cal: CalendarioLaboral, hoy: string): Saldos {
  const anios = antiguedad(e.ingreso, hoy).anios
  const periodos: PeriodoCausado[] = Array.from({ length: anios }, (_, i) => {
    const numero = i + 1
    const causadoEl = aniversario(e.ingreso, numero)
    const cond = condicionesEn(c, causadoEl)
    const derecho = diasVacacionesLegales(numero, p) + p.diasAdicionalesEmpresa + (cond?.diasAdicionalesVacaciones ?? 0)
    const postergado = postergaciones.some((x) => x.empleadoId === e.id && x.periodo === numero)
    // Si se posterga para acumular, puede disfrutarse junto con el período siguiente.
    const limite = sumarMeses(postergado ? aniversario(e.ingreso, numero + 1) : causadoEl, p.plazoMeses)
    return { numero, desde: aniversario(e.ingreso, i), hasta: sumarDias(causadoEl, -1), causadoEl, limite, postergado, derecho, disfrutados: 0, programados: 0, comprometidos: 0, pendientes: derecho, disponibles: derecho, alertas: [] }
  })
  let anticipados = 0
  const vacaciones = solicitudes.filter((s) => s.empleadoId === e.id && s.tipo === 'Vacaciones' && s.estado !== 'Rechazada')
    .sort((a, b) => a.desde.localeCompare(b.desde))
  for (const s of vacaciones) {
    let dias = diasHabiles(s.desde, s.hasta, cal)
    const campo = s.estado === 'Pendiente' ? 'comprometidos' : s.hasta < hoy ? 'disfrutados' : 'programados'
    for (const per of periodos) {
      if (!dias) break
      const usa = Math.min(per.disponibles, dias)
      per[campo] += usa
      per.disponibles -= usa
      if (campo !== 'comprometidos') per.pendientes -= usa
      dias -= usa
    }
    anticipados += dias
  }
  const alertas: string[] = []
  for (const per of periodos) {
    if (per.pendientes > 0 && hoy > per.limite) per.alertas.push(`Plazo de disfrute vencido el ${per.limite} (art. 200).`)
    else if (per.pendientes > 0 && sumarDias(hoy, 30) >= per.limite) per.alertas.push(`El plazo de disfrute vence el ${per.limite} (art. 200).`)
    alertas.push(...per.alertas.map((a) => `Período ${per.numero}: ${a}`))
  }
  const acumulados = periodos.filter((x) => x.pendientes > 0).length
  if (acumulados > p.maximoAcumulados) alertas.push(`Hay ${acumulados} períodos con días pendientes: la ley admite acumular hasta ${p.maximoAcumulados} (art. 199).`)
  if (anticipados > 0) alertas.push(`${anticipados} días solicitados o disfrutados sin período causado: disfrute anticipado, sujeto a acuerdo y a validación legal (art. 190).`)
  const suma = (k: 'derecho' | 'disfrutados' | 'programados' | 'comprometidos' | 'disponibles') => periodos.reduce((n, x) => n + x[k], 0)
  return { periodos, causados: suma('derecho'), disfrutados: suma('disfrutados'), programados: suma('programados'), comprometidos: suma('comprometidos'), disponibles: suma('disponibles'), anticipados, alertas }
}

/* ---------- Fechas del disfrute ---------- */

/** Fin del disfrute, fecha de reintegro y días remunerables según el calendario laboral. */
export function fechasDisfrute(inicio: string, dias: number, cal: CalendarioLaboral, p: Pick<ParametrosVacacionales, 'remunerarDescansos'>) {
  let desde = inicio
  for (let g = 0; !esLaborable(desde, cal) && g < 30; g++) desde = sumarDias(desde, 1)
  const fin = finDePeriodo(desde, dias, cal)
  let reintegro = sumarDias(fin, 1)
  for (let g = 0; !esLaborable(reintegro, cal) && g < 30; g++) reintegro = sumarDias(reintegro, 1)
  // Se cuentan los días no laborables desde el inicio hasta el día anterior al reintegro.
  const ausencia = fechasEntre(desde, sumarDias(reintegro, -1)).filter((f) => !esLaborable(f, cal))
  const feriados = ausencia.filter((f) => feriadoEn(f, cal)).length
  const descansos = ausencia.length - feriados
  return { inicio: desde, dias, fin, reintegro, descansos, feriados, remunerables: p.remunerarDescansos ? dias + descansos + feriados : dias }
}

/* ---------- Salario base (art. 121) ---------- */

const mesAnterior = (mes: string, n = 1) => {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 1 - n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Salario normal del mes según el último registro (las correcciones posteriores prevalecen). */
const salarioDelMes = (c: Compensacion | undefined, mes: string) =>
  [...(c?.salarios ?? [])].filter((s) => s.mes === mes).sort((a, b) => b.registradoEn.localeCompare(a.registradoEn))[0]?.monto

/**
 * Art. 121: salario normal del mes efectivo de labores inmediatamente anterior al disfrute.
 * Comisión, unidad de obra, pieza o destajo: promedio de los tres meses inmediatamente anteriores.
 */
export function salarioBase(c: Compensacion | undefined, cond: CondicionesCompensacion, inicio: string) {
  const mesInicio = inicio.slice(0, 7)
  const variable = (MODALIDADES_VARIABLES as readonly string[]).includes(cond.modalidad)
  const meses = Array.from({ length: variable ? MESES_PROMEDIO_VARIABLE : 1 }, (_, i) => mesAnterior(mesInicio, i + 1)).reverse()
  const datos = meses.map((mes) => ({ mes, monto: salarioDelMes(c, mes) }))
  const faltan = datos.filter((x) => x.monto === undefined).map((x) => x.mes)
  if (faltan.length) return { faltan, variable }
  const montos = datos as { mes: string; monto: number }[]
  const mensual = r2(montos.reduce((s, x) => s + x.monto, 0) / montos.length)
  return {
    faltan: [] as string[], variable, meses: montos, mensual,
    metodo: variable ? `Promedio del salario normal de los ${MESES_PROMEDIO_VARIABLE} meses anteriores al disfrute (art. 121, salario ${cond.modalidad.toLowerCase()})` : 'Salario normal del mes efectivo de labores anterior al disfrute (art. 121)',
  }
}

/* ---------- Cálculo ---------- */

export const PENDIENTES_VALIDACION = [
  'Cómputo de los «días hábiles» de disfrute según el calendario laboral de la empresa (arts. 173, 184 y 190).',
  'Remuneración de los descansos y feriados comprendidos en el disfrute, contados hasta el día anterior al reintegro (arts. 119 y 194).',
  'Salario diario igual al salario normal mensual dividido entre 30.',
  'Criterio del bono vacacional en el primer año de servicio (art. 192).',
  'Feriados de la Ley de Fiestas Nacionales precargados como referencia (art. 184, literal c).',
  'El beneficio de alimentación se rige por su ley especial y no forma parte del salario normal (arts. 105 y 190).',
]

export interface ContextoVacacional {
  empleado: Pick<Empleado, 'id' | 'ingreso' | 'nombre'>
  compensacion: Compensacion | undefined
  parametros: ParametrosVacacionales
  calendario: CalendarioLaboral
  tasas: Tasa[]
  hoy: string
  /** Otras fracciones del mismo período que ya incluyen el bono vacacional. */
  bonoYaIncluido: boolean
}

/**
 * Estimación referencial de un disfrute. No inventa montos: si falta un dato indispensable,
 * el estado es «Pendiente de información». El bono vacacional se paga una vez por período.
 */
export function calcularVacaciones(entrada: Pick<EntradaVacacional, 'periodo' | 'inicio' | 'dias' | 'incluyeBono'>, ctx: ContextoVacacional): CalculoVacacional {
  const { empleado: e, parametros: p, calendario: cal } = ctx
  const faltantes: string[] = []
  const advertencias: string[] = []
  const pendientesValidacion = [...PENDIENTES_VALIDACION]
  const formula: string[] = []
  const ant = antiguedad(e.ingreso, entrada.inicio > ctx.hoy ? entrada.inicio : ctx.hoy)
  const numero = entrada.periodo
  const causadoEl = numero >= 1 ? aniversario(e.ingreso, numero) : ''
  const periodo = numero >= 1 ? { numero, desde: aniversario(e.ingreso, numero - 1), hasta: sumarDias(causadoEl, -1), causadoEl } : null
  if (!periodo) faltantes.push('Indica el período (año de servicio) que se disfruta.')
  else if (causadoEl > entrada.inicio) advertencias.push(`El período ${numero} se causa el ${causadoEl}: disfrutarlo antes sería un disfrute anticipado, sujeto a acuerdo y a validación legal (art. 190).`)

  const cond = condicionesEn(ctx.compensacion, entrada.inicio)
  if (!cond) faltantes.push('No hay condiciones de compensación vigentes para la fecha del disfrute.')
  const vacLeg = diasVacacionesLegales(numero, p)
  const vacAd = p.diasAdicionalesEmpresa + (cond?.diasAdicionalesVacaciones ?? 0)
  const bonoLeg = diasBonoLegales(numero, p)
  const bonoAd = p.bonoAdicionalEmpresa + (cond?.diasAdicionalesBono ?? 0)
  const dias = { vacacionesLegales: vacLeg, vacacionesAdicionales: vacAd, vacaciones: vacLeg + vacAd, bonoLegal: bonoLeg, bonoAdicional: bonoAd, bono: bonoLeg + bonoAd }
  if (periodo) formula.push(`Período ${numero}: ${vacLeg} días hábiles de vacaciones (art. 190: ${p.diasBase} + ${numero - 1} × ${p.incrementoAnual}, máximo ${p.maximoVacaciones})${vacAd ? ` + ${vacAd} contractuales` : ''} = ${dias.vacaciones}.`)
  if (periodo) formula.push(`Bono vacacional: ${bonoLeg} días de salario normal (art. 192, criterio «${p.criterioBonoPrimerAnio.toLowerCase()}», máximo ${p.maximoBono})${bonoAd ? ` + ${bonoAd} contractuales` : ''} = ${dias.bono}.`)

  if (!Number.isInteger(entrada.dias) || entrada.dias < 1) faltantes.push('Indica cuántos días hábiles se disfrutan.')
  else if (entrada.dias > dias.vacaciones) faltantes.push(`El período ${numero} da derecho a ${dias.vacaciones} días hábiles; se pidieron ${entrada.dias}.`)
  if (entrada.dias < dias.vacaciones && entrada.dias >= 1) {
    advertencias.push('Disfrute fraccionado durante la relación laboral: la ley exige el disfrute efectivo (art. 197) y no regula expresamente la división en varios tramos. Queda pendiente de validación jurídica; no es la «fracción» del art. 196, que solo aplica al terminar la relación.')
    pendientesValidacion.push('Fraccionamiento del disfrute durante una relación laboral activa (arts. 197 y 200).')
  }
  const disfrute = /^\d{4}-\d{2}-\d{2}$/.test(entrada.inicio) && entrada.dias >= 1 ? fechasDisfrute(entrada.inicio, entrada.dias, cal, p) : null
  if (!disfrute) faltantes.push('Indica la fecha de inicio del disfrute.')
  else formula.push(`Disfrute: del ${disfrute.inicio} al ${disfrute.fin} (${disfrute.dias} días hábiles), reintegro el ${disfrute.reintegro}. Días remunerables: ${disfrute.dias} hábiles + ${disfrute.descansos} de descanso + ${disfrute.feriados} feriados = ${disfrute.remunerables}.`)

  let salario: CalculoVacacional['salario'] = null
  if (cond && disfrute) {
    const base = salarioBase(ctx.compensacion, cond, disfrute.inicio)
    if (base.faltan.length) faltantes.push(`Falta el salario normal de ${base.faltan.join(', ')} (${base.variable ? 'promedio de 3 meses, art. 121' : 'mes anterior al disfrute, art. 121'}).`)
    else {
      salario = { modalidad: cond.modalidad, metodo: base.metodo!, meses: base.meses!, mensual: base.mensual!, diario: r2(base.mensual! / p.divisorDiario) }
      formula.push(`Salario normal de referencia: ${num(salario.mensual)} ${cond.moneda} (${salario.metodo}). Salario diario: ${num(salario.mensual)} ÷ ${p.divisorDiario} = ${num(salario.diario)} ${cond.moneda}.`)
    }
  }

  const conceptos: ConceptoVacacional[] = []
  let total: number | null = null
  let costoAdicional: number | null = null
  if (!faltantes.length && salario && disfrute && cond) {
    const vac = r2(salario.diario * disfrute.remunerables)
    conceptos.push({ concepto: 'Remuneración de los días de vacaciones', monto: vac, base: `${num(salario.diario)} × ${disfrute.remunerables} días remunerables (arts. 190 y 194). Sustituye el salario ordinario de esos días: no es un pago adicional.`, costoAdicional: false })
    const bono = entrada.incluyeBono && !ctx.bonoYaIncluido ? r2(salario.diario * dias.bono) : 0
    conceptos.push({
      concepto: 'Bono vacacional', monto: bono,
      base: bono ? `${num(salario.diario)} × ${dias.bono} días (art. 192${dias.bonoAdicional ? ', incluye días contractuales' : ''}). Tiene carácter salarial.` : 'Ya se incluyó en otra fracción de este período: se paga una sola vez (art. 192).',
      costoAdicional: true,
    })
    if (cond.comidaAlojamientoMensual) {
      const valor = r2((cond.comidaAlojamientoMensual / p.divisorDiario) * disfrute.remunerables)
      conceptos.push({ concepto: 'Comida o alojamiento', monto: valor, base: `Valor mensual ${num(cond.comidaAlojamientoMensual)} ÷ ${p.divisorDiario} × ${disfrute.remunerables} días (art. 193). Valor fijado por acuerdo de las partes: pendiente de validación.`, costoAdicional: false })
      pendientesValidacion.push('Valor de la comida o el alojamiento durante las vacaciones (art. 193).')
    }
    total = r2(conceptos.reduce((s, c) => s + (c.monto ?? 0), 0))
    costoAdicional = r2(conceptos.filter((c) => c.costoAdicional).reduce((s, c) => s + (c.monto ?? 0), 0))
    formula.push(`Total estimado: ${conceptos.map((c) => `${c.concepto.toLowerCase()} ${num(c.monto ?? 0)}`).join(' + ')} = ${num(total)} ${cond.moneda}.`)
    formula.push(`Costo adicional para la empresa (no sustituye salario ordinario): ${num(costoAdicional)} ${cond.moneda}.`)
  }
  const alimentacion = cond?.alimentacionMensual
    ? `Se mantiene durante las vacaciones (art. 190), según su ley especial (monto mensual registrado: ${num(cond.alimentacionMensual)} ${cond.moneda}). No forma parte del salario normal (art. 105) y no se suma a este total.`
    : 'Se mantiene durante las vacaciones (art. 190), según su ley especial. Sin monto registrado: no se suma a este total.'
  const tasa = tasaVigente(ctx.tasas, ctx.hoy)
  const conv = total !== null && cond ? convertir(total, cond.moneda, tasa) : { usd: null, bs: null }
  if (total !== null) formula.push(tasa ? `Tasa de referencia ${num(tasa.valor)} Bs./USD vigente desde el ${tasa.fecha} (${tasa.fuente}): conversión presupuestaria, no una liquidación validada.` : 'Sin tasa BCV registrada para la fecha del cálculo: no se muestra la conversión.')
  return {
    estado: faltantes.length ? 'Pendiente de información' : 'Calculado', faltantes, pendientesValidacion, advertencias,
    antiguedad: ant, periodo, dias, disfrute, salario, moneda: cond?.moneda ?? 'Bs.', conceptos, total, costoAdicional,
    totalUsd: conv.usd, totalBs: conv.bs, alimentacion, formula,
  }
}

/** Siguiente período con días pendientes; si no hay, el próximo por causarse. */
export function periodoSugerido(s: Saldos, e: Pick<Empleado, 'ingreso'>, hoy: string): number {
  return s.periodos.find((x) => x.pendientes > 0)?.numero ?? antiguedad(e.ingreso, hoy).anios + 1
}

export const calendarioDe = (c: Configuracion): CalendarioLaboral => ({ diasLaborables: c.diasLaborables, feriados: c.feriados })
