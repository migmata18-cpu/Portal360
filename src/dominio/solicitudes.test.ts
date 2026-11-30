import { describe, expect, it } from 'vitest'
import type { Empleado, Solicitud } from '@/tipos'
import { aISO, desdeHoy } from '@/utilidades/fechas'
import { validarSolicitud } from './solicitudes'

/** Lunes dentro de `semanas` semanas, más `dias` días. Fechas locales. */
function lunes(semanas: number, dias = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7) + semanas * 7 + dias)
  return aISO(d)
}

const empleado = { id: 'x', diasVacaciones: 5 } as Empleado
const base = { tipo: 'Vacaciones' as const, motivo: 'Motivo suficientemente largo' }
const existente = (s: Partial<Solicitud>) => ({ tipo: 'Vacaciones', estado: 'Pendiente', ...s }) as Solicitud

describe('validarSolicitud', () => {
  it('acepta una solicitud válida', () => {
    expect(validarSolicitud({ ...base, desde: lunes(2), hasta: lunes(2, 4) }, empleado, [])).toEqual({})
  })

  it('exige fechas futuras, ordenadas y un motivo', () => {
    expect(validarSolicitud({ ...base, desde: desdeHoy(-2), hasta: desdeHoy(1) }, empleado, []).desde).toMatch(/pasado/)
    expect(validarSolicitud({ ...base, desde: lunes(2, 1), hasta: lunes(2) }, empleado, []).hasta).toMatch(/posterior/)
    expect(validarSolicitud({ ...base, motivo: 'corto', desde: lunes(2), hasta: lunes(2) }, empleado, []).motivo).toBeDefined()
  })

  it('descuenta del saldo las vacaciones pendientes', () => {
    const pendiente = existente({ desde: lunes(6), hasta: lunes(6) }) // compromete 1 de 5 días
    expect(validarSolicitud({ ...base, desde: lunes(2), hasta: lunes(2, 3) }, empleado, [pendiente])).toEqual({})
    expect(validarSolicitud({ ...base, desde: lunes(2), hasta: lunes(2, 4) }, empleado, [pendiente]).hasta).toMatch(/sin comprometer/)
  })

  it('ignora el saldo en permisos que no son vacaciones', () => {
    expect(validarSolicitud({ ...base, tipo: 'Permiso por estudios', desde: lunes(2), hasta: lunes(3, 4) }, empleado, [])).toEqual({})
  })

  it('rechaza solapes con solicitudes vigentes, pero no con rechazadas', () => {
    const aprobada = existente({ estado: 'Aprobada', tipo: 'Permiso personal', desde: lunes(3), hasta: lunes(3) })
    expect(validarSolicitud({ ...base, desde: lunes(3), hasta: lunes(3) }, empleado, [aprobada]).desde).toMatch(/Ya tienes/)
    expect(validarSolicitud({ ...base, desde: lunes(3), hasta: lunes(3) }, empleado, [{ ...aprobada, estado: 'Rechazada' }])).toEqual({})
  })

  it('rechaza períodos que solo incluyen fin de semana', () => {
    expect(validarSolicitud({ ...base, desde: lunes(4, -2), hasta: lunes(4, -1) }, empleado, []).hasta).toMatch(/día hábil/)
  })
})
