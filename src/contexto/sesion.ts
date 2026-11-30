import { createContext, useContext } from 'react'
import type { Repositorio } from '@/datos/repositorio'
import type { Datos, Empleado } from '@/tipos'

type Acciones = { [K in Exclude<keyof Repositorio, 'cargar'>]:
  Repositorio[K] extends (usuarioId: string, ...resto: infer A) => Promise<void> ? (...args: A) => Promise<void> : never }

export interface ContextoSesion extends Datos, Acciones {
  usuario: Empleado | null
  cargando: boolean
  aviso: { id: number; texto: string } | null
  iniciar: (usuarioId: string) => void
  salir: () => void
  avisar: (texto: string) => void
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
