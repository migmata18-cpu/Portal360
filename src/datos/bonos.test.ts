import { describe, expect, it } from 'vitest'
import { configSinFeriados } from '@/pruebas'
import type { Datos, PlanBono } from '@/tipos'
import { periodoRelativo } from '@/dominio/bonos'
import { desdeHoy, hoy } from '@/utilidades/fechas'
import { crearDatosDemo } from './demo'
import type { Repositorio } from './repositorio'
import { crearRepositorioDemo } from './repositorioDemo'

const repo = (cambiar?: (d: Datos) => void) => {
  const d = { ...crearDatosDemo(), configuracion: configSinFeriados() }
  cambiar?.(d)
  return crearRepositorioDemo(d)
}
/** Segunda persona activa de RR. HH. para probar la separación de funciones. */
const dosRRHH = (d: Datos) => { d.empleados = d.empleados.map((e) => (e.id === 'e7' ? { ...e, rol: 'admin' as const } : e)) }
const bonos = async (r: Repositorio, u = 'e1') => (await r.cargar(u)).bonos
/** Inicio del período del plan que contiene el cierre del ciclo indicado. */
const ini = async (r: Repositorio, planId: string, cicloId = 'c-trimestre') => {
  const d = await r.cargar('e1')
  const p = d.planes.find((x) => x.id === planId)
  return (p && periodoRelativo(p, d.ciclos.find((c) => c.id === cicloId)!.cierre, 0)?.desde) ?? '2000-01-01'
}
const tasa = { fecha: desdeHoy(-1), valor: 40, fuente: 'Publicación del BCV consultada para la prueba' }

describe('cálculo definitivo', () => {
  it('solo RR. HH. calcula, nunca su propio bono, y no duplica', async () => {
    const r = repo()
    await expect(r.calcularBonos('e6', 'pb-desempeno', await ini(r, 'pb-desempeno', 'c-trimestre'), ['e11'])).rejects.toThrow(/Recursos Humanos/)
    await expect(r.calcularBonos('e1', 'pb-desempeno', await ini(r, 'pb-desempeno', 'c-trimestre'), ['e6'])).rejects.toThrow(/ya tiene un cálculo definitivo/)
    await expect(r.calcularBonos('e1', 'pb-2025', await ini(r, 'pb-2025', 'c-trimestre'), ['e6'])).rejects.toThrow(/plan activo/)
    await expect(r.calcularBonos('e1', 'pb-tecnologia', await ini(r, 'pb-tecnologia', 'c-trimestre'), ['e5'])).rejects.toThrow(/no aplica/)
    const r2 = repo((d) => { d.empleados = d.empleados.map((e) => (e.id === 'e1' ? { ...e, supervisorId: 'e6' } : e)) })
    await expect(r2.calcularBonos('e1', 'pb-desempeno', await ini(r2, 'pb-desempeno', 'c-trimestre'), ['e1'])).rejects.toThrow(/propio bono/)
  })

  it('no calcula en definitivo con datos incompletos y es todo o nada', async () => {
    const r = repo()
    await expect(r.calcularBonos('e1', 'pb-desempeno', await ini(r, 'pb-desempeno', 'c-mes'), ['e3'])).rejects.toThrow(/Faltan datos para Camila Torres/)
    const antes = (await bonos(r)).length
    await expect(r.calcularBonos('e1', 'pb-tecnologia', await ini(r, 'pb-tecnologia', 'c-trimestre'), ['e11', 'e2'])).rejects.toThrow(/Faltan datos para Luis/)
    expect((await bonos(r)).length).toBe(antes)
  })

  it('congela el plan y la tasa: cambios posteriores no alteran el resultado', async () => {
    const r = repo()
    await r.registrarTasa('e1', tasa)
    await r.calcularBonos('e1', 'pb-tecnologia', await ini(r, 'pb-tecnologia', 'c-trimestre'), ['e11'])
    const b = (await bonos(r)).find((x) => x.planId === 'pb-tecnologia')!
    expect(b).toMatchObject({ estado: 'Calculado', calculadoPor: 'e1', tasa: { valor: 40 } })
    expect(b.calculo.montoBs).toBe(b.calculo.montoUsd! * 40)
    const p = (await r.cargar('e1')).planes.find((x) => x.id === 'pb-tecnologia')!
    await r.guardarPlan('e1', { ...p, montoMaximo: 999 })
    await r.registrarTasa('e1', { ...tasa, fecha: hoy(), valor: 55 })
    const despues = (await bonos(r)).find((x) => x.id === b.id)!
    expect(despues.calculo).toEqual(b.calculo)
    expect(despues.plan.montoMaximo).toBe(200)
    expect(despues.tasa?.valor).toBe(40)
  })

  it('el monto no se puede manipular: siempre lo calcula el motor', async () => {
    const r = repo()
    const ataque = ['e11', { monto: 99999 }] as unknown as string[]
    await expect(r.calcularBonos('e1', 'pb-tecnologia', await ini(r, 'pb-tecnologia', 'c-trimestre'), ataque)).rejects.toThrow()
    await r.calcularBonos('e1', 'pb-tecnologia', await ini(r, 'pb-tecnologia', 'c-trimestre'), ['e11'])
    const b = (await bonos(r)).find((x) => x.planId === 'pb-tecnologia')!
    expect(b.calculo.monto).toBeLessThanOrEqual(200)
    expect(Object.keys(r).some((k) => /monto/i.test(k))).toBe(false)
  })

  it('corregir exige anular con justificación; el resultado anterior se conserva', async () => {
    const r = repo()
    await expect(r.anularBono('e1', 'bn4', 'corto')).rejects.toThrow(/al menos 10/)
    await r.anularBono('e1', 'bn4', 'El plan se aplicó con datos de un ciclo equivocado.')
    await r.calcularBonos('e1', 'pb-desempeno', await ini(r, 'pb-desempeno', 'c-trimestre'), ['e6'])
    const lista = (await bonos(r)).filter((b) => b.empleadoId === 'e6' && b.planId === 'pb-desempeno')
    expect(lista.map((b) => b.estado).sort()).toEqual(['Anulado', 'Calculado'])
    expect(lista.find((b) => b.estado === 'Calculado')!.reemplazaA).toBe('bn4')
    expect(lista.find((b) => b.estado === 'Anulado')!.calculo.monto).toBe(300)
    await expect(r.anularBono('e1', 'bn1', 'Intento de anular un pago ya registrado')).rejects.toThrow(/pago registrado/)
  })

  it('un mismo reconocimiento no alimenta dos planes del mismo período', async () => {
    // Se vuelve trimestral para poder cerrarlo en definitivo junto con el plan combinado.
    const r = repo((d) => { d.planes = d.planes.map((p) => (p.id === 'pb-reconocimientos' ? { ...p, periodicidad: 'Trimestral' } : p)) })
    await r.calcularBonos('e1', 'pb-reconocimientos', await ini(r, 'pb-reconocimientos', 'c-trimestre'), ['e6'])
    expect((await bonos(r)).find((b) => b.planId === 'pb-reconocimientos')!.usos).toEqual(['distincion:dz5'])
    await r.verificarCondicion('e1', { planId: 'pb-combinado', condicionId: 'pb-combinado-c3', empleadoId: 'e6', periodo: await ini(r, 'pb-combinado'), cumple: true, nota: 'Informe recibido.' })
    const d = await r.cargar('e1')
    const { calcularBono, contextoDe, copiaPlan } = await import('@/dominio/bonos')
    const ctx = contextoDe(d, d.empleados.find((e) => e.id === 'e6')!, periodoRelativo(d.planes.find((p) => p.id === 'pb-combinado')!, d.ciclos.find((c) => c.id === 'c-trimestre')!.cierre, 0)!, 'pb-combinado', hoy())
    const combinado = calcularBono(copiaPlan(d.planes.find((p) => p.id === 'pb-combinado')!), ctx, 'Estimación')
    expect(combinado.variables.find((v) => v.tipo === 'Reconocimientos ordinarios')).toMatchObject({ cumplimiento: 0, excluidos: ['distincion:dz5'] })
  })
})

describe('aprobación', () => {
  it('con una sola persona activa en RR. HH. puede aprobar quien calculó, y queda registrado', async () => {
    const r = repo((d) => { d.empleados = d.empleados.map((e) => (e.id === 'e12' ? { ...e, activo: false } : e)) })
    await r.avanzarBono('e1', 'bn4', 'revisar', '')
    await r.avanzarBono('e1', 'bn4', 'aprobar', '')
    const b = (await bonos(r)).find((x) => x.id === 'bn4')!
    expect(b).toMatchObject({ estado: 'Aprobado', revisadoPor: 'e1', aprobadoPor: 'e1' })
    expect(b.historial.at(-1)?.detalle).toMatch(/misma persona calculó y aprobó/)
  })

  it('con separación estricta o varias personas en RR. HH., aprueba otra persona', async () => {
    const estricta = repo((d) => { d.configuracion.bonos.separacionEstricta = true })
    await estricta.avanzarBono('e1', 'bn4', 'revisar', '')
    await expect(estricta.avanzarBono('e1', 'bn4', 'aprobar', '')).rejects.toThrow(/distinta de quien calculó/)
    // La demostración ya tiene dos personas en RR. HH.: Valeria (e1) y Martín (e12).
    const r = repo()
    await r.avanzarBono('e1', 'bn4', 'revisar', '')
    await expect(r.avanzarBono('e1', 'bn4', 'aprobar', '')).rejects.toThrow(/distinta/)
    await r.avanzarBono('e12', 'bn4', 'aprobar', '')
    expect((await bonos(r)).find((x) => x.id === 'bn4')).toMatchObject({ estado: 'Aprobado', aprobadoPor: 'e12', calculadoPor: 'e1' })
  })

  it('nadie aprueba ni paga su propio bono', async () => {
    const r = repo((d) => {
      dosRRHH(d)
      d.bonos.push({ ...structuredClone(d.bonos[3]), id: 'propio', empleadoId: 'e7', estado: 'En revisión' })
    })
    await expect(r.avanzarBono('e7', 'propio', 'aprobar', '')).rejects.toThrow(/propio bono/)
    await expect(r.anularBono('e7', 'propio', 'Intento de anular el propio bono')).rejects.toThrow(/propio bono/)
    await expect(r.avanzarBono('e6', 'bn4', 'revisar', '')).rejects.toThrow(/Recursos Humanos/)
  })

  it('respeta los estados: rechazar con justificación y pagar solo lo aprobado', async () => {
    const r = repo()
    await expect(r.avanzarBono('e12', 'bn4', 'aprobar', '')).rejects.toThrow(/no admite/)
    await expect(r.registrarPago('e1', 'bn4', 'NOM-1', hoy())).rejects.toThrow(/aprobado/)
    await r.avanzarBono('e1', 'bn3', 'rechazar', 'x').catch(() => undefined)
    await expect(r.avanzarBono('e1', 'bn3', 'rechazar', 'corto')).rejects.toThrow(/al menos 10/)
    await r.avanzarBono('e1', 'bn3', 'rechazar', 'La puntuación debe revisarse con el evaluador.')
    expect((await bonos(r)).find((x) => x.id === 'bn3')!.estado).toBe('Rechazado')
    await expect(r.registrarPago('e1', 'bn2', 'NO', hoy())).rejects.toThrow(/referencia/)
    await expect(r.registrarPago('e1', 'bn2', 'NOM-0001', desdeHoy(3))).rejects.toThrow(/futura/)
    await r.registrarPago('e1', 'bn2', 'NOM-0001', hoy())
    expect((await bonos(r)).find((x) => x.id === 'bn2')).toMatchObject({ estado: 'Pago registrado', pago: { referencia: 'NOM-0001' } })
  })
})

describe('ajustes de pagos registrados', () => {
  it('agrega ajustes auditados sin tocar el pago original', async () => {
    const r = repo()
    const original = structuredClone((await bonos(r)).find((x) => x.id === 'bn1')!)
    await expect(r.ajustarPago('e6', 'bn1', { tipo: 'Corrección de datos del pago', monto: null, referencia: 'NOM-1', motivo: 'Referencia mal escrita' })).rejects.toThrow(/Recursos Humanos/)
    await expect(r.ajustarPago('e1', 'bn2', { tipo: 'Corrección de datos del pago', monto: null, referencia: 'NOM-1', motivo: 'El bono aún no tiene pago' })).rejects.toThrow(/pago registrado/)
    await expect(r.ajustarPago('e1', 'bn1', { tipo: 'Corrección de datos del pago', monto: 10, referencia: 'NOM-1', motivo: 'Intento de cambiar el monto' })).rejects.toThrow(/no cambia montos/)
    await expect(r.ajustarPago('e1', 'bn1', { tipo: 'Pago complementario', monto: 1, referencia: 'NOM-1', motivo: 'Supera el monto máximo del plan' })).rejects.toThrow(/monto máximo/)
    await expect(r.ajustarPago('e1', 'bn1', { tipo: 'Corrección de datos del pago', monto: null, referencia: 'NOM-1', motivo: 'corto' })).rejects.toThrow(/al menos 10/)
    await r.ajustarPago('e1', 'bn1', { tipo: 'Corrección de datos del pago', monto: null, referencia: 'NOM-2026-Q-0143', motivo: 'La referencia original tenía un dígito errado.' })
    const despues = (await bonos(r)).find((x) => x.id === 'bn1')!
    expect(despues.pago).toEqual(original.pago)
    expect(despues.calculo).toEqual(original.calculo)
    expect(despues.ajustes).toEqual([expect.objectContaining({ tipo: 'Corrección de datos del pago', referencia: 'NOM-2026-Q-0143', actorId: 'e1' })])
    expect(despues.historial.at(-1)?.accion).toBe('Ajuste: corrección de datos del pago')
  })

  it('un pago complementario respeta el monto máximo', async () => {
    const r = repo((d) => { d.bonos = d.bonos.map((b) => (b.id === 'bn2' ? { ...b, estado: 'Pago registrado', pago: { fecha: hoy(), referencia: 'NOM-9', actorId: 'e1' } } : b)) })
    await r.ajustarPago('e1', 'bn2', { tipo: 'Pago complementario', monto: 60, referencia: 'NOM-10', motivo: 'Diferencia por recálculo aprobado.' })
    await expect(r.ajustarPago('e1', 'bn2', { tipo: 'Pago complementario', monto: 31, referencia: 'NOM-11', motivo: 'Otro complemento que excede el tope' })).rejects.toThrow(/monto máximo/)
  })
})

describe('tasas, planes y verificaciones', () => {
  it('solo RR. HH. registra tasas válidas con fuente', async () => {
    const r = repo()
    await expect(r.registrarTasa('e6', tasa)).rejects.toThrow(/Recursos Humanos/)
    await expect(r.registrarTasa('e1', { ...tasa, valor: 0 })).rejects.toThrow(/mayor que 0/)
    await expect(r.registrarTasa('e1', { ...tasa, fuente: '' })).rejects.toThrow(/fuente/)
    await r.registrarTasa('e1', tasa)
    expect((await r.cargar('e2')).tasas[0]).toMatchObject({ valor: 40, registradaPor: 'e1' })
  })

  it('activar un plan exige confirmar la revisión y que sea válido', async () => {
    const r = repo()
    const p = (await r.cargar('e1')).planes.find((x) => x.id === 'pb-desempeno')!
    const nuevo: PlanBono = { ...p, id: '', nombre: 'Plan de prueba', estado: 'Borrador', variables: [{ ...p.variables[0], peso: 80 }] }
    await r.guardarPlan('e1', nuevo)
    const creado = (await r.cargar('e1')).planes.find((x) => x.nombre === 'Plan de prueba')!
    await expect(r.cambiarEstadoPlan('e1', creado.id, 'Activa')).rejects.toThrow(/Confirma/)
    await expect(r.cambiarEstadoPlan('e1', creado.id, 'Activa', true)).rejects.toThrow(/suman 80 %/)
    await expect(r.guardarPlan('e6', nuevo)).rejects.toThrow(/Recursos Humanos/)
    await r.cambiarEstadoPlan('e1', 'pb-desempeno', 'Archivada')
    await expect(r.guardarPlan('e1', { ...p, estado: 'Archivada' })).rejects.toThrow(/archivado/)
  })

  it('las condiciones específicas las verifica RR. HH., nunca para sí misma', async () => {
    const r = repo()
    const v = { planId: 'pb-combinado', condicionId: 'pb-combinado-c3', empleadoId: 'e6', periodo: await ini(r, 'pb-combinado'), cumple: true, nota: 'Informe recibido.' }
    await expect(r.verificarCondicion('e6', v)).rejects.toThrow(/Recursos Humanos/)
    await expect(r.verificarCondicion('e1', { ...v, empleadoId: 'e1' })).rejects.toThrow(/propio bono/)
    await expect(r.verificarCondicion('e1', { ...v, condicionId: 'pb-combinado-c1' })).rejects.toThrow(/no existe/)
    await r.verificarCondicion('e1', v)
    expect((await r.cargar('e6')).verificaciones).toHaveLength(1)
  })
})

describe('reconocimientos', () => {
  const nuevo = { empleadoId: 'e2', categoria: 'Calidad' as const, titulo: 'Documentación impecable', motivo: 'Documentó todos los procedimientos del mes.', fecha: desdeHoy(-1), evidencia: null }

  it('el supervisor propone solo para su equipo directo; RR. HH. valida o rechaza con justificación', async () => {
    const r = repo()
    await expect(r.proponerReconocimiento('e10', nuevo)).rejects.toThrow(/reportes directos/)
    await expect(r.proponerReconocimiento('e2', { ...nuevo, empleadoId: 'e3' })).rejects.toThrow(/reportes directos/)
    await expect(r.proponerReconocimiento('e6', { ...nuevo, empleadoId: 'e6' })).rejects.toThrow(/proponerte/)
    await expect(r.proponerReconocimiento('e6', { ...nuevo, fecha: desdeHoy(2) })).rejects.toThrow(/futura/)
    await r.proponerReconocimiento('e6', nuevo)
    await expect(r.proponerReconocimiento('e6', nuevo)).rejects.toThrow(/Ya existe/)
    const id = (await r.cargar('e1')).distinciones.find((x) => x.titulo === nuevo.titulo)!.id
    expect((await r.cargar('e2')).distinciones.some((x) => x.id === id)).toBe(false)
    await expect(r.revisarReconocimiento('e6', id, true, '')).rejects.toThrow(/Recursos Humanos/)
    await expect(r.revisarReconocimiento('e1', id, false, 'no')).rejects.toThrow(/al menos 10/)
    await r.revisarReconocimiento('e1', id, true, '')
    expect((await r.cargar('e2')).distinciones.find((x) => x.id === id)).toMatchObject({ estado: 'Validado', propuestoPor: 'e6', revisadoPor: 'e1', periodo: nuevo.fecha.slice(0, 7) })
  })

  it('RR. HH. registra directamente, anula con justificación y lo anulado deja de contar', async () => {
    const r = repo()
    await r.proponerReconocimiento('e1', { ...nuevo, empleadoId: 'e3' })
    const x = (await r.cargar('e1')).distinciones.find((d) => d.empleadoId === 'e3' && d.titulo === nuevo.titulo)!
    expect(x.estado).toBe('Validado')
    await expect(r.anularDistincion('e1', x.id, 'corto')).rejects.toThrow(/al menos 10/)
    await r.anularDistincion('e1', x.id, 'Se registró en la persona equivocada.')
    expect((await r.cargar('e3')).distinciones.some((d) => d.id === x.id)).toBe(false)
    await expect(r.anularDistincion('e1', 'dz5', 'x')).rejects.toThrow(/al menos 10/)
  })
})
