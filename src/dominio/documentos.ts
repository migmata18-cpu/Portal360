// Soportes documentales: obligación, plazo y estado. Nunca bloquean solicitudes.
import type { AccionRevision, Archivo, Configuracion, EstadoDocumental, EstadoSoporte, Solicitud, Soporte } from '@/tipos'
import { sumarDias } from '@/utilidades/fechas'
import { configDe } from './configuracion'

export const TIPOS_ARCHIVO = ['application/pdf', 'image/jpeg', 'image/png']
export const TAMANO_MAXIMO = 5 * 1024 * 1024

export const requiereSoporte = (s: Solicitud, config: Configuracion) => !!configDe(s.tipo, config)?.requiereSoporte

/** Último día para presentar el soporte. */
export function fechaLimite(s: Solicitud, config: Configuracion): string | null {
  const c = configDe(s.tipo, config)
  return c?.requiereSoporte ? sumarDias(s.hasta, c.plazoDias) : null
}

/** Se puede cargar desde el inicio de un permiso aprobado; incluso fuera de plazo. */
export const puedeCargar = (s: Solicitud, config: Configuracion, hoy: string) =>
  requiereSoporte(s, config) && s.estado === 'Aprobada' && hoy >= s.desde

export const versiones = (s: Solicitud, soportes: Soporte[]) =>
  soportes.filter((d) => d.solicitudId === s.id).sort((a, b) => b.version - a.version)

/** null: aún no aplica porque la solicitud no está aprobada. */
export function estadoDocumental(s: Solicitud, soportes: Soporte[], config: Configuracion, hoy: string): EstadoDocumental | null {
  if (!requiereSoporte(s, config)) return 'No requerido'
  if (s.estado !== 'Aprobada') return null
  const vencido = hoy > (fechaLimite(s, config) ?? hoy)
  const ultimo = versiones(s, soportes)[0]
  if (!ultimo) return vencido ? 'Vencido' : 'Pendiente'
  if (ultimo.estado === 'Rechazado') return vencido ? 'Vencido' : 'Rechazado'
  return ultimo.estado
}

export const necesitaAccion = (e: EstadoDocumental | null) => e === 'Pendiente' || e === 'Rechazado' || e === 'Vencido'

export function validarArchivo(a: Archivo): string | undefined {
  if (!TIPOS_ARCHIVO.includes(a.tipo)) return 'Formato no admitido. Usa PDF, JPG o PNG.'
  if (a.tamano <= 0) return 'El archivo está vacío.'
  if (a.tamano > TAMANO_MAXIMO) return 'El archivo supera el máximo de 5 MB.'
  if (a.nombre.trim().length === 0 || a.nombre.length > 120) return 'El nombre del archivo no es válido.'
  return undefined
}

const TRANSICIONES: Record<AccionRevision, { desde: EstadoSoporte[]; hacia: EstadoSoporte }> = {
  iniciar: { desde: ['Cargado'], hacia: 'En revisión' },
  validar: { desde: ['Cargado', 'En revisión'], hacia: 'Validado' },
  rechazar: { desde: ['Cargado', 'En revisión'], hacia: 'Rechazado' },
}

/** Siguiente estado de un soporte, o null si la acción no es válida. */
export function transicion(actual: EstadoSoporte, accion: AccionRevision): EstadoSoporte | null {
  const t = TRANSICIONES[accion]
  return t.desde.includes(actual) ? t.hacia : null
}

export interface ResumenDocumental {
  requeridos: number
  validados: number
  porRevisar: number
  pendientes: number
  rechazados: number
  vencidos: number
  cumplimiento: number
}

export function resumenDocumental(solicitudes: Solicitud[], soportes: Soporte[], config: Configuracion, hoy: string): ResumenDocumental {
  const estados = solicitudes.map((s) => estadoDocumental(s, soportes, config, hoy)).filter((e) => e && e !== 'No requerido')
  const contar = (...es: EstadoDocumental[]) => estados.filter((e) => es.includes(e!)).length
  const validados = contar('Validado')
  return {
    requeridos: estados.length,
    validados,
    porRevisar: contar('Cargado', 'En revisión'),
    pendientes: contar('Pendiente'),
    rechazados: contar('Rechazado'),
    vencidos: contar('Vencido'),
    cumplimiento: estados.length ? Math.round((validados / estados.length) * 100) : 100,
  }
}
