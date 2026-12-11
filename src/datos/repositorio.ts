import type { DatosSolicitud } from '@/dominio/solicitudes'
import type {
  AccionAcceso, AccionRevision, AjustePago, Archivo, CondicionesCompensacion, EntradaVacacional, Postergacion, Atribuible, Avatar, Borrador, CambiosEmpleado, Ciclo, Configuracion, Datos, Matriz, NuevaIncidencia, NuevaRuta, Objetivo,
  NuevaDistincion, NuevoEmpleado, Periodo, PlanBono, PlantillaInduccion, Rol, Tasa, Verificacion,
} from '@/tipos'

export type NuevoCiclo = Pick<Ciclo, 'nombre' | 'periodicidad' | 'inicio' | 'cierre'>

export type NuevaTasa = Pick<Tasa, 'fecha' | 'valor' | 'fuente'>
export type NuevaVerificacion = Pick<Verificacion, 'planId' | 'condicionId' | 'empleadoId' | 'periodo' | 'cumple' | 'nota'>
export type NuevasCondiciones = Omit<CondicionesCompensacion, 'registradoPor' | 'registradoEn'>
export type NuevaPostergacion = Pick<Postergacion, 'empleadoId' | 'periodo' | 'motivo' | 'justificacion' | 'solicitadaPorTrabajador'>
export type NuevoAjuste = Pick<AjustePago, 'tipo' | 'monto' | 'referencia' | 'motivo'>
export type AccionAprobacion = 'revisar' | 'aprobar' | 'rechazar'

export interface Entrega { nota: string; archivo: Archivo | null }
export interface NuevaObservacion { texto: string; conformidad: boolean; archivo: Archivo | null }
export interface NuevaExtension { dias: number; atribuible: Atribuible; motivo: string }

/** Error con un mensaje apto para mostrar a la persona usuaria. */
export class ErrorPortal extends Error {}

/** La cuenta existe pero no puede usar Portal360 (acceso desactivado, ficha inactiva o sin ficha vinculada). */
export class AccesoDenegado extends ErrorPortal {}

/**
 * Contrato de acceso a datos. Hoy lo cumple repositorioDemo (en memoria);
 * en la fase 5 lo cumplirá Supabase, sin cambiar las pantallas.
 */
export interface Repositorio {
  cargar(usuarioId: string): Promise<Datos>
  guardarEmpleado(usuarioId: string, id: string, cambios: CambiosEmpleado): Promise<void>
  /** Fase 4: alta de una ficha por RR. HH. (la cuenta se crea después, por invitación). */
  crearEmpleado(usuarioId: string, nuevo: NuevoEmpleado): Promise<void>
  /** Fase 4: el rol lo cambia RR. HH., nunca sobre su propia ficha. */
  cambiarRol(usuarioId: string, id: string, rol: Rol): Promise<void>
  /** Fase 4: invitar, reenviar, desactivar o reactivar el acceso (en Supabase, desde el servidor). */
  gestionarAcceso(usuarioId: string, empleadoId: string, accion: AccionAcceso, motivo: string): Promise<void>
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
  /** Activar exige confirmar que se revisó a mano que ningún indicador mide información sensible. */
  cambiarEstadoMatriz(usuarioId: string, id: string, estado: Matriz['estado'], revisionConfirmada?: boolean): Promise<void>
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
  guardarPlan(usuarioId: string, plan: PlanBono): Promise<void>
  cambiarEstadoPlan(usuarioId: string, id: string, estado: PlanBono['estado'], revisionConfirmada?: boolean): Promise<void>
  registrarTasa(usuarioId: string, tasa: NuevaTasa): Promise<void>
  verificarCondicion(usuarioId: string, verificacion: NuevaVerificacion): Promise<void>
  /** `periodo` es la fecha de inicio de uno de los períodos del plan. */
  calcularBonos(usuarioId: string, planId: string, periodo: string, empleadoIds: string[]): Promise<void>
  avanzarBono(usuarioId: string, id: string, accion: AccionAprobacion, justificacion: string): Promise<void>
  registrarPago(usuarioId: string, id: string, referencia: string, fecha: string): Promise<void>
  anularBono(usuarioId: string, id: string, motivo: string): Promise<void>
  ajustarPago(usuarioId: string, id: string, ajuste: NuevoAjuste): Promise<void>
  guardarCondiciones(usuarioId: string, empleadoId: string, condiciones: NuevasCondiciones): Promise<void>
  registrarSalario(usuarioId: string, empleadoId: string, mes: string, monto: number, nota: string): Promise<void>
  registrarPostergacion(usuarioId: string, postergacion: NuevaPostergacion): Promise<void>
  guardarEstimacion(usuarioId: string, entrada: EntradaVacacional): Promise<void>
  anularEstimacion(usuarioId: string, id: string, motivo: string): Promise<void>
  conciliarSaldo(usuarioId: string, empleadoId: string, motivo: string): Promise<void>
  proponerReconocimiento(usuarioId: string, datos: NuevaDistincion): Promise<void>
  revisarReconocimiento(usuarioId: string, id: string, aprobar: boolean, justificacion: string): Promise<void>
  anularDistincion(usuarioId: string, id: string, motivo: string): Promise<void>
  registrarIncidencia(usuarioId: string, incidencia: NuevaIncidencia): Promise<void>
}
