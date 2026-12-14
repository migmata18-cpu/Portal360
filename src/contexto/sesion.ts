import { createContext, useContext } from 'react'
import type { Modo } from '@/autenticacion/entorno'
import type { Repositorio } from '@/datos/repositorio'
import type { Archivo, Datos, Empleado } from '@/tipos'

export type Acciones = { [K in Exclude<keyof Repositorio, 'cargar'>]:
  Repositorio[K] extends (usuarioId: string, ...resto: infer A) => Promise<void> ? (...args: A) => Promise<void> : never }

export interface ContextoSesion extends Datos, Acciones {
  /** «demo»: datos ficticios locales. «autenticado»: Supabase Auth y la base real. */
  modo: Modo
  usuario: Empleado | null
  cargando: boolean
  aviso: { id: number; texto: string } | null
  /** Por qué se cerró o se rechazó la sesión (acceso desactivado, inactividad…). */
  mensajeAcceso: string | null
  /** Solo en la demostración: entra con una cuenta ficticia. */
  iniciar: (usuarioId: string) => void
  salir: () => void
  /** La sesión terminó porque la persona pulsó «Cerrar sesión» (o «Cambiar de cuenta»). */
  salidaVoluntaria: boolean
  /** Vuelve a leer los datos visibles para la persona en sesión. */
  recargar: () => Promise<void>
  avisar: (texto: string) => void
  /** Abre un archivo privado con un enlace temporal (modo autenticado). En la demostración solo avisa. */
  abrirArchivo: (archivo: Archivo) => Promise<void>
}

export const Contexto = createContext<ContextoSesion | null>(null)

export function useSesion(): ContextoSesion {
  const valor = useContext(Contexto)
  if (!valor) throw new Error('useSesion debe usarse dentro de ProveedorSesion.')
  return valor
}

/** Para pantallas protegidas, donde siempre hay una sesión. */
export function useUsuario(): Empleado {
  const { usuario } = useSesion()
  if (!usuario) throw new Error('No hay una sesión activa.')
  return usuario
}
