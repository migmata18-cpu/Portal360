import type { CambiosEmpleado, Datos, NuevaIncidencia, NuevaTarea } from '@/tipos'
import type { DatosSolicitud } from '@/dominio/solicitudes'

/** Error con un mensaje apto para mostrar a la persona usuaria. */
export class ErrorPortal extends Error {}

/**
 * Contrato de acceso a datos. Hoy lo cumple repositorioDemo (en memoria);
 * en la fase 5 lo cumplirá Supabase, sin cambiar las pantallas.
 */
export interface Repositorio {
  cargar(usuarioId: string): Promise<Datos>
  guardarEmpleado(usuarioId: string, id: string, cambios: CambiosEmpleado): Promise<void>
  crearSolicitud(usuarioId: string, datos: DatosSolicitud): Promise<void>
  resolverSolicitud(usuarioId: string, id: string, aprobar: boolean, comentario: string): Promise<void>
  asignarTarea(usuarioId: string, tarea: NuevaTarea): Promise<void>
  alternarTarea(usuarioId: string, id: string): Promise<void>
  registrarIncidencia(usuarioId: string, incidencia: NuevaIncidencia): Promise<void>
}
