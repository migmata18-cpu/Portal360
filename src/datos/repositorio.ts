import type { DatosSolicitud } from '@/dominio/solicitudes'
import type {
  AccionRevision, Archivo, Atribuible, Avatar, Borrador, CambiosEmpleado, Ciclo, Configuracion, Datos, Matriz, NuevaIncidencia, NuevaRuta, Objetivo,
  Periodo, PlantillaInduccion,
} from '@/tipos'

export type NuevoCiclo = Pick<Ciclo, 'nombre' | 'periodicidad' | 'inicio' | 'cierre'>

export interface Entrega { nota: string; archivo: Archivo | null }
export interface NuevaObservacion { texto: string; conformidad: boolean; archivo: Archivo | null }
export interface NuevaExtension { dias: number; atribuible: Atribuible; motivo: string }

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
  guardarAvatar(usuarioId: string, avatar: Avatar): Promise<void>
  guardarPlantilla(usuarioId: string, plantilla: PlantillaInduccion): Promise<void>
  asignarInduccion(usuarioId: string, ruta: NuevaRuta): Promise<void>
  entregarTarea(usuarioId: string, rutaId: string, tareaId: string, entrega: Entrega): Promise<void>
  revisarTarea(usuarioId: string, rutaId: string, tareaId: string, aprobar: boolean, observacion: string): Promise<void>
  observarTarea(usuarioId: string, rutaId: string, tareaId: string, observacion: NuevaObservacion): Promise<void>
  extenderPlazo(usuarioId: string, rutaId: string, extension: NuevaExtension): Promise<void>
  anularReconocimiento(usuarioId: string, id: string, motivo: string): Promise<void>
  guardarMatriz(usuarioId: string, matriz: Matriz): Promise<void>
  cambiarEstadoMatriz(usuarioId: string, id: string, estado: Matriz['estado']): Promise<void>
  guardarObjetivo(usuarioId: string, objetivo: Objetivo): Promise<void>
  registrarAvance(usuarioId: string, objetivoId: string, valor: number, observacion: string): Promise<void>
  presentarEvidencia(usuarioId: string, objetivoId: string, archivo: Archivo, nota: string): Promise<void>
  guardarCiclo(usuarioId: string, ciclo: NuevoCiclo): Promise<void>
  cerrarCiclo(usuarioId: string, id: string): Promise<void>
  asignarEvaluaciones(usuarioId: string, cicloId: string, empleadoIds: string[], matrizId: string | null): Promise<void>
  reasignarEvaluador(usuarioId: string, id: string): Promise<void>
  guardarEvaluacion(usuarioId: string, id: string, borrador: Borrador): Promise<void>
  enviarEvaluacion(usuarioId: string, id: string, borrador: Borrador): Promise<void>
  revisarEvaluacion(usuarioId: string, id: string, aprobar: boolean, observacion: string): Promise<void>
  cerrarEvaluacion(usuarioId: string, id: string): Promise<void>
  observarEvaluacion(usuarioId: string, id: string, texto: string): Promise<void>
  responderObservacion(usuarioId: string, id: string, indice: number, texto: string): Promise<void>
  registrarIncidencia(usuarioId: string, incidencia: NuevaIncidencia): Promise<void>
}
