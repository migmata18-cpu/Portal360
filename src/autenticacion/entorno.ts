// Modo de la aplicación, decidido al compilar (variables de Vite).
//
//   Demostración (predeterminado): datos ficticios locales; NUNCA crea un cliente de Supabase.
//   Autenticado: solo si VITE_PORTAL360_MODO=autenticado y hay URL y clave publicable válidas.
//
// La clave publicable (sb_publishable_… o la anon heredada) es pública por diseño: la protección
// real está en RLS. Una clave secreta o service_role nunca debe llegar al navegador: si aparece,
// la aplicación se niega a arrancar en modo autenticado.

export type Modo = 'demo' | 'autenticado'

export interface Entorno {
  modo: Modo
  url: string
  clave: string
  /** Si el modo autenticado se pidió pero la configuración no es válida, explica por qué. */
  problema: string | null
}

type Variables = Record<string, string | boolean | undefined>

/** ¿Es una clave privada? (sb_secret_… o un JWT con rol distinto de anon). */
export function esClavePrivada(clave: string): boolean {
  if (/^sb_secret_/i.test(clave)) return true
  const partes = clave.split('.')
  if (partes.length !== 3) return false
  try {
    const carga = JSON.parse(atob(partes[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }
    return carga.role !== 'anon'
  } catch {
    return false
  }
}

function urlValida(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.pathname !== '/' || u.search || u.hash) return false
    if (u.protocol === 'https:') return /\.supabase\.co$/.test(u.hostname)
    // Supabase local (supabase start) para desarrollo.
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
  } catch {
    return false
  }
}

export function leerEntorno(v: Variables): Entorno {
  const texto = (k: string) => (typeof v[k] === 'string' ? (v[k] as string).trim() : '')
  const url = texto('VITE_SUPABASE_URL').replace(/\/+$/, '')
  const clave = texto('VITE_SUPABASE_PUBLISHABLE_KEY')
  const demo: Entorno = { modo: 'demo', url: '', clave: '', problema: null }
  if (texto('VITE_PORTAL360_MODO') !== 'autenticado') return demo

  const error = (problema: string): Entorno => ({ ...demo, modo: 'autenticado', problema })
  if (!url || !clave) return error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY.')
  if (esClavePrivada(clave)) return error('La clave configurada es SECRETA. Usa la clave publicable (sb_publishable_…) y revoca la secreta en Supabase.')
  if (!/^sb_publishable_/.test(clave) && clave.split('.').length !== 3) return error('VITE_SUPABASE_PUBLISHABLE_KEY no parece una clave publicable de Supabase.')
  if (!urlValida(url)) return error('VITE_SUPABASE_URL debe ser https://<proyecto>.supabase.co.')
  return { modo: 'autenticado', url, clave, problema: null }
}

export const ENTORNO: Entorno = leerEntorno(import.meta.env)
