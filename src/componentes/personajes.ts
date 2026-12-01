import type { Avatar } from '@/tipos'

/** Paleta corporativa de personajes: tonos sobrios, con contraste suficiente sobre fondo blanco. */
export const COLORES = ['#14609c', '#0d2444', '#0f766e', '#5b4b8a', '#9a3412', '#3f6212']
export const NOMBRES_COLOR = ['Azul', 'Marino', 'Verde azulado', 'Violeta', 'Terracota', 'Oliva']
export const ESTILOS = ['Clásico', 'Cabello corto', 'Lentes', 'Corbata']

/** Personaje predeterminado: se deriva del identificador para que cada persona tenga uno distinto. */
export function avatarDe(id: string, avatar?: Avatar): Avatar {
  if (avatar) return avatar
  const n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0)
  return { color: n % COLORES.length, estilo: Math.floor(n / COLORES.length) % ESTILOS.length }
}
