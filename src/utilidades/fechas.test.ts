import { describe, expect, it } from 'vitest'
import { diasHabiles, textoDias } from './fechas'

describe('diasHabiles', () => {
  it('cuenta de lunes a viernes, ambos extremos incluidos', () => {
    expect(diasHabiles('2026-11-30', '2026-12-04')).toBe(5) // lunes a viernes
    expect(diasHabiles('2026-11-30', '2026-12-06')).toBe(5) // incluye un fin de semana
    expect(diasHabiles('2026-12-05', '2026-12-06')).toBe(0) // solo sábado y domingo
    expect(diasHabiles('2026-12-01', '2026-12-01')).toBe(1)
  })

  it('cruza meses y años sin desfases de zona horaria', () => {
    expect(diasHabiles('2026-12-28', '2027-01-08')).toBe(10)
  })
})

describe('textoDias', () => {
  it('usa singular y plural', () => {
    expect(textoDias(1)).toBe('1 día hábil')
    expect(textoDias(3)).toBe('3 días hábiles')
  })
})
