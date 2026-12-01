import { useSesion } from '@/contexto/sesion'
import { calcularBono, contextoDe, copiaPlan, periodoRelativo, planAplica } from '@/dominio/bonos'
import type { Bono, Calculo, Empleado, PeriodoBono, PlanBono } from '@/tipos'
import { hoy } from '@/utilidades/fechas'

export const usd = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`)
export const bs = (n: number | null) => (n === null ? 'Sin tasa registrada' : `${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs.`)
export const porc = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('es-VE', { maximumFractionDigits: 1 })} %`)

/** 0: el período en curso de cada plan; -1: el período anterior, ya terminado. */
export type Relativo = 0 | -1

export interface Fila {
  plan: PlanBono
  empleado: Empleado
  periodo: PeriodoBono
  /** Cálculo definitivo vigente (no anulado), si existe. */
  bono: Bono | undefined
  estimacion: Calculo
  estado: Bono['estado']
  montoUsd: number | null
}

/**
 * Una fila por plan activo y persona: cada plan usa su propio período según su periodicidad
 * (el período en curso o el anterior), con su estimación o su cálculo definitivo.
 */
export function useFilas(relativo: Relativo, personas?: Empleado[]): Fila[] {
  const d = useSesion()
  return d.planes.filter((p) => p.estado === 'Activa').flatMap((plan) => {
    const periodo = periodoRelativo(plan, hoy(), relativo)
    if (!periodo) return []
    return (personas ?? d.empleados).filter((e) => planAplica(plan, e, periodo)).map((empleado) => {
      const bono = d.bonos.filter((b) => b.planId === plan.id && b.periodo.desde === periodo.desde && b.empleadoId === empleado.id && b.estado !== 'Anulado').at(-1)
      const estimacion = calcularBono(copiaPlan(plan), contextoDe(d, empleado, periodo, plan.id, hoy()), 'Estimación')
      const estado = bono?.estado ?? estimacion.estado
      const montoUsd = bono ? bono.calculo.montoUsd : estimacion.estado === 'Elegible' ? estimacion.montoUsd : null
      return { plan, empleado, periodo, bono, estimacion, estado, montoUsd }
    })
  })
}
