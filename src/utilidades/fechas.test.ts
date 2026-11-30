import { describe, expect, it } from 'vitest'
import { fechasEntre, sumarDias, textoDias } from './fechas'

describe('fechas', () => {
  it('suma días cruzando meses y años sin desfases de zona horaria', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02')
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('lista las fechas de un período, incluidos los extremos', () => {
    expect(fechasEntre('2026-11-29', '2026-12-01')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01'])
    expect(fechasEntre('2026-12-02', '2026-12-01')).toEqual([])
  })

  it('usa singular y plural', () => {
    expect(textoDias(1)).toBe('1 día hábil')
    expect(textoDias(3)).toBe('3 días hábiles')
  })
})
