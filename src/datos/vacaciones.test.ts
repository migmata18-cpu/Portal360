import { describe, expect, it } from 'vitest'
import { esLaborable } from '@/dominio/calendario'
import { configSinFeriados } from '@/pruebas'
import type { Datos } from '@/tipos'
import { desdeHoy, hoy, sumarDias } from '@/utilidades/fechas'
import { crearDatosDemo } from './demo'
import type { NuevasCondiciones } from './repositorio'
import { crearRepositorioDemo } from './repositorioDemo'

const repo = (cambiar?: (d: Datos) => void) => {
  const d = { ...crearDatosDemo(), configuracion: configSinFeriados() }
  cambiar?.(d)
  return crearRepositorioDemo(d)
}
/** Próximo día laborable dentro del mes en curso, para que el salario del mes anterior esté registrado. */
const inicio = () => {
  let f = hoy()
  for (let i = 0; i < 7 && !esLaborable(f, configSinFeriados()); i++) f = sumarDias(f, 1)
  return f.slice(0, 7) === hoy().slice(0, 7) ? f : hoy()
}
const condiciones: NuevasCondiciones = {
  vigenteDesde: hoy(), modalidad: 'Salario fijo mensual', moneda: 'Bs.', diasAdicionalesVacaciones: 1, diasAdicionalesBono: 2, convenio: 'Convenio ficticio', alimentacionMensual: null, comidaAlojamientoMensual: null,
}

describe('privacidad de la compensación', () => {
  it('solo RR. HH. y la persona titular ven la compensación; el supervisor no ve la de su equipo', async () => {
    const r = repo()
    expect((await r.cargar('e1')).compensaciones.length).toBeGreaterThanOrEqual(10)
    expect((await r.cargar('e2')).compensaciones.map((c) => c.empleadoId)).toEqual(['e2'])
    expect((await r.cargar('e6')).compensaciones.map((c) => c.empleadoId)).toEqual(['e6'])
    expect((await r.cargar('e10')).postergaciones.map((p) => p.empleadoId)).toEqual(['e10'])
    expect((await r.cargar('e6')).postergaciones).toEqual([])
  })

  it('las estimaciones revisadas solo las ve su titular y RR. HH.', async () => {
    const r = repo()
    await r.guardarEstimacion('e1', { empleadoId: 'e2', periodo: 1, inicio: inicio(), dias: 15, incluyeBono: true })
    expect((await r.cargar('e2')).estimaciones).toHaveLength(1)
    expect((await r.cargar('e6')).estimaciones).toEqual([])
    expect((await r.cargar('e12')).estimaciones).toHaveLength(1)
  })
})

describe('compensación', () => {
  it('solo RR. HH. registra condiciones, nunca las propias, y conserva el historial', async () => {
    const r = repo()
    await expect(r.guardarCondiciones('e6', 'e2', condiciones)).rejects.toThrow(/Recursos Humanos/)
    await expect(r.guardarCondiciones('e1', 'e1', condiciones)).rejects.toThrow(/propia compensación/)
    await expect(r.guardarCondiciones('e1', 'e2', { ...condiciones, diasAdicionalesVacaciones: -2 })).rejects.toThrow(/no puede reducir/)
    await expect(r.guardarCondiciones('e1', 'e2', { ...condiciones, alimentacionMensual: -1 })).rejects.toThrow(/negativos/)
    await r.guardarCondiciones('e1', 'e2', condiciones)
    expect((await r.cargar('e2')).compensaciones[0].condiciones).toHaveLength(2)
  })

  it('registra salarios válidos; corregir un mes exige motivo y no borra el registro anterior', async () => {
    const r = repo()
    const mes = sumarDias(`${hoy().slice(0, 7)}-01`, -1).slice(0, 7)
    await expect(r.registrarSalario('e1', 'e2', '2099-01', 9000, '')).rejects.toThrow(/futuro/)
    await expect(r.registrarSalario('e1', 'e2', mes, 0, '')).rejects.toThrow(/mayor que 0/)
    await expect(r.registrarSalario('e1', 'e2', mes, 9500, '')).rejects.toThrow(/corregir/)
    await r.registrarSalario('e1', 'e2', mes, 9500, 'Se omitió una comisión en el registro original.')
    const salarios = (await r.cargar('e2')).compensaciones[0].salarios.filter((s) => s.mes === mes)
    expect(salarios.map((s) => s.monto)).toEqual([9000, 9500])
  })
})

describe('estimaciones congeladas', () => {
  it('con información incompleta no guarda: «Pendiente de información»', async () => {
    const r = repo()
    await expect(r.guardarEstimacion('e1', { empleadoId: 'e7', periodo: 1, inicio: inicio(), dias: 15, incluyeBono: true })).rejects.toThrow(/Pendiente de información: Falta el salario normal/)
    await expect(r.guardarEstimacion('e6', { empleadoId: 'e2', periodo: 1, inicio: inicio(), dias: 15, incluyeBono: true })).rejects.toThrow(/Recursos Humanos/)
    await expect(r.guardarEstimacion('e1', { empleadoId: 'e1', periodo: 1, inicio: inicio(), dias: 15, incluyeBono: true })).rejects.toThrow(/propias vacaciones/)
  })

  it('congela salario, parámetros, calendario y tasa: cambios posteriores no alteran el registro', async () => {
    const r = repo()
    await r.registrarTasa('e1', { fecha: desdeHoy(-1), valor: 40, fuente: 'Publicación BCV registrada para la prueba' })
    await r.guardarEstimacion('e1', { empleadoId: 'e2', periodo: 1, inicio: inicio(), dias: 15, incluyeBono: true })
    const antes = (await r.cargar('e1')).estimaciones[0]
    expect(antes).toMatchObject({ estado: 'Revisada', creadaPor: 'e1', tasa: { valor: 40 }, parametros: { diasBase: 15 } })
    expect(antes.calculo).toMatchObject({ estado: 'Calculado', salario: { mensual: 9000, diario: 300 } })
    expect(antes.calculo.totalUsd).toBe(Math.round((antes.calculo.total! / 40) * 100) / 100)
    const mes = sumarDias(`${hoy().slice(0, 7)}-01`, -1).slice(0, 7)
    await r.registrarSalario('e1', 'e2', mes, 20000, 'Corrección posterior para la prueba de congelación.')
    await r.registrarTasa('e1', { fecha: hoy(), valor: 99, fuente: 'Otra publicación registrada para la prueba' })
    const c = (await r.cargar('e1')).configuracion
    await r.guardarConfiguracion('e1', { ...c, vacaciones: { ...c.vacaciones, bonoBase: 20 } })
    expect((await r.cargar('e1')).estimaciones[0]).toEqual(antes)
  })

  it('no paga dos veces el bono vacacional del mismo período', async () => {
    const r = repo()
    const base = { empleadoId: 'e2', periodo: 1, inicio: inicio(), dias: 5, incluyeBono: true }
    await r.guardarEstimacion('e1', base)
    await expect(r.guardarEstimacion('e1', { ...base, dias: 10 })).rejects.toThrow(/ya está incluido en otra estimación revisada/)
    await r.guardarEstimacion('e1', { ...base, dias: 10, incluyeBono: false })
    const [segunda, primera] = (await r.cargar('e1')).estimaciones
    expect(primera.calculo.conceptos.find((x) => x.concepto === 'Bono vacacional')!.monto).toBeGreaterThan(0)
    expect(segunda.calculo.conceptos.find((x) => x.concepto === 'Bono vacacional')!.monto).toBe(0)
    await expect(r.anularEstimacion('e1', primera.id, 'corto')).rejects.toThrow(/al menos 10/)
    await r.anularEstimacion('e1', primera.id, 'Se replanifica el disfrute completo del período.')
    await r.guardarEstimacion('e1', { ...base, dias: 15 })
    expect((await r.cargar('e1')).estimaciones.filter((x) => x.estado === 'Revisada' && x.entrada.incluyeBono)).toHaveLength(1)
  })
})

describe('períodos, postergaciones y saldos', () => {
  it('la postergación procede a solicitud del trabajador y solo sobre períodos causados con días pendientes', async () => {
    const r = repo()
    const p = { empleadoId: 'e4', periodo: 2, motivo: 'Acumulación (art. 199)' as const, justificacion: 'Desea acumular para un viaje largo.', solicitadaPorTrabajador: true }
    await expect(r.registrarPostergacion('e1', { ...p, solicitadaPorTrabajador: false })).rejects.toThrow(/a solicitud del trabajador/)
    await expect(r.registrarPostergacion('e1', { ...p, empleadoId: 'e2', periodo: 1 })).rejects.toThrow(/aún no se ha causado/)
    await expect(r.registrarPostergacion('e1', { ...p, justificacion: 'corta' })).rejects.toThrow(/al menos 10/)
    await r.registrarPostergacion('e1', p)
    await expect(r.registrarPostergacion('e1', p)).rejects.toThrow(/ya está postergado/)
    expect((await r.cargar('e4')).postergaciones).toHaveLength(1)
  })

  it('conciliar el saldo deja constancia del valor anterior', async () => {
    const r = repo()
    await expect(r.conciliarSaldo('e1', 'e2', 'corto')).rejects.toThrow(/al menos 10/)
    await expect(r.conciliarSaldo('e1', 'e1', 'Conciliación de mi propio saldo')).rejects.toThrow(/propia/)
    await r.conciliarSaldo('e1', 'e2', 'El saldo inicial se cargó sin considerar la antigüedad.')
    const d = await r.cargar('e2')
    expect(d.empleados[0].diasVacaciones).toBe(0)
    expect(d.compensaciones[0].ajustesSaldo).toEqual([expect.objectContaining({ anterior: 15, nuevo: 0, actorId: 'e1' })])
    await expect(r.conciliarSaldo('e1', 'e2', 'Segunda conciliación sin diferencia')).rejects.toThrow(/ya coincide/)
  })

  it('la configuración no puede reducir los mínimos legales', async () => {
    const r = repo()
    const c = (await r.cargar('e1')).configuracion
    await expect(r.guardarConfiguracion('e1', { ...c, vacaciones: { ...c.vacaciones, diasBase: 12 } })).rejects.toThrow(/menos de 15/)
    await expect(r.guardarConfiguracion('e1', { ...c, vacaciones: { ...c.vacaciones, maximoBono: 25 } })).rejects.toThrow(/menor de 30/)
    await r.guardarConfiguracion('e1', { ...c, vacaciones: { ...c.vacaciones, diasAdicionalesEmpresa: 2, convenioEmpresa: 'Beneficio ficticio' } })
    expect((await r.cargar('e2')).configuracion.vacaciones.diasAdicionalesEmpresa).toBe(2)
  })
})
