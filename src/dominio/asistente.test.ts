import { describe, expect, it } from 'vitest'
import { configSinFeriados, lunes } from '@/pruebas'
import type { Ausencia, Empleado, Solicitud } from '@/tipos'
import { analizarSolicitud, type Contexto } from './asistente'

const empleado = { id: 'yo', departamento: 'Tecnología', diasVacaciones: 10 } as Empleado
const ajena = (desde: string, hasta: string): Ausencia =>
  ({ id: desde, solicitudId: null, empleadoId: null, departamento: 'Tecnología', categoria: 'Vacaciones', estado: 'Aprobada', desde, hasta })
const ctx = (extra: Partial<Contexto> = {}): Contexto => ({
  empleado, propias: [], ausencias: [], plantilla: { Tecnología: 3 }, config: configSinFeriados(), ...extra,
})
const datos = (desde: string, hasta: string, tipo: 'Vacaciones' | 'Permiso médico' = 'Vacaciones') =>
  ({ tipo, desde, hasta, motivo: 'Motivo suficientemente largo', urgente: false })

describe('asistente de solicitudes', () => {
  it('muestra el saldo disponible, comprometido y posterior', () => {
    const pendiente = { tipo: 'Vacaciones', estado: 'Pendiente', desde: lunes(8), hasta: lunes(8, 1) } as Solicitud
    const a = analizarSolicitud(datos(lunes(2), lunes(2, 4)), ctx({ propias: [pendiente] }))
    expect(a.dias).toBe(5)
    expect(a.saldo).toEqual({ disponible: 10, comprometido: 2, posterior: 3 })
    expect(analizarSolicitud(datos(lunes(2), lunes(2), 'Permiso médico'), ctx()).saldo).toBeNull()
  })

  it('analiza cada fecha y advierte sobre la cobertura sin bloquear', () => {
    const a = analizarSolicitud(datos(lunes(2), lunes(2, 6)), ctx({ ausencias: [ajena(lunes(2), lunes(2, 1))] }))
    expect(a.porDia).toHaveLength(7)
    expect(a.porDia.filter((d) => !d.laborable)).toHaveLength(2)
    expect(a.porDia[0].cobertura?.nivel).toBe('Crítica') // 3 personas, 1 ausente + esta solicitud
    expect(a.porDia[2].cobertura?.nivel).toBe('Atención')
    expect(a.nivel).toBe('Crítica')
    expect(a.errores).toEqual({})
    expect(a.advertencias[0]).toMatch(/crítica/)
  })

  it('sugiere fechas alternativas sin solapes ni cobertura crítica', () => {
    const ocupado = [ajena(lunes(2), lunes(2, 4))]
    const propia = { tipo: 'Permiso personal', estado: 'Aprobada', desde: lunes(3), hasta: lunes(3, 4) } as Solicitud
    const a = analizarSolicitud(datos(lunes(2), lunes(2, 1)), ctx({ ausencias: ocupado, propias: [propia] }))
    expect(a.sugerencias.length).toBeGreaterThan(0)
    for (const s of a.sugerencias) {
      const otra = analizarSolicitud(datos(s.desde, s.hasta), ctx({ ausencias: ocupado, propias: [propia] }))
      expect(otra.dias).toBe(2)
      expect(otra.nivel).not.toBe('Crítica')
      expect(otra.errores).toEqual({})
    }
  })

  it('no sugiere ni frena permisos protegidos', () => {
    const a = analizarSolicitud(datos(lunes(2), lunes(2), 'Permiso médico'), ctx({ ausencias: [ajena(lunes(2), lunes(2))] }))
    expect(a.protegido).toBe(true)
    expect(a.nivel).toBe('Crítica')
    expect(a.sugerencias).toEqual([])
    expect(a.errores).toEqual({})
    expect(a.advertencias.join(' ')).toMatch(/protegido/)
  })

  it('advierte cuando el período incluye feriados', () => {
    const config = { ...configSinFeriados(), feriados: [{ fecha: lunes(2, 1), nombre: 'Feriado de prueba', origen: 'Empresa' as const }] }
    const a = analizarSolicitud(datos(lunes(2), lunes(2, 2)), ctx({ config }))
    expect(a.dias).toBe(2)
    expect(a.porDia[1].feriado).toBe('Feriado de prueba')
    expect(a.advertencias.join(' ')).toMatch(/feriados/)
  })
})
