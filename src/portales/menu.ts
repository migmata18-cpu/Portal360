import type { LucideIcon } from 'lucide-react'

export interface EnlaceMenu {
  ruta: string
  texto: string
  icono: LucideIcon
  /** Otras direcciones que mantienen activa esta opción (las que terminan en «/» incluyen todo lo que cuelga de ellas). */
  tambien?: string[]
}
export interface GrupoMenu { titulo: string; enlaces: EnlaceMenu[] }

/** Solo una opción queda activa: la ruta exacta o las direcciones que dependen de ella. */
export function estaActiva(enlace: EnlaceMenu, actual: string) {
  const ruta = actual.replace(/(.)\/$/, '$1')
  return ruta === enlace.ruta || (enlace.tambien ?? []).some((t) => (t.endsWith('/') ? ruta.startsWith(t) : ruta === t))
}
