import { useSesion } from '@/contexto/sesion'
import { transicionEvaluacion } from '@/dominio/desempeno'
import type { Calificacion, Evaluacion, Indicador } from '@/tipos'

export const numero = (n: number) => n.toLocaleString('es-VE', { maximumFractionDigits: 2 })

export function useCiclo() {
  const { ciclos } = useSesion()
  return (id: string) => ciclos.find((c) => c.id === id)
}

export const valorDe = (i: Indicador, c: Calificacion | undefined) => {
  if (!c) return '—'
  if (i.tipo === 'Cualitativo') return c.nota ? `Nivel ${c.nota}` : '—'
  return c.alcanzado === null ? '—' : `${numero(c.alcanzado)} ${i.unidad}`
}

export const metaDe = (i: Indicador) => (i.tipo === 'Cualitativo' ? 'Escala 1 a 5' : `${numero(i.meta ?? 0)} ${i.unidad} (${i.sentido.toLowerCase()})`)

/** El supervisor asignado edita mientras siga siendo el supervisor directo y el ciclo esté abierto. */
export function puedeEvaluar(e: Evaluacion, usuarioId: string, supervisorActual: string | null | undefined, cicloAbierto: boolean) {
  return e.evaluadorId === usuarioId && supervisorActual === usuarioId && cicloAbierto && !!transicionEvaluacion(e.estado, 'enviar')
}
