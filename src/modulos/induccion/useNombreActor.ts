import { useSesion } from '@/contexto/sesion'
import type { Empleado } from '@/tipos'

/** Nombre de quien actuó, sin revelar personas que la vista no conoce. */
export function useNombreActor(empleado: Empleado) {
  const { empleados } = useSesion()
  return (id: string) => {
    if (id === 'sistema') return 'Portal360 (automático)'
    const e = empleados.find((x) => x.id === id)
    if (e) return e.nombre
    return id === empleado.supervisorId ? 'Tu supervisor' : 'Recursos Humanos'
  }
}
