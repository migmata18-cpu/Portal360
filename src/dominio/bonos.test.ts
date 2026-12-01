import { describe, expect, it } from 'vitest'
import { crearDatosDemo } from '@/datos/demo'
import type { Datos, Empleado, Incidencia, PlanBono, Tasa } from '@/tipos'
import { desdeHoy, hoy } from '@/utilidades/fechas'
import {
  calcularBono, contextoDe, convertir, periodoRelativo, periodosDe, copiaPlan, errorSeparacion, planAplica, reconocimientosDe, redondear, sumaPesosPlan, tasaVigente,
  transicionBono, usosDe, validarPlanBono, validarTasa,
} from './bonos'
import { datosVisibles } from './permisos'

const datos = crearDatosDemo()
const planes = datos.planes
const plan = (id: string) => planes.find((p) => p.id === id)!
const persona = (id: string) => datos.empleados.find((e) => e.id === id)!
const ciclo = (id: string) => datos.ciclos.find((c) => c.id === id)!
/** Período del plan que contiene el cierre del ciclo indicado: así las pruebas no dependen de la fecha de hoy. */
const periodo = (p: PlanBono, cicloId: string) => periodoRelativo(p, ciclo(cicloId).cierre, 0)!
const calc = (planId: string | PlanBono, empleadoId: string, cicloId: string, modo: 'Estimación' | 'Definitivo' = 'Definitivo', d: Datos = datos) => {
  const p = typeof planId === 'string' ? plan(planId) : planId
  return calcularBono(copiaPlan(p), contextoDe(d, persona(empleadoId), periodo(p, cicloId), p.id, hoy()), modo)
}
const tasa = (valor: number, fecha = desdeHoy(-1)): Tasa => ({ id: 't', fecha, valor, fuente: 'Prueba', registradaPor: 'e1', registradaEn: `${fecha}T12:00:00Z` })

describe('planes de bonos', () => {
  it('los planes activos de ejemplo son válidos y suman 100 %', () => {
    const activos = planes.filter((p) => p.estado === 'Activa')
    expect(activos).toHaveLength(6)
    for (const p of activos) {
      expect(validarPlanBono(p)).toEqual([])
      expect(sumaPesosPlan(p)).toBe(100)
    }
    expect(new Set(activos.map((p) => p.modalidad))).toEqual(new Set(['Proporcional', 'Monto fijo', 'Escala']))
  })

  it('exige ponderaciones de 100 %, variables únicas y montos válidos', () => {
    const p = plan('pb-combinado')
    const errores = validarPlanBono({ ...p, variables: [...p.variables.slice(0, 3), { ...p.variables[0], id: 'x', peso: 5 }] }).join(' ')
    expect(errores).toMatch(/ahora suman 90 %/)
    expect(errores).toMatch(/no puede repetirse/)
    for (const montoMaximo of [0, -10, Number.NaN, 5_000_000]) expect(validarPlanBono({ ...p, montoMaximo }).join(' ')).toMatch(/monto máximo/)
    expect(validarPlanBono({ ...p, vigenciaHasta: '2000-01-01' }).join(' ')).toMatch(/vigencia/)
  })

  it('valida escalas, monto fijo y metas de reconocimientos', () => {
    expect(validarPlanBono({ ...plan('pb-desempeno'), escala: [{ desde: 90, porcentaje: 100 }, { desde: 90, porcentaje: 50 }] }).join(' ')).toMatch(/mismo cumplimiento/)
    expect(validarPlanBono({ ...plan('pb-desempeno'), escala: [{ desde: 90, porcentaje: 0 }] }).join(' ')).toMatch(/porcentaje mayor que 0/)
    expect(validarPlanBono({ ...plan('pb-reconocimientos'), metaFija: null }).join(' ')).toMatch(/Monto fijo/)
    const r = plan('pb-reconocimientos')
    expect(validarPlanBono({ ...r, variables: [{ ...r.variables[0], meta: 0 }] }).join(' ')).toMatch(/equivalen al 100 %/)
  })

  it('no admite condiciones sobre permisos, vacaciones ni datos sensibles', () => {
    const p = plan('pb-combinado')
    for (const descripcion of ['No haber tomado vacaciones en el trimestre', 'Sin reposos médicos', 'Sin licencia de maternidad'])
      expect(validarPlanBono({ ...p, condiciones: [...p.condiciones, { id: 'x', tipo: 'Condición específica', valor: null, descripcion }] }).join(' ')).toMatch(/datos sensibles/)
  })

  it('aplica según alcance, estado y vigencia', () => {
    const luis = persona('e2')
    expect(planAplica(plan('pb-tecnologia'), luis)).toBe(true)
    expect(planAplica(plan('pb-tecnologia'), persona('e3'))).toBe(false)
    expect(planAplica(plan('pb-2025'), luis)).toBe(false)
    expect(planAplica({ ...plan('pb-desempeno'), vigenciaHasta: desdeHoy(-500) }, luis, periodo(plan('pb-desempeno'), 'c-trimestre'))).toBe(false)
  })
})

describe('períodos según la periodicidad', () => {
  it('divide la vigencia del plan en períodos consecutivos y sin huecos', () => {
    const p = { periodicidad: 'Trimestral' as const, vigenciaDesde: '2026-01-01', vigenciaHasta: '2026-12-31' }
    expect(periodosDe(p).map((x) => [x.desde, x.hasta])).toEqual([['2026-01-01', '2026-03-31'], ['2026-04-01', '2026-06-30'], ['2026-07-01', '2026-09-30'], ['2026-10-01', '2026-12-31']])
    expect(periodosDe({ ...p, periodicidad: 'Mensual' })).toHaveLength(12)
    expect(periodosDe({ ...p, periodicidad: 'Semestral' }).map((x) => x.hasta)).toEqual(['2026-06-30', '2026-12-31'])
    expect(periodosDe({ ...p, periodicidad: 'Anual', vigenciaHasta: '2026-08-15' })).toEqual([expect.objectContaining({ desde: '2026-01-01', hasta: '2026-08-15' })])
  })

  it('ubica el período en curso y el anterior', () => {
    const p = { periodicidad: 'Trimestral' as const, vigenciaDesde: '2026-01-01', vigenciaHasta: '2026-12-31' }
    expect(periodoRelativo(p, '2026-05-10', 0)?.desde).toBe('2026-04-01')
    expect(periodoRelativo(p, '2026-05-10', -1)?.desde).toBe('2026-01-01')
    expect(periodoRelativo(p, '2026-02-10', -1)).toBeNull()
    expect(periodoRelativo(p, '2027-02-10', -1)?.desde).toBe('2026-10-01')
  })

  it('la evaluación cuenta en el período donde cierra su ciclo', () => {
    const mensual = { ...plan('pb-desempeno'), periodicidad: 'Mensual' as const }
    const sinCierre = periodoRelativo(mensual, ciclo('c-trimestre').inicio, 0)!
    const r = calcularBono(copiaPlan(mensual), contextoDe(datos, persona('e6'), sinCierre, mensual.id, hoy()), 'Definitivo')
    expect(r.variables[0].cumplimiento).toBeNull()
    expect(calc('pb-desempeno', 'e6', 'c-trimestre').variables[0].cumplimiento).toBe(98)
  })
})

describe('redondeo, tasas y moneda', () => {
  it('redondea según la política del plan y nunca da negativos', () => {
    expect(redondear(123.456, 'Centavo', 'Al más cercano')).toBe(123.46)
    expect(redondear(123.456, 'Centavo', 'Hacia abajo')).toBe(123.45)
    expect(redondear(123.5, 'Unidad', 'Hacia abajo')).toBe(123)
    expect(redondear(123.5, 'Unidad', 'Al más cercano')).toBe(124)
    expect(redondear(125, 'Decena', 'Hacia abajo')).toBe(120)
    expect(redondear(0.1 + 0.2, 'Centavo', 'Hacia abajo')).toBe(0.3)
    expect(redondear(-5, 'Unidad', 'Al más cercano')).toBe(0)
  })

  it('usa la tasa vigente registrada y nunca inventa una', () => {
    expect(tasaVigente([], hoy())).toBeNull()
    const vieja = tasa(36, desdeHoy(-10))
    const nueva = { ...tasa(40, desdeHoy(-2)), id: 'n' }
    const futura = { ...tasa(99, desdeHoy(3)), id: 'f' }
    expect(tasaVigente([vieja, futura, nueva], hoy())?.valor).toBe(40)
    expect(tasaVigente([vieja, nueva], desdeHoy(-5))?.valor).toBe(36)
    expect(validarTasa({ fecha: desdeHoy(1), valor: 40, fuente: 'BCV' }, hoy()).join(' ')).toMatch(/futura/)
    expect(validarTasa({ fecha: hoy(), valor: 0, fuente: 'Publicación BCV' }, hoy()).join(' ')).toMatch(/mayor que 0/)
    expect(validarTasa({ fecha: hoy(), valor: 40, fuente: '' }, hoy()).join(' ')).toMatch(/fuente/)
  })

  it('convierte en ambos sentidos solo si hay tasa', () => {
    expect(convertir(100, 'USD', null)).toEqual({ usd: 100, bs: null })
    expect(convertir(100, 'USD', tasa(36.5))).toEqual({ usd: 100, bs: 3650 })
    expect(convertir(3650, 'Bs.', tasa(36.5))).toEqual({ usd: 100, bs: 3650 })
    expect(convertir(3650, 'Bs.', null)).toEqual({ usd: null, bs: 3650 })
  })
})

describe('motor de cálculo', () => {
  it('calcula por escala y muestra la fórmula', () => {
    const jose = calc('pb-desempeno', 'e6', 'c-trimestre')
    expect(jose).toMatchObject({ estado: 'Elegible', provisional: false, cumplimiento: 98, porcentaje: 100, monto: 300, montoUsd: 300, montoBs: null })
    expect(jose.formula.join(' ')).toMatch(/desde 90 % de cumplimiento corresponde el 100 %/)
    expect(jose.formula.join(' ')).toMatch(/Sin tasa BCV registrada/)
    expect(calc('pb-desempeno', 'e4', 'c-trimestre')).toMatchObject({ cumplimiento: 78.7, porcentaje: 70, monto: 210 })
  })

  it('no usa evaluaciones incompletas como definitivas', () => {
    const camilaDef = calc('pb-desempeno', 'e3', 'c-mes')
    expect(camilaDef.estado).toBe('Pendiente de datos')
    expect(camilaDef.faltantes.join(' ')).toMatch(/aún no está validada|período aún no termina/)
    const camilaEst = calc('pb-desempeno', 'e3', 'c-mes', 'Estimación')
    expect(camilaEst).toMatchObject({ provisional: true, estado: 'No elegible', monto: 0 })
    expect(camilaEst.variables[0].detalle).toMatch(/provisional/)
    expect(calc('pb-desempeno', 'e2', 'c-mes', 'Estimación')).toMatchObject({ estado: 'Pendiente de datos', monto: null })
  })

  it('sin objetivos en el período la variable queda pendiente, no en cero', () => {
    const r = calc('pb-objetivos', 'e4', 'c-trimestre')
    expect(r.variables[0]).toMatchObject({ cumplimiento: null })
    expect(r.estado).toBe('Pendiente de datos')
    expect(r.monto).toBeNull()
  })

  it('calcula objetivos de forma proporcional con redondeo al centavo', () => {
    const r = calc('pb-objetivos', 'e2', 'c-mes', 'Estimación')
    // o1: 18 de 40 tickets = 45 %. o2 vence fuera del período.
    expect(r.variables[0]).toMatchObject({ cumplimiento: 45 })
    // Una condición obligatoria no cumplida anula el monto, aunque la variable tenga valor.
    expect(r.condiciones.find((c) => c.tipo === 'Objetivos cumplidos (%)')).toMatchObject({ estado: 'No cumple' })
    expect(r).toMatchObject({ estado: 'No elegible', monto: 0 })
    const sinCondiciones = calc({ ...plan('pb-objetivos'), condiciones: [] }, 'e2', 'c-mes', 'Estimación')
    expect(sinCondiciones.monto).toBe(67.5)
    expect(sinCondiciones.formula.join(' ')).toMatch(/150,00 USD × 45 % = 67,50 USD/)
    expect(calc({ ...plan('pb-objetivos'), condiciones: [], montoMaximo: 151, redondeo: 'Decena' }, 'e2', 'c-mes', 'Estimación').monto).toBe(60)
  })

  it('monto fijo: todo o nada según la meta', () => {
    const p = plan('pb-reconocimientos')
    const conDos = { ...datos, distinciones: [...datos.distinciones, { ...datos.distinciones.find((x) => x.id === 'dz5')!, id: 'x1' }, { ...datos.distinciones.find((x) => x.id === 'dz5')!, id: 'x2' }] }
    // Plan anual: su período sigue abierto, así que solo hay estimación (provisional).
    expect(calc(p, 'e6', 'c-trimestre', 'Definitivo').estado).toBe('Pendiente de datos')
    expect(calc(p, 'e6', 'c-trimestre', 'Estimación', conDos)).toMatchObject({ cumplimiento: 100, porcentaje: 100, monto: 100, provisional: true })
    // Elegible, pero sin alcanzar la meta monetaria: son cosas distintas.
    expect(calc(p, 'e6', 'c-trimestre', 'Estimación')).toMatchObject({ cumplimiento: 33.3, porcentaje: 0, monto: 0, estado: 'Elegible', metaMonetaria: 'Meta no alcanzada' })
    expect(calc(p, 'e6', 'c-trimestre', 'Estimación', conDos).metaMonetaria).toBe('Con monto')
  })

  it('no cuenta reconocimientos anulados, rechazados, propuestos ni duplicados', () => {
    const r = reconocimientosDe('e5', datos)
    expect(r.find((x) => x.clave === 'distincion:dz4')?.estado).toBe('Anulado')
    const duplicados = { ...datos, incidencias: [...datos.incidencias, ...datos.incidencias.filter((i) => i.tipo === 'Reconocimiento')] }
    const claves = reconocimientosDe(null, duplicados).map((x) => x.clave)
    expect(new Set(claves).size).toBe(claves.length)
    const anulado = { ...datos, distinciones: datos.distinciones.map((x) => (x.id === 'dz5' ? { ...x, estado: 'Anulado' as const } : x)) }
    expect(calc('pb-reconocimientos', 'e6', 'c-trimestre', 'Estimación', anulado)).toMatchObject({ estado: 'No elegible', monto: 0 })
  })

  it('no reutiliza objetivos ni reconocimientos ya usados por otro bono del período', () => {
    const p = plan('pb-reconocimientos')
    const ctx = contextoDe(datos, persona('e6'), periodo(p, 'c-trimestre'), p.id, hoy())
    ctx.usados = new Set(['distincion:dz5'])
    const r = calcularBono(copiaPlan(p), ctx, 'Estimación')
    expect(r.variables[0]).toMatchObject({ cumplimiento: 0, excluidos: ['distincion:dz5'] })
    expect(usosDe(calc(p, 'e6', 'c-trimestre', 'Estimación'))).toEqual(['distincion:dz5'])
    expect(usosDe(calc('pb-desempeno', 'e6', 'c-trimestre'))).toEqual([])
  })

  it('puntualidad: solo retardos registrados, una vez cada uno; los reposos no se leen', () => {
    const p: PlanBono = { ...plan('pb-combinado'), variables: [{ id: 'v', tipo: 'Puntualidad', peso: 100, meta: 1, penalizacion: 25 }], condiciones: [] }
    const c = periodo(p, 'c-mes')
    const inc = (id: string, tipo: Incidencia['tipo']): Incidencia => ({ id, empleadoId: 'e2', tipo, fecha: c.desde, descripcion: 'Registro de prueba' })
    const conIncidencias = (xs: Incidencia[]) => ({ ...datos, incidencias: xs })
    expect(calc(p, 'e2', 'c-mes', 'Estimación', conIncidencias([inc('a', 'Retardo')])).variables[0].cumplimiento).toBe(100)
    expect(calc(p, 'e2', 'c-mes', 'Estimación', conIncidencias([inc('a', 'Retardo'), inc('b', 'Retardo'), inc('c', 'Retardo')])).variables[0].cumplimiento).toBe(50)
    expect(calc(p, 'e2', 'c-mes', 'Estimación', conIncidencias([inc('a', 'Retardo'), inc('a', 'Retardo'), inc('r1', 'Reposo'), inc('r2', 'Reposo')])).variables[0].cumplimiento).toBe(100)
    const muchos = Array.from({ length: 10 }, (_, i) => inc(`x${i}`, 'Retardo'))
    expect(calc(p, 'e2', 'c-mes', 'Estimación', conIncidencias(muchos))).toMatchObject({ cumplimiento: 0, monto: 0 })
    // La penalización es configurable por plan: 2 retardos sobre la tolerancia × 10 puntos = 80 %.
    const suave: PlanBono = { ...p, variables: [{ ...p.variables[0], penalizacion: 10 }] }
    expect(calc(suave, 'e2', 'c-mes', 'Estimación', conIncidencias([inc('a', 'Retardo'), inc('b', 'Retardo'), inc('c', 'Retardo')])).variables[0]).toMatchObject({ cumplimiento: 80 })
    expect(validarPlanBono({ ...suave, variables: [{ ...suave.variables[0], penalizacion: 0 }] }).join(' ')).toMatch(/cuántos puntos resta cada retardo/)
  })

  it('las condiciones específicas quedan pendientes hasta que RR. HH. las verifica', () => {
    const r = calc('pb-combinado', 'e6', 'c-trimestre')
    expect(r.condiciones.find((c) => c.tipo === 'Condición específica')).toMatchObject({ estado: 'Pendiente' })
    expect(r.estado).toBe('Pendiente de datos')
    const v = { id: 'v', planId: 'pb-combinado', condicionId: 'pb-combinado-c3', empleadoId: 'e6', periodo: periodo(plan('pb-combinado'), 'c-trimestre').desde, cumple: true, nota: 'Informe entregado', actorId: 'e1', fecha: '' }
    const verificado = calc('pb-combinado', 'e6', 'c-trimestre', 'Definitivo', { ...datos, verificaciones: [v] })
    expect(verificado.condiciones.find((c) => c.tipo === 'Condición específica')).toMatchObject({ estado: 'Cumple' })
    expect(verificado.faltantes.join(' ')).not.toMatch(/informe de gestión/)
    expect(calc('pb-combinado', 'e6', 'c-trimestre', 'Definitivo', { ...datos, verificaciones: [{ ...v, cumple: false }] })).toMatchObject({ estado: 'No elegible', monto: 0 })
  })

  it('convierte con la tasa del contexto', () => {
    const conTasa = { ...datos, tasas: [tasa(40)] }
    expect(calc('pb-desempeno', 'e6', 'c-trimestre', 'Definitivo', conTasa)).toMatchObject({ montoUsd: 300, montoBs: 12000 })
  })
})

describe('aprobación y separación de funciones', () => {
  it('sigue Calculado → En revisión → Aprobado → Pago registrado', () => {
    expect(transicionBono('Calculado', 'revisar')).toBe('En revisión')
    expect(transicionBono('En revisión', 'aprobar')).toBe('Aprobado')
    expect(transicionBono('En revisión', 'rechazar')).toBe('Rechazado')
    expect(transicionBono('Aprobado', 'pagar')).toBe('Pago registrado')
    expect(transicionBono('Rechazado', 'anular')).toBe('Anulado')
    for (const [e, a] of [['Calculado', 'aprobar'], ['No elegible', 'revisar'], ['Pago registrado', 'anular'], ['Anulado', 'anular'], ['Calculado', 'pagar']] as const)
      expect(transicionBono(e, a)).toBeNull()
  })

  it('nadie actúa sobre su propio bono y, con varias personas en RR. HH., aprueba otra persona', () => {
    const b = { empleadoId: 'e7', calculadoPor: 'e1', revisadoPor: 'e1' }
    expect(errorSeparacion(b, 'e7', 'aprobar', 2, false)).toMatch(/propio bono/)
    expect(errorSeparacion(b, 'e1', 'aprobar', 1, false)).toBeUndefined()
    expect(errorSeparacion(b, 'e1', 'aprobar', 2, false)).toMatch(/distinta/)
    expect(errorSeparacion(b, 'e1', 'aprobar', 1, true)).toMatch(/distinta/)
    expect(errorSeparacion(b, 'e12', 'aprobar', 2, true)).toBeUndefined()
  })
})

describe('privacidad de bonos', () => {
  it('el supervisor ve el estado de su equipo, nunca montos', () => {
    const v = datosVisibles(datos, 'e6')
    const elena = v.bonos.find((b) => b.empleadoId === 'e11')!
    expect(elena).toMatchObject({ montosOcultos: true, estado: 'Pago registrado' })
    expect([elena.calculo.monto, elena.calculo.montoUsd, elena.calculo.montoBs, elena.plan.montoMaximo]).toEqual([null, null, null, 0])
    expect(JSON.stringify(elena)).not.toMatch(/300/)
    expect(v.bonos.find((b) => b.empleadoId === 'e6')?.calculo.monto).toBe(300)
    expect(v.bonos.some((b) => b.empleadoId === 'e5')).toBe(false)
  })

  it('el trabajador solo ve sus bonos, sus planes y sus reconocimientos validados', () => {
    const v = datosVisibles(datos, 'e2')
    expect(v.bonos).toEqual([])
    expect(v.planes.map((p) => p.id).sort()).toEqual(['pb-combinado', 'pb-desempeno', 'pb-induccion', 'pb-objetivos', 'pb-reconocimientos', 'pb-tecnologia'])
    expect(v.distinciones).toEqual([])
    expect(datosVisibles(datos, 'e3').distinciones).toEqual([])
    expect(datosVisibles(datos, 'e11').distinciones.map((x) => x.id)).toEqual(['dz2'])
    expect(datosVisibles(datos, 'e2').tasas).toEqual(datos.tasas)
  })

  it('las verificaciones de condiciones solo las ve la persona verificada y RR. HH.', () => {
    const v = { id: 'v', planId: 'pb-combinado', condicionId: 'pb-combinado-c3', empleadoId: 'e6', periodo: periodo(plan('pb-combinado'), 'c-trimestre').desde, cumple: true, nota: 'Informe entregado', actorId: 'e1', fecha: '' }
    const conVerificacion = { ...datos, verificaciones: [v] }
    expect(datosVisibles(conVerificacion, 'e2').verificaciones).toEqual([])
    expect(datosVisibles(conVerificacion, 'e6').verificaciones).toHaveLength(1)
    expect(datosVisibles(conVerificacion, 'e1').verificaciones).toHaveLength(1)
  })

  it('el supervisor ve sus propuestas y lo validado de su equipo', () => {
    const v = datosVisibles(datos, 'e6')
    expect(v.distinciones.map((x) => x.id).sort()).toEqual(['dz1', 'dz2', 'dz5'])
    expect(datosVisibles(datos, 'e10').distinciones.map((x) => x.id)).toEqual(['dz3'])
  })
})

describe('datos de demostración', () => {
  it('el historial se calculó con el mismo motor y sin tasa inventada', () => {
    expect(datos.tasas).toEqual([])
    expect(datos.bonos.map((b) => [b.empleadoId, b.estado, b.calculo.monto, b.tasa])).toEqual([
      ['e11', 'Pago registrado', 300, null], ['e5', 'Aprobado', 210, null], ['e4', 'En revisión', 210, null], ['e6', 'Calculado', 300, null],
    ])
  })

  it('hay dos personas activas en RR. HH. para probar la separación de funciones', () => {
    expect(datos.empleados.map((e: Empleado) => e.id)).toHaveLength(12)
    expect(datos.empleados.filter((e) => e.rol === 'admin' && e.activo).map((e) => e.id)).toEqual(['e1', 'e12'])
  })
})
