// Redirecciones seguras dentro de Portal360: nunca hacia otro dominio.
import { INICIO } from '@/dominio/permisos'
import type { Rol } from '@/tipos'

const PREFIJOS: Record<Rol, string[]> = {
  trabajador: ['/portal'],
  supervisor: ['/portal', '/equipo'],
  admin: ['/portal', '/equipo', '/rrhh'],
}

/**
 * Devuelve la ruta interna a la que se puede volver después de iniciar sesión, o el inicio del rol.
 * Rechaza URLs absolutas, rutas de protocolo («//otro.com»), barras invertidas y rutas de otro rol.
 */
export function destinoSeguro(valor: unknown, rol: Rol): string {
  if (typeof valor !== 'string' || !valor.startsWith('/') || valor.startsWith('//') || /[\\\s]/.test(valor) || valor.includes('://')) return INICIO[rol]
  let ruta: string
  try {
    const u = new URL(valor, 'https://portal360.local')
    if (u.origin !== 'https://portal360.local') return INICIO[rol]
    ruta = u.pathname
  } catch {
    return INICIO[rol]
  }
  const permitido = PREFIJOS[rol].some((p) => ruta === p || ruta.startsWith(`${p}/`))
  return permitido ? ruta : INICIO[rol]
}

/** Requisitos mínimos de una contraseña nueva (los mismos que se configuran en Supabase Auth). */
export function problemaClave(clave: string, confirmacion: string): string | null {
  if (clave.length < 10) return 'Usa al menos 10 caracteres.'
  if (!/[a-zñ]/i.test(clave) || !/\d/.test(clave)) return 'Combina letras y números.'
  if (clave.length > 72) return 'Usa como máximo 72 caracteres.'
  if (clave !== confirmacion) return 'Las contraseñas no coinciden.'
  return null
}
