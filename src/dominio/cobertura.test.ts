import { describe, expect, it } from 'vitest'
import type { Ausencia } from '@/tipos'
import { coberturaDia, peorNivel } from './cobertura'

const ausencia = (estado: Ausencia['estado'], desde: string, hasta: string, departamento: Ausencia['departamento'] = 'Tecnología'): Ausencia =>
  ({ id: Math.random().toString(), solicitudId: null, empleadoId: null, departamento, categoria: 'Vacaciones', estado, desde, hasta })
const umbral = { atencion: 70, critica: 50 }

describe('cobertura', () => {
  it('clasifica según los umbrales', () => {
    expect(coberturaDia('Tecnología', '2026-12-01', [], 4, umbral).nivel).toBe('Adecuada')
    const una = [ausencia('Aprobada', '2026-12-01', '2026-12-05')]
    expect(coberturaDia('Tecnología', '2026-12-01', una, 4, umbral)).toMatchObject({ porcentaje: 75, nivel: 'Adecuada' })
    expect(coberturaDia('Tecnología', '2026-12-01', una, 3, umbral)).toMatchObject({ porcentaje: 67, nivel: 'Atención' })
    expect(coberturaDia('Tecnología', '2026-12-01', una, 3, umbral, 1)).toMatchObject({ porcentaje: 33, nivel: 'Crítica' })
  })

  it('distingue aprobadas y pendientes, e ignora otros días y departamentos', () => {
    const lista = [
      ausencia('Aprobada', '2026-12-01', '2026-12-01'),
      ausencia('Pendiente', '2026-12-01', '2026-12-03'),
      ausencia('Aprobada', '2026-12-02', '2026-12-02'),
      ausencia('Aprobada', '2026-12-01', '2026-12-01', 'Ventas'),
    ]
    expect(coberturaDia('Tecnología', '2026-12-01', lista, 5, umbral)).toMatchObject({ ausentes: 1, pendientes: 1, disponibles: 3 })
  })

  it('no inventa niveles sin plantilla y elige el peor nivel', () => {
    expect(coberturaDia('Finanzas', '2026-12-01', [], 0, umbral).nivel).toBe('Sin datos')
    expect(peorNivel(['Adecuada', 'Crítica', 'Atención'])).toBe('Crítica')
    expect(peorNivel([])).toBe('Sin datos')
  })
})

describe('alertasCobertura', () => {
  it('lista solo días laborables con cobertura en atención o crítica', async () => {
    const { configSinFeriados, lunes } = await import('@/pruebas')
    const { alertasCobertura } = await import('./cobertura')
    const config = configSinFeriados()
    const una = [ausencia('Aprobada', lunes(1), lunes(1, 6))] // de lunes a domingo
    const alertas = alertasCobertura(['Tecnología', 'Ventas'], lunes(1), 7, una, { Tecnología: 3, Ventas: 2 }, config)
    expect(alertas).toHaveLength(5) // solo de lunes a viernes, solo Tecnología
    expect(alertas.every((a) => a.departamento === 'Tecnología' && a.cobertura.nivel === 'Atención')).toBe(true)
  })
})
