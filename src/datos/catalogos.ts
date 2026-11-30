import type { Departamento, TipoIncidencia, TipoPermiso, TipoSolicitud } from '@/tipos'

export const DEPARTAMENTOS: Departamento[] = ['Recursos Humanos', 'Tecnología', 'Ventas', 'Finanzas', 'Operaciones']
export const TIPOS_PERMISO: TipoPermiso[] = ['Permiso personal', 'Permiso médico', 'Permiso por estudios', 'Permiso por duelo']
export const TIPOS_SOLICITUD: TipoSolicitud[] = ['Vacaciones', ...TIPOS_PERMISO]
export const TIPOS_INCIDENCIA: TipoIncidencia[] = ['Retardo', 'Reposo', 'Reconocimiento']
export const categoriaDe = (tipo: TipoSolicitud) => (tipo === 'Vacaciones' ? 'Vacaciones' : 'Permiso') as 'Vacaciones' | 'Permiso'
