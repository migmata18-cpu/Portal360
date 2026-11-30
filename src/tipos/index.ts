export type Rol = 'trabajador' | 'supervisor' | 'admin'
export type Departamento = 'Recursos Humanos' | 'Tecnología' | 'Ventas' | 'Finanzas' | 'Operaciones'
export type EstadoSolicitud = 'Pendiente' | 'Aprobada' | 'Rechazada'
export type TipoSolicitud = 'Vacaciones' | 'Permiso personal' | 'Permiso médico' | 'Permiso por estudios'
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

export interface Solicitud {
  id: string
  empleadoId: string
  tipo: TipoSolicitud
  desde: string
  hasta: string
  motivo: string
  estado: EstadoSolicitud
  creada: string
  comentario?: string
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

/** Lo que una persona puede ver después de aplicar las reglas de acceso. */
export interface Datos {
  empleados: Empleado[]
  solicitudes: Solicitud[]
  tareas: Tarea[]
  incidencias: Incidencia[]
}

export type CambiosEmpleado = Pick<Empleado, 'nombre' | 'cargo' | 'departamento' | 'supervisorId' | 'diasVacaciones' | 'activo'>
export type NuevaTarea = Pick<Tarea, 'empleadoId' | 'titulo' | 'descripcion' | 'limite'>
export type NuevaIncidencia = Omit<Incidencia, 'id'>
