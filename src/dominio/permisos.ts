// Reglas de acceso por rol. Reflejan las políticas RLS previstas para Supabase.
import type { Datos, Empleado, Rol } from '@/tipos'

export const NOMBRE_ROL: Record<Rol, string> = {
  trabajador: 'Trabajador',
  supervisor: 'Supervisor',
  admin: 'RR. HH.',
}

/** Pantalla inicial de cada rol después de iniciar sesión. */
export const INICIO: Record<Rol, string> = {
  trabajador: '/portal',
  supervisor: '/portal',
  admin: '/rrhh',
}

export const esGestor = (u: Empleado) => u.activo && u.rol === 'admin'
export const puedeSupervisar = (u: Empleado) => u.activo && (u.rol === 'supervisor' || u.rol === 'admin')

export const equipoDe = (id: string, empleados: Empleado[]) =>
  empleados.filter((e) => e.supervisorId === id)

/** Devuelve un mensaje si el supervisor elegido no es válido. */
export function validarSupervisor(empleadoId: string, supervisorId: string | null, empleados: Empleado[]): string | undefined {
  if (supervisorId === null) return undefined
  if (supervisorId === empleadoId) return 'Una persona no puede ser su propio supervisor.'
  const supervisor = empleados.find((e) => e.id === supervisorId)
  if (!supervisor || !puedeSupervisar(supervisor)) return 'Elige un supervisor activo con rol de supervisor o de RR. HH.'
  // Recorre la cadena hacia arriba para impedir ciclos (A supervisa a B y B a A).
  const visitados = new Set<string>()
  for (let actual: Empleado | undefined = supervisor; actual; actual = empleados.find((e) => e.id === actual?.supervisorId)) {
    if (actual.id === empleadoId) return 'Esa asignación crearía un ciclo de supervisión.'
    if (visitados.has(actual.id)) break
    visitados.add(actual.id)
  }
  return undefined
}

/**
 * Filtra los datos que una persona puede ver, como lo hará RLS:
 * RR. HH. ve todo; un supervisor ve además la ficha y la inducción de su equipo directo;
 * nadie ve solicitudes ni incidencias ajenas, salvo RR. HH.
 */
export function datosVisibles(datos: Datos, usuarioId: string): Datos {
  const usuario = datos.empleados.find((e) => e.id === usuarioId)
  if (!usuario?.activo) return { empleados: usuario ? [usuario] : [], solicitudes: [], tareas: [], incidencias: [] }
  if (esGestor(usuario)) return datos
  const equipo = puedeSupervisar(usuario) ? equipoDe(usuario.id, datos.empleados).map((e) => e.id) : []
  const conEquipo = new Set([usuario.id, ...equipo])
  const propio = <T extends { empleadoId: string }>(x: T) => x.empleadoId === usuario.id
  return {
    empleados: datos.empleados.filter((e) => conEquipo.has(e.id)),
    solicitudes: datos.solicitudes.filter(propio),
    tareas: datos.tareas.filter((t) => conEquipo.has(t.empleadoId)),
    incidencias: datos.incidencias.filter(propio),
  }
}
