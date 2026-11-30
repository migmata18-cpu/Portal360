export type Rol = 'trabajador' | 'supervisor' | 'admin'
export type Departamento = 'Recursos Humanos' | 'Tecnología' | 'Ventas' | 'Finanzas' | 'Operaciones'
export type EstadoSolicitud = 'Pendiente' | 'Aprobada' | 'Rechazada'
export type TipoPermiso = 'Permiso personal' | 'Permiso médico' | 'Permiso por estudios' | 'Permiso por duelo'
export type TipoSolicitud = 'Vacaciones' | TipoPermiso
export type Categoria = 'Vacaciones' | 'Permiso'
export type TipoIncidencia = 'Retardo' | 'Reposo' | 'Reconocimiento'

/** personal: lo propio de quien inicia sesión. gestion: la vista de Recursos Humanos. */
export type Modo = 'personal' | 'gestion'

export interface Empleado {
  id: string
  nombre: string
  correo: string
  cargo: string
  departamento: Departamento
  rol: Rol
  supervisorId: string | null
  ingreso: string
  diasVacaciones: number
  activo: boolean
}

/** Una acción registrada en la línea de tiempo de una solicitud. */
export interface Evento {
  fecha: string // fecha y hora ISO
  actorId: string
  accion: string
  detalle?: string
}

export interface Solicitud {
  id: string
  empleadoId: string
  tipo: TipoSolicitud
  desde: string
  hasta: string
  motivo: string
  estado: EstadoSolicitud
  creada: string
  urgente: boolean
  /** Agrupa los períodos de unas vacaciones fraccionadas. */
  planId?: string
  resueltaPor?: string
  comentario?: string
  historial: Evento[]
}

export type EstadoSoporte = 'Cargado' | 'En revisión' | 'Validado' | 'Rechazado'
export type EstadoDocumental = 'No requerido' | 'Pendiente' | 'Cargado' | 'En revisión' | 'Validado' | 'Rechazado' | 'Vencido'

export interface Archivo {
  nombre: string
  tamano: number
  tipo: string
}

/** Soporte documental. En esta fase solo se guardan los datos del archivo, no su contenido. */
export interface Soporte {
  id: string
  solicitudId: string
  empleadoId: string
  version: number
  archivo: Archivo
  cargadoEn: string
  fueraDePlazo: boolean
  estado: EstadoSoporte
  observacion?: string
  revisadoPor?: string
  revisadoEn?: string
}

export interface ConfigPermiso {
  tipo: TipoPermiso
  requiereSoporte: boolean
  documento: string
  /** Días naturales, después del fin del permiso, para presentar el soporte. */
  plazoDias: number
  /** Protegido: la cobertura nunca lo bloquea y admite fechas pasadas. */
  protegido: boolean
  retroactivoDias: number
}

export interface Feriado {
  fecha: string
  nombre: string
  origen: 'Nacional' | 'Empresa'
}

/** Porcentajes mínimos de personal disponible. */
export interface Umbral {
  atencion: number
  critica: number
}

export interface Configuracion {
  /** 0 = domingo … 6 = sábado. */
  diasLaborables: number[]
  feriados: Feriado[]
  permisos: ConfigPermiso[]
  umbrales: Record<Departamento, Umbral>
}

/**
 * Ausencia visible en calendarios y cálculos de cobertura.
 * Nunca incluye el motivo ni el tipo de permiso; los identificadores
 * se omiten cuando la persona no debe saber de quién se trata.
 */
export interface Ausencia {
  id: string
  solicitudId: string | null
  empleadoId: string | null
  departamento: Departamento
  categoria: Categoria
  estado: 'Pendiente' | 'Aprobada'
  desde: string
  hasta: string
}

/** Lo que una persona puede ver después de aplicar las reglas de acceso. */
export interface Datos {
  empleados: Empleado[]
  solicitudes: Solicitud[]
  tareas: Tarea[]
  incidencias: Incidencia[]
  soportes: Soporte[]
  ausencias: Ausencia[]
  /** Personal activo por departamento, solo de los departamentos al alcance. */
  plantilla: Partial<Record<Departamento, number>>
  configuracion: Configuracion
}

export interface Tarea {
  id: string
  empleadoId: string
  titulo: string
  descripcion: string
  limite: string
  completada: boolean
}

export interface Incidencia {
  id: string
  empleadoId: string
  tipo: TipoIncidencia
  fecha: string
  descripcion: string
}

export interface Periodo {
  desde: string
  hasta: string
}

export type CambiosEmpleado = Pick<Empleado, 'nombre' | 'cargo' | 'departamento' | 'supervisorId' | 'diasVacaciones' | 'activo'>
export type NuevaTarea = Pick<Tarea, 'empleadoId' | 'titulo' | 'descripcion' | 'limite'>
export type NuevaIncidencia = Omit<Incidencia, 'id'>
export type AccionRevision = 'iniciar' | 'validar' | 'rechazar'
