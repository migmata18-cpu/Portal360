import { useSesion } from '@/contexto/sesion'
import { calcularBono, contextoDe, copiaPlan, planAplica } from '@/dominio/bonos'
import type { Bono, Calculo, Ciclo, Empleado, PlanBono } from '@/tipos'
import { hoy } from '@/utilidades/fechas'

export const usd = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`)
export const bs = (n: number | null) => (n === null ? 'Sin tasa registrada' : `${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs.`)
export const porc = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('es-VE', { maximumFractionDigits: 1 })} %`)

export interface Fila {
  plan: PlanBono
  empleado: Empleado
  ciclo: Ciclo
  /** Cálculo definitivo vigente (no anulado), si existe. */
  bono: Bono | undefined
  estimacion: Calculo
  estado: Bono['estado']
  montoUsd: number | null
}

/** Una fila por plan activo y persona a la que aplica en el período: estimación o cálculo definitivo. */
export function useFilas(cicloId: string, personas?: Empleado[]): Fila[] {
  const d = useSesion()
  const ciclo = d.ciclos.find((c) => c.id === cicloId)
  if (!ciclo) return []
  return d.planes.filter((p) => p.estado === 'Activa').flatMap((plan) => (personas ?? d.empleados)
    .filter((e) => planAplica(plan, e, ciclo))
    .map((empleado) => {
      const bono = d.bonos.filter((b) => b.planId === plan.id && b.cicloId === cicloId && b.empleadoId === empleado.id && b.estado !== 'Anulado').at(-1)
      const estimacion = calcularBono(copiaPlan(plan), contextoDe(d, empleado, ciclo, plan.id, hoy()), 'Estimación')
      const estado = bono?.estado ?? estimacion.estado
      const montoUsd = bono ? bono.calculo.montoUsd : estimacion.estado === 'Elegible' ? estimacion.montoUsd : null
      return { plan, empleado, ciclo, bono, estimacion, estado, montoUsd }
    }))
}

export const cicloPredeterminado = (ciclos: Ciclo[]) =>
  [...ciclos].sort((a, b) => b.inicio.localeCompare(a.inicio)).find((c) => c.cierre < hoy())?.id ?? ciclos[0]?.id ?? ''
