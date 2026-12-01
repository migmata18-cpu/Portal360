import { describe, expect, it } from 'vitest'
import type { Compensacion, CondicionesCompensacion, ParametrosVacacionales, Solicitud, Tasa } from '@/tipos'
import {
  aniversario, antiguedad, calcularVacaciones, diasBonoLegales, diasVacacionesLegales, fechasDisfrute, MINIMOS_LEGALES, saldosVacacionales,
  salarioBase, validarParametros, type ContextoVacacional,
} from './vacaciones'

const P: ParametrosVacacionales = structuredClone(MINIMOS_LEGALES)
const LV = { diasLaborables: [1, 2, 3, 4, 5], feriados: [] }
const cond = (c: Partial<CondicionesCompensacion> = {}): CondicionesCompensacion => ({
  vigenteDesde: '2020-01-01', modalidad: 'Salario fijo mensual', moneda: 'Bs.', diasAdicionalesVacaciones: 0, diasAdicionalesBono: 0, convenio: '',
  alimentacionMensual: null, comidaAlojamientoMensual: null, registradoPor: 'e1', registradoEn: '2020-01-01T00:00:00Z', ...c,
})
const comp = (salarios: [string, number][], c: Partial<CondicionesCompensacion> = {}): Compensacion => ({
  empleadoId: 'x', condiciones: [cond(c)], ajustesSaldo: [], salarios: salarios.map(([mes, monto]) => ({ mes, monto, registradoPor: 'e1', registradoEn: '2026-01-01T00:00:00Z', nota: '' })),
})
const ctx = (c: Compensacion | undefined, extra: Partial<ContextoVacacional> = {}): ContextoVacacional => ({
  empleado: { id: 'x', ingreso: '2025-03-02', nombre: 'Prueba' }, compensacion: c, parametros: P, calendario: LV, tasas: [], hoy: '2026-03-10', bonoYaIncluido: false, ...extra,
})
// Lunes 16 de marzo de 2026.
const entrada = { periodo: 1, inicio: '2026-03-16', dias: 15, incluyeBono: true }
const tasa = (valor: number, fecha: string): Tasa => ({ id: fecha, valor, fecha, fuente: 'Registro manual de prueba', registradaPor: 'e1', registradaEn: `${fecha}T12:00:00Z` })

describe('antigüedad y aniversarios', () => {
  it('cuenta años, meses y días completos', () => {
    expect(antiguedad('2020-05-15', '2026-05-14')).toEqual({ anios: 5, meses: 11, dias: 29 })
    expect(antiguedad('2020-05-15', '2026-05-15')).toEqual({ anios: 6, meses: 0, dias: 0 })
    expect(antiguedad('2026-05-15', '2026-05-10')).toEqual({ anios: 0, meses: 0, dias: 0 })
  })

  it('un ingreso el 29 de febrero cumple años el 28 en años no bisiestos', () => {
    expect(aniversario('2024-02-29', 1)).toBe('2025-02-28')
    expect(aniversario('2024-02-29', 4)).toBe('2028-02-29')
    expect(antiguedad('2024-02-29', '2025-02-28').anios).toBe(1)
  })
})

describe('días de vacaciones y de bono (arts. 190 y 192)', () => {
  it('vacaciones: 15 el primer año, uno más por año, hasta 30', () => {
    expect([0, 1, 2, 5, 15, 16, 17, 30].map((a) => diasVacacionesLegales(a, P))).toEqual([0, 15, 16, 19, 29, 30, 30, 30])
  })

  it('bono: 15 días más uno por año hasta 30, con el criterio del primer año configurable', () => {
    expect([1, 2, 16, 20].map((a) => diasBonoLegales(a, P))).toEqual([15, 16, 30, 30])
    const literal = { ...P, criterioBonoPrimerAnio: 'Literal' as const }
    expect([1, 2, 15, 16].map((a) => diasBonoLegales(a, literal))).toEqual([16, 17, 30, 30])
  })

  it('los parámetros pueden mejorar la ley, nunca reducirla', () => {
    expect(validarParametros(P)).toEqual([])
    expect(validarParametros({ ...P, diasBase: 18, maximoVacaciones: 35, bonoBase: 20, diasAdicionalesEmpresa: 3 })).toEqual([])
    const errores = validarParametros({ ...P, diasBase: 14, incrementoAnual: 0, maximoVacaciones: 25, bonoBase: 10, maximoBono: 20, divisorDiario: 31, plazoMeses: 6, maximoAcumulados: 3, diasAdicionalesEmpresa: -1 }).join(' ')
    for (const t of [/menos de 15/, /incremento anual de vacaciones/, /máximo de vacaciones/, /bono vacacional no puede ser menor de 15/, /máximo del bono/, /divisor/, /3 meses/, /dos períodos/, /negativos/]) expect(errores).toMatch(t)
    expect(validarParametros({ ...P, remunerarDescansos: false }).join(' ')).toMatch(/descansos y feriados/)
  })
})

describe('calendario del disfrute', () => {
  it('cuenta días hábiles y calcula fin, reintegro y días remunerables', () => {
    const f = fechasDisfrute('2026-03-16', 15, LV, P)
    // 3 semanas laborales: termina el viernes 3 de abril y se reintegra el lunes 6.
    expect(f).toMatchObject({ inicio: '2026-03-16', fin: '2026-04-03', reintegro: '2026-04-06', descansos: 6, feriados: 0, remunerables: 21 })
  })

  it('los feriados no consumen días hábiles y se remuneran aparte', () => {
    const conFeriado = { ...LV, feriados: [{ fecha: '2026-03-19', nombre: 'Feriado de prueba', origen: 'Empresa' as const }] }
    expect(fechasDisfrute('2026-03-16', 15, conFeriado, P)).toMatchObject({ fin: '2026-04-06', reintegro: '2026-04-07', feriados: 1, descansos: 6, remunerables: 22 })
  })

  it('si empieza en día de descanso, el disfrute arranca el siguiente día hábil', () => {
    expect(fechasDisfrute('2026-03-14', 1, LV, P)).toMatchObject({ inicio: '2026-03-16', fin: '2026-03-16', reintegro: '2026-03-17', remunerables: 1 })
  })
})

describe('salario base (art. 121)', () => {
  it('salario fijo: el mes efectivo de labores anterior al disfrute', () => {
    expect(salarioBase(comp([['2026-02', 9000], ['2026-01', 8000]]), cond(), '2026-03-16')).toMatchObject({ mensual: 9000, meses: [{ mes: '2026-02', monto: 9000 }] })
  })

  it('comisión, unidad de obra, pieza o destajo: promedio de los 3 meses anteriores', () => {
    const c = comp([['2026-02', 11000], ['2026-01', 9500], ['2025-12', 12500], ['2025-11', 1]], { modalidad: 'Comisión' })
    expect(salarioBase(c, cond({ modalidad: 'Comisión' }), '2026-03-16')).toMatchObject({ mensual: 11000, variable: true })
    expect(salarioBase(comp([['2026-02', 11000]]), cond({ modalidad: 'Destajo' }), '2026-03-16').faltan).toEqual(['2025-12', '2026-01'])
  })

  it('una corrección posterior del mismo mes prevalece sobre el registro anterior', () => {
    const c = comp([['2026-02', 9000]])
    c.salarios.push({ mes: '2026-02', monto: 9300, registradoPor: 'e1', registradoEn: '2026-03-01T00:00:00Z', nota: 'Corrección' })
    expect(salarioBase(c, cond(), '2026-03-16')).toMatchObject({ mensual: 9300 })
  })
})

describe('cálculo vacacional', () => {
  it('desglosa salario, días, remuneración y bono por separado', () => {
    const r = calcularVacaciones(entrada, ctx(comp([['2026-02', 9000]])))
    expect(r.estado).toBe('Calculado')
    expect(r.salario).toMatchObject({ mensual: 9000, diario: 300 })
    expect(r.dias).toMatchObject({ vacaciones: 15, bono: 15 })
    expect(r.disfrute).toMatchObject({ remunerables: 21, reintegro: '2026-04-06' })
    expect(r.conceptos.map((c) => [c.concepto, c.monto, c.costoAdicional])).toEqual([
      ['Remuneración de los días de vacaciones', 6300, false],
      ['Bono vacacional', 4500, true],
    ])
    // La remuneración sustituye el salario ordinario: el costo adicional es solo el bono.
    expect(r).toMatchObject({ total: 10800, costoAdicional: 4500 })
    expect(r.pendientesValidacion.length).toBeGreaterThan(4)
  })

  it('con información incompleta no inventa montos', () => {
    const sinSalario = calcularVacaciones(entrada, ctx(comp([])))
    expect(sinSalario).toMatchObject({ estado: 'Pendiente de información', total: null, conceptos: [] })
    expect(sinSalario.faltantes.join(' ')).toMatch(/Falta el salario normal de 2026-02/)
    expect(calcularVacaciones(entrada, ctx(undefined)).faltantes.join(' ')).toMatch(/condiciones de compensación/)
    expect(calcularVacaciones({ ...entrada, dias: 0 }, ctx(comp([['2026-02', 9000]]))).estado).toBe('Pendiente de información')
    expect(calcularVacaciones({ ...entrada, dias: 16 }, ctx(comp([['2026-02', 9000]]))).faltantes.join(' ')).toMatch(/derecho a 15/)
  })

  it('suma los beneficios contractuales sin tocar los mínimos legales', () => {
    const r = calcularVacaciones({ ...entrada, dias: 17 }, ctx(comp([['2026-02', 9000]], { diasAdicionalesVacaciones: 2, diasAdicionalesBono: 5 })))
    expect(r.dias).toEqual({ vacacionesLegales: 15, vacacionesAdicionales: 2, vacaciones: 17, bonoLegal: 15, bonoAdicional: 5, bono: 20 })
    expect(r.conceptos.find((c) => c.concepto === 'Bono vacacional')?.monto).toBe(6000)
    const empresa = calcularVacaciones(entrada, ctx(comp([['2026-02', 9000]]), { parametros: { ...P, bonoAdicionalEmpresa: 3 } }))
    expect(empresa.dias.bono).toBe(18)
  })

  it('el bono vacacional se paga una sola vez por período', () => {
    const base = ctx(comp([['2026-02', 9000]]))
    const segunda = calcularVacaciones({ ...entrada, dias: 5 }, { ...base, bonoYaIncluido: true })
    expect(segunda.conceptos.find((c) => c.concepto === 'Bono vacacional')).toMatchObject({ monto: 0, base: expect.stringMatching(/una sola vez/) })
    expect(calcularVacaciones({ ...entrada, dias: 5, incluyeBono: false }, base).costoAdicional).toBe(0)
  })

  it('el disfrute por tramos queda pendiente de validación y no se confunde con el art. 196', () => {
    const r = calcularVacaciones({ ...entrada, dias: 10 }, ctx(comp([['2026-02', 9000]])))
    expect(r.advertencias.join(' ')).toMatch(/pendiente de validación jurídica/)
    expect(r.advertencias.join(' ')).toMatch(/art\. 196/)
    expect(r.pendientesValidacion.join(' ')).toMatch(/Fraccionamiento/)
  })

  it('advierte el disfrute anticipado de un período no causado', () => {
    const r = calcularVacaciones({ ...entrada, periodo: 2 }, ctx(comp([['2026-02', 9000]])))
    expect(r.advertencias.join(' ')).toMatch(/se causa el 2027-03-02: disfrutarlo antes sería un disfrute anticipado/)
  })

  it('salario variable usa el promedio y la comida o alojamiento se valora aparte', () => {
    const c = comp([['2026-02', 11000], ['2026-01', 9500], ['2025-12', 12500]], { modalidad: 'Comisión', comidaAlojamientoMensual: 1200 })
    const r = calcularVacaciones(entrada, ctx(c))
    expect(r.salario).toMatchObject({ mensual: 11000, diario: 366.67 })
    expect(r.conceptos.find((x) => x.concepto === 'Comida o alojamiento')).toMatchObject({ monto: 840, costoAdicional: false })
    expect(r.pendientesValidacion.join(' ')).toMatch(/art\. 193/)
  })

  it('la alimentación se informa pero no se suma al total', () => {
    const r = calcularVacaciones(entrada, ctx(comp([['2026-02', 9000]], { alimentacionMensual: 1500 })))
    expect(r.alimentacion).toMatch(/no se suma a este total/)
    expect(r.total).toBe(10800)
  })
})

describe('tasa BCV', () => {
  it('sin tasa no hay conversión; con tasa vigente sí; nunca usa una tasa futura', () => {
    const c = comp([['2026-02', 9000]])
    expect(calcularVacaciones(entrada, ctx(c))).toMatchObject({ totalBs: 10800, totalUsd: null })
    const conTasas = calcularVacaciones(entrada, ctx(c, { tasas: [tasa(40, '2026-03-01'), tasa(60, '2026-03-20')] }))
    expect(conTasas.totalUsd).toBe(270)
    expect(conTasas.formula.join(' ')).toMatch(/40 Bs\.\/USD vigente desde el 2026-03-01/)
    expect(conTasas.formula.join(' ')).toMatch(/no una liquidación validada/)
  })
})

describe('períodos causados y saldos', () => {
  const sol = (id: string, desde: string, hasta: string, estado: Solicitud['estado']): Solicitud => ({ id, empleadoId: 'x', tipo: 'Vacaciones', desde, hasta, motivo: 'Prueba', estado, creada: desde, urgente: false, historial: [] })
  const e = { id: 'x', ingreso: '2022-03-02' }

  it('identifica cada período anual causado y su derecho', () => {
    const s = saldosVacacionales(e, [], [], undefined, P, LV, '2026-03-10')
    expect(s.periodos.map((p) => [p.numero, p.causadoEl, p.derecho])).toEqual([[1, '2023-03-02', 15], [2, '2024-03-02', 16], [3, '2025-03-02', 17], [4, '2026-03-02', 18]])
    expect(s.causados).toBe(66)
  })

  it('imputa cada día una sola vez, del período más antiguo al más reciente', () => {
    const s = saldosVacacionales(e, [
      sol('a', '2023-04-03', '2023-04-21', 'Aprobada'), // 15 hábiles: período 1
      sol('b', '2024-04-01', '2024-04-05', 'Aprobada'), // 5: período 2
      sol('c', '2026-04-06', '2026-04-10', 'Aprobada'), // 5 futuros: programados
      sol('d', '2026-05-04', '2026-05-08', 'Pendiente'), // 5 pendientes: comprometidos
      sol('r', '2026-06-01', '2026-06-05', 'Rechazada'),
    ], [], undefined, P, LV, '2026-03-10')
    expect(s.periodos.map((p) => [p.disfrutados, p.programados, p.comprometidos, p.disponibles])).toEqual([[15, 0, 0, 0], [5, 5, 5, 1], [0, 0, 0, 17], [0, 0, 0, 18]])
    expect([s.disfrutados, s.programados, s.comprometidos, s.disponibles]).toEqual([20, 5, 5, 36])
  })

  it('alerta plazos vencidos, acumulación excesiva y disfrute anticipado', () => {
    const s = saldosVacacionales(e, [], [], undefined, P, LV, '2026-07-10')
    expect(s.alertas.join(' ')).toMatch(/Período 1: Plazo de disfrute vencido el 2023-06-02 \(art\. 200\)/)
    expect(s.alertas.join(' ')).toMatch(/la ley admite acumular hasta 2/)
    const nuevo = saldosVacacionales({ id: 'x', ingreso: '2026-01-05' }, [sol('a', '2026-03-02', '2026-03-06', 'Aprobada')], [], undefined, P, LV, '2026-03-10')
    expect(nuevo.anticipados).toBe(5)
    expect(nuevo.alertas.join(' ')).toMatch(/disfrute anticipado/)
  })

  it('una postergación a solicitud del trabajador amplía el plazo hasta el período siguiente', () => {
    const post = [{ id: 'p', empleadoId: 'x', periodo: 4, motivo: 'Acumulación (art. 199)' as const, justificacion: 'Viaje', solicitadaPorTrabajador: true, fecha: '', registradaPor: 'e1' }]
    const s = saldosVacacionales(e, [], post, undefined, P, LV, '2026-07-10')
    expect(s.periodos[3]).toMatchObject({ postergado: true, limite: '2027-06-02' })
    expect(s.periodos[3].alertas).toEqual([])
  })

  it('suma los días adicionales del convenio al derecho de cada período', () => {
    const c = comp([], { diasAdicionalesVacaciones: 2 })
    expect(saldosVacacionales(e, [], [], c, P, LV, '2026-03-10').periodos[0].derecho).toBe(17)
  })
})
