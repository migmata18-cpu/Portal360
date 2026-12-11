// Cliente oficial de Supabase, SOLO para el modo autenticado.
//
// Se descarga con import() dinámico: la demostración pública nunca incluye ni crea un cliente,
// así que no puede consultar datos privados de Supabase aunque alguien lo intente desde el navegador.
// Usa únicamente la clave publicable; entorno.ts rechaza claves secretas o service_role.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ENTORNO } from './entorno'

let promesa: Promise<SupabaseClient> | null = null

export function modoAutenticado(): boolean {
  return ENTORNO.modo === 'autenticado' && !ENTORNO.problema
}

export function obtenerCliente(): Promise<SupabaseClient> {
  if (!modoAutenticado()) return Promise.reject(new Error('Portal360 está en modo de demostración: no hay conexión con Supabase.'))
  promesa ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(ENTORNO.url, ENTORNO.clave, {
      auth: {
        // Los enlaces de invitación y recuperación los genera Supabase Auth con el token en la URL (#access_token=…).
        flowType: 'implicit',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
        storageKey: 'portal360-sesion',
      },
    }))
  return promesa
}
