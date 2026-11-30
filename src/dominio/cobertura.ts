// Cobertura: porcentaje del personal de un departamento disponible en una fecha.
import type { Ausencia, Configuracion, Departamento, Umbral } from '@/tipos'
import { fechasEntre, sumarDias } from '@/utilidades/fechas'
import { esLaborable } from './calendario'

export type Nivel = 'Adecuada' | 'Atención' | 'Crítica' | 'Sin datos'

export interface Cobertura {
  total: number
  ausentes: number
  pendientes: number
  disponibles: number
  porcentaje: number
  nivel: Nivel
}

/** Las pendientes cuentan como ausencias previstas; `extra` simula una solicitud nueva. */
export function coberturaDia(
  departamento: Departamento, fecha: string, ausencias: Ausencia[],
  total: number, umbral: Umbral, extra = 0,
): Cobertura {
  const del = ausencias.filter((a) => a.departamento === departamento && a.desde <= fecha && fecha <= a.hasta)
  const ausentes = del.filter((a) => a.estado === 'Aprobada').length
  const pendientes = del.filter((a) => a.estado === 'Pendiente').length
  const disponibles = Math.max(0, total - ausentes - pendientes - extra)
  if (total <= 0) return { total: 0, ausentes, pendientes, disponibles: 0, porcentaje: 0, nivel: 'Sin datos' }
  const porcentaje = Math.round((disponibles / total) * 100)
  const nivel: Nivel = porcentaje < umbral.critica ? 'Crítica' : porcentaje < umbral.atencion ? 'Atención' : 'Adecuada'
  return { total, ausentes, pendientes, disponibles, porcentaje, nivel }
}

const ORDEN: Record<Nivel, number> = { 'Sin datos': 0, Adecuada: 1, 'Atención': 2, 'Crítica': 3 }
export const peorNivel = (niveles: Nivel[]): Nivel =>
  niveles.reduce<Nivel>((peor, n) => (ORDEN[n] > ORDEN[peor] ? n : peor), 'Sin datos')

export interface AlertaCobertura {
  fecha: string
  departamento: Departamento
  cobertura: Cobertura
}

/** Días laborables próximos en que algún departamento queda en atención o crítico. */
export function alertasCobertura(
  departamentos: Departamento[], desde: string, dias: number, ausencias: Ausencia[],
  plantilla: Partial<Record<Departamento, number>>, config: Configuracion,
): AlertaCobertura[] {
  return fechasEntre(desde, sumarDias(desde, dias - 1))
    .filter((f) => esLaborable(f, config))
    .flatMap((fecha) => departamentos.map((departamento) => ({
      fecha, departamento,
      cobertura: coberturaDia(departamento, fecha, ausencias, plantilla[departamento] ?? 0, config.umbrales[departamento]),
    })))
    .filter((a) => a.cobertura.nivel === 'Atención' || a.cobertura.nivel === 'Crítica')
}
