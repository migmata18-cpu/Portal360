import { describe, expect, it } from 'vitest'
import { diasHabiles, esLaborable, feriadosReferencia, finDePeriodo, pascua, semanasDelMes } from './calendario'

const cal2026 = { diasLaborables: [1, 2, 3, 4, 5], feriados: feriadosReferencia(2026) }

describe('calendario laboral', () => {
  it('calcula el domingo de Pascua', () => {
    expect(pascua(2024)).toBe('2024-03-31')
    expect(pascua(2025)).toBe('2025-04-20')
    expect(pascua(2026)).toBe('2026-04-05')
    expect(pascua(2027)).toBe('2027-03-28')
  })

  it('genera los feriados móviles de referencia', () => {
    const fechas = feriadosReferencia(2026).map((f) => f.fecha)
    expect(fechas).toContain('2026-02-16') // lunes de Carnaval
    expect(fechas).toContain('2026-02-17') // martes de Carnaval
    expect(fechas).toContain('2026-04-02') // Jueves Santo
    expect(fechas).toContain('2026-04-03') // Viernes Santo
    expect(new Set(fechas).size).toBe(fechas.length)
  })

  it('descuenta fines de semana y feriados', () => {
    expect(diasHabiles('2026-11-30', '2026-12-04', cal2026)).toBe(5)
    expect(diasHabiles('2026-03-30', '2026-04-03', cal2026)).toBe(3) // semana santa
    expect(diasHabiles('2026-12-21', '2026-12-31', cal2026)).toBe(6) // 24, 25 y 31 de diciembre
    expect(esLaborable('2026-12-25', cal2026)).toBe(false)
    expect(diasHabiles('2026-12-02', '2026-12-01', cal2026)).toBe(0)
  })

  it('respeta los días laborables configurados', () => {
    const conSabado = { diasLaborables: [1, 2, 3, 4, 5, 6], feriados: [] }
    expect(diasHabiles('2026-11-30', '2026-12-06', conSabado)).toBe(6)
  })

  it('calcula el fin de un período de días hábiles', () => {
    expect(finDePeriodo('2026-11-30', 5, cal2026)).toBe('2026-12-04')
    expect(finDePeriodo('2026-12-23', 2, cal2026)).toBe('2026-12-28') // salta 24, 25 y el fin de semana
  })

  it('arma las semanas del mes empezando en lunes', () => {
    const semanas = semanasDelMes('2026-11') // 1 de noviembre de 2026 es domingo
    expect(semanas[0].slice(0, 6)).toEqual([null, null, null, null, null, null])
    expect(semanas[0][6]).toBe('2026-11-01')
    expect(semanas.flat().filter(Boolean)).toHaveLength(30)
    expect(semanas.every((s) => s.length === 7)).toBe(true)
  })
})
