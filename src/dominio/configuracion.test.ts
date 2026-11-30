import { describe, expect, it } from 'vitest'
import { crearConfiguracion, esProtegido, validarConfiguracion } from './configuracion'

describe('configuración', () => {
  it('la configuración inicial es válida y marca los permisos protegidos', () => {
    const c = crearConfiguracion(2026)
    expect(validarConfiguracion(c)).toEqual([])
    expect(esProtegido('Permiso médico', c)).toBe(true)
    expect(esProtegido('Permiso personal', c)).toBe(false)
    expect(esProtegido('Vacaciones', c)).toBe(false)
  })

  it('detecta valores incoherentes', () => {
    const c = crearConfiguracion(2026)
    c.diasLaborables = []
    c.permisos[1] = { ...c.permisos[1], documento: '', plazoDias: 0 }
    c.umbrales.Ventas = { atencion: 40, critica: 60 }
    c.feriados.push({ ...c.feriados[0] })
    const errores = validarConfiguracion(c).join(' | ')
    expect(errores).toMatch(/día laborable/)
    expect(errores).toMatch(/documento requerido/)
    expect(errores).toMatch(/al menos 1 día/)
    expect(errores).toMatch(/Ventas/)
    expect(errores).toMatch(/dos veces/)
  })
})
