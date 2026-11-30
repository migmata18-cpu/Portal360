import type { DatosSolicitud } from '@/dominio/solicitudes'
import type { AccionRevision, Archivo, CambiosEmpleado, Configuracion, Datos, NuevaIncidencia, NuevaTarea, Periodo } from '@/tipos'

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
  planificarVacaciones(usuarioId: string, periodos: Periodo[], motivo: string): Promise<void>
  resolverSolicitud(usuarioId: string, id: string, aprobar: boolean, comentario: string): Promise<void>
  cargarSoporte(usuarioId: string, solicitudId: string, archivo: Archivo): Promise<void>
  revisarSoporte(usuarioId: string, soporteId: string, accion: AccionRevision, observacion: string): Promise<void>
  guardarConfiguracion(usuarioId: string, configuracion: Configuracion): Promise<void>
  asignarTarea(usuarioId: string, tarea: NuevaTarea): Promise<void>
  alternarTarea(usuarioId: string, id: string): Promise<void>
  registrarIncidencia(usuarioId: string, incidencia: NuevaIncidencia): Promise<void>
}
