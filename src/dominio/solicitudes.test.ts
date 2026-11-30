import { describe, expect, it } from 'vitest'
import { configSinFeriados, lunes } from '@/pruebas'
import type { Empleado, Solicitud, TipoSolicitud } from '@/tipos'
import { desdeHoy } from '@/utilidades/fechas'
import { validarPlan, validarSolicitud } from './solicitudes'

const config = configSinFeriados()
const empleado = { id: 'x', diasVacaciones: 5 } as Empleado
const base = { tipo: 'Vacaciones' as TipoSolicitud, motivo: 'Motivo suficientemente largo', urgente: false }
const existente = (s: Partial<Solicitud>) => ({ tipo: 'Vacaciones', estado: 'Pendiente', ...s }) as Solicitud
const validar = (d: Partial<typeof base> & { desde: string; hasta: string }, propias: Solicitud[] = []) =>
  validarSolicitud({ ...base, ...d }, empleado, propias, config)

describe('validarSolicitud', () => {
  it('acepta una solicitud válida', () => {
    expect(validar({ desde: lunes(2), hasta: lunes(2, 4) })).toEqual({})
  })

  it('exige fechas futuras, ordenadas y un motivo', () => {
    expect(validar({ desde: desdeHoy(-2), hasta: desdeHoy(1) }).desde).toMatch(/pasado/)
    expect(validar({ desde: lunes(2, 1), hasta: lunes(2) }).hasta).toMatch(/posterior/)
    expect(validar({ motivo: 'corto', desde: lunes(2), hasta: lunes(2) }).motivo).toBeDefined()
  })

  it('descuenta del saldo las vacaciones pendientes', () => {
    const pendiente = existente({ desde: lunes(6), hasta: lunes(6) }) // compromete 1 de 5 días
    expect(validar({ desde: lunes(2), hasta: lunes(2, 3) }, [pendiente])).toEqual({})
    expect(validar({ desde: lunes(2), hasta: lunes(2, 4) }, [pendiente]).hasta).toMatch(/sin comprometer/)
  })

  it('ignora el saldo en permisos', () => {
    expect(validar({ tipo: 'Permiso por estudios', desde: lunes(2), hasta: lunes(3, 4) })).toEqual({})
  })

  it('admite fechas pasadas solo en permisos protegidos y dentro de su margen', () => {
    expect(validar({ tipo: 'Permiso médico', desde: desdeHoy(-5), hasta: desdeHoy(-1) }).desde).toBeUndefined()
    expect(validar({ tipo: 'Permiso médico', desde: desdeHoy(-30), hasta: desdeHoy(-29) }).desde).toMatch(/15 días/)
    expect(validar({ tipo: 'Permiso personal', desde: desdeHoy(-5), hasta: desdeHoy(-1) }).desde).toMatch(/pasado/)
  })

  it('rechaza solapes con solicitudes vigentes, pero no con rechazadas', () => {
    const aprobada = existente({ estado: 'Aprobada', tipo: 'Permiso personal', desde: lunes(3), hasta: lunes(3) })
    expect(validar({ desde: lunes(3), hasta: lunes(3) }, [aprobada]).desde).toMatch(/Ya tienes/)
    expect(validar({ desde: lunes(3), hasta: lunes(3) }, [{ ...aprobada, estado: 'Rechazada' }])).toEqual({})
  })

  it('rechaza períodos sin días hábiles y feriados', () => {
    expect(validar({ desde: lunes(4, -2), hasta: lunes(4, -1) }).hasta).toMatch(/días hábiles/)
    const conFeriado = { ...config, feriados: [{ fecha: lunes(4), nombre: 'Feriado de prueba', origen: 'Empresa' as const }] }
    expect(validarSolicitud({ ...base, desde: lunes(4), hasta: lunes(4) }, empleado, [], conFeriado).hasta).toMatch(/días hábiles/)
  })
})

describe('validarPlan (vacaciones por períodos)', () => {
  it('valida el saldo y los solapes del conjunto', () => {
    expect(validarPlan([{ desde: lunes(2), hasta: lunes(2, 1) }, { desde: lunes(4), hasta: lunes(4, 2) }], base.motivo, empleado, [], config))
      .toEqual([{}, {}])
    const [, segundo] = validarPlan([{ desde: lunes(2), hasta: lunes(2, 2) }, { desde: lunes(4), hasta: lunes(4, 2) }], base.motivo, empleado, [], config)
    expect(segundo.hasta).toMatch(/sin comprometer/)
    const [, solapado] = validarPlan([{ desde: lunes(2), hasta: lunes(2) }, { desde: lunes(2), hasta: lunes(2) }], base.motivo, empleado, [], config)
    expect(solapado.desde).toMatch(/Ya tienes/)
  })
})
