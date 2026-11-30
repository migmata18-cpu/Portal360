import type { Configuracion, Empleado, Periodo, Solicitud, TipoSolicitud } from '@/tipos'
import { hoy, sumarDias, textoDias } from '@/utilidades/fechas'
import { diasHabiles } from './calendario'
import { configDe } from './configuracion'

export interface DatosSolicitud {
  tipo: TipoSolicitud
  desde: string
  hasta: string
  motivo: string
  urgente: boolean
}

export type Errores<T> = Partial<Record<keyof T, string>>

/** Días de vacaciones ya comprometidos en solicitudes pendientes. */
export const comprometidos = (propias: Solicitud[], config: Configuracion) =>
  propias.filter((s) => s.tipo === 'Vacaciones' && s.estado === 'Pendiente')
    .reduce((total, s) => total + diasHabiles(s.desde, s.hasta, config), 0)

/**
 * Validaciones que impiden enviar. La cobertura NO está aquí: solo genera advertencias.
 * Los permisos protegidos admiten fechas pasadas dentro de su margen de retroactividad.
 */
export function validarSolicitud(datos: DatosSolicitud, empleado: Empleado, propias: Solicitud[], config: Configuracion): Errores<DatosSolicitud> {
  const errores: Errores<DatosSolicitud> = {}
  const { tipo, desde, hasta, motivo } = datos
  const retro = configDe(tipo, config)?.retroactivoDias ?? 0
  const minimo = sumarDias(hoy(), -retro)

  if (!desde) errores.desde = 'Indica la fecha de inicio.'
  else if (desde < minimo) errores.desde = retro ? `Este permiso admite hasta ${retro} días hacia atrás.` : 'La fecha de inicio no puede estar en el pasado.'
  if (!hasta) errores.hasta = 'Indica la fecha de fin.'
  else if (desde && hasta < desde) errores.hasta = 'La fecha de fin debe ser igual o posterior al inicio.'
  else if (desde && hasta > sumarDias(desde, 365)) errores.hasta = 'El período no puede superar un año.'
  if (motivo.trim().length < 10) errores.motivo = 'Describe el motivo con al menos 10 caracteres.'

  if (!errores.desde && !errores.hasta) {
    const dias = diasHabiles(desde, hasta, config)
    const libres = empleado.diasVacaciones - comprometidos(propias, config)
    const solapada = propias.some((s) => s.estado !== 'Rechazada' && desde <= s.hasta && hasta >= s.desde)

    if (dias === 0) errores.hasta = 'El período no incluye días hábiles (revisa fines de semana y feriados).'
    else if (solapada) errores.desde = 'Ya tienes una solicitud en esas fechas.'
    else if (tipo === 'Vacaciones' && dias > libres)
      errores.hasta = `Solicitas ${textoDias(dias)} y tienes ${Math.max(0, libres)} sin comprometer.`
  }
  return errores
}

/**
 * Vacaciones por períodos: cada período se valida contando los anteriores
 * como pendientes, así el saldo y los solapes se revisan en conjunto.
 * La validez legal del fraccionamiento se revisará en la fase 2C.
 */
export function validarPlan(periodos: Periodo[], motivo: string, empleado: Empleado, propias: Solicitud[], config: Configuracion) {
  const acumuladas = [...propias]
  return periodos.map((p, i) => {
    const errores = validarSolicitud({ tipo: 'Vacaciones', ...p, motivo, urgente: false }, empleado, acumuladas, config)
    acumuladas.push({ id: `plan-${i}`, empleadoId: empleado.id, tipo: 'Vacaciones', estado: 'Pendiente', motivo, creada: hoy(), urgente: false, historial: [], ...p })
    return errores
  })
}
