// Reglas de cuentas y accesos (fase 4). Repiten lo que hacen en la base `estado_accesos`,
// `crear_empleado`, `acceso_preparar_invitacion` y `acceso_cambiar` (supabase/10_fase4_acceso.sql),
// para que la demostración se comporte igual y los formularios avisen antes de enviar.
import { DEPARTAMENTOS } from '@/datos/catalogos'
import type { AccionAcceso, Empleado, EstadoAcceso, NuevoEmpleado, Rol } from '@/tipos'
import { esCorreo } from '@/utilidades/texto'
import { validarSupervisor } from './permisos'

/** Vigencia de una invitación (debe coincidir con «Email OTP Expiration» de Supabase Auth). */
export const HORAS_INVITACION = 24
/** Tiempo mínimo entre dos envíos a la misma persona. */
export const MINUTOS_ENTRE_ENVIOS = 2

export interface Invitacion { enviada: string; vence: string; abierta: boolean }

/** Mismo orden de decisión que `estado_accesos()`: una invitación vencida cuenta como «Sin cuenta». */
export function estadoAcceso(fichaActiva: boolean, accesoActivo: boolean, vinculada: boolean, invitacion: Invitacion | null, ahora: Date): EstadoAcceso {
  if (!fichaActiva || !accesoActivo) return 'Acceso desactivado'
  if (vinculada) return 'Cuenta activa'
  if (invitacion?.abierta && new Date(invitacion.vence) > ahora) return 'Invitación pendiente'
  return 'Sin cuenta'
}

/** Qué acciones admite una ficha según su estado (los botones de la pantalla de accesos). */
export function accionesPermitidas(estado: EstadoAcceso, fichaActiva: boolean, esPropia: boolean): AccionAcceso[] {
  if (esPropia) return []
  switch (estado) {
    case 'Sin cuenta': return ['invitar', 'desactivar']
    case 'Invitación pendiente': return ['reenviar', 'desactivar']
    case 'Cuenta activa': return ['desactivar']
    case 'Acceso desactivado': return fichaActiva ? ['reactivar'] : []
  }
}

/** Valida una acción de acceso antes de ejecutarla. Devuelve el mensaje de error o undefined. */
export function errorAccionAcceso(p: {
  accion: AccionAcceso; actorId: string; empleado: Empleado; accesoActivo: boolean; vinculada: boolean
  invitacion: Invitacion | null; motivo: string; ahora: Date
}): string | undefined {
  const { accion, empleado: e, invitacion, ahora } = p
  if (e.id === p.actorId) return 'No puedes invitar ni gestionar tu propia cuenta.'
  if (accion === 'sincronizar') return p.vinculada ? undefined : 'Esta persona todavía no tiene una cuenta en Supabase Auth.'
  if (accion === 'invitar' || accion === 'reenviar') {
    if (!e.activo) return 'La ficha está inactiva: no se puede invitar.'
    if (!p.accesoActivo) return 'El acceso está desactivado: reactívalo antes de invitar.'
    if (p.vinculada) return 'Esta persona ya tiene una cuenta activa.'
    const vigente = invitacion?.abierta && new Date(invitacion.vence) > ahora
    if (vigente && accion === 'invitar') return 'Ya hay una invitación vigente. Usa «Reenviar» si la persona no la recibió.'
    if (invitacion?.abierta && ahora.getTime() - new Date(invitacion.enviada).getTime() < MINUTOS_ENTRE_ENVIOS * 60_000)
      return 'Espera unos minutos antes de reenviar la invitación.'
    return undefined
  }
  const activar = accion === 'reactivar'
  if (p.accesoActivo === activar) return `El acceso ya está ${activar ? 'activo' : 'desactivado'}.`
  if (activar && !e.activo) return 'La ficha está inactiva: actívala antes de reactivar el acceso.'
  if (p.motivo.trim().length < 10) return 'Explica el motivo con al menos 10 caracteres.'
  if (p.motivo.trim().length > 500) return 'El motivo admite hasta 500 caracteres.'
  return undefined
}

/** Errores de una ficha nueva, por campo (los mismos que rechazaría `crear_empleado`). */
export function validarNuevoEmpleado(n: NuevoEmpleado, empleados: Empleado[], cargos: string[], hoy: string): Partial<Record<keyof NuevoEmpleado, string>> {
  const e: Partial<Record<keyof NuevoEmpleado, string>> = {}
  const correo = n.correo.trim().toLowerCase()
  if (n.nombre.trim().length < 3 || n.nombre.trim().length > 120) e.nombre = 'Escribe el nombre completo.'
  if (!esCorreo(correo)) e.correo = 'Escribe un correo válido.'
  else if (empleados.some((x) => x.correo.toLowerCase() === correo)) e.correo = 'Ya existe una ficha con ese correo.'
  if (!cargos.includes(n.cargo)) e.cargo = 'Elige un cargo del catálogo.'
  if (!DEPARTAMENTOS.includes(n.departamento)) e.departamento = 'Elige un departamento.'
  if (!(['trabajador', 'supervisor', 'admin'] as Rol[]).includes(n.rol)) e.rol = 'Elige un rol.'
  const limite = new Date(`${hoy}T00:00:00Z`)
  limite.setUTCDate(limite.getUTCDate() + 90)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n.ingreso) || n.ingreso > limite.toISOString().slice(0, 10)) e.ingreso = 'Revisa la fecha de ingreso.'
  if (!Number.isInteger(n.diasVacaciones) || n.diasVacaciones < 0 || n.diasVacaciones > 60) e.diasVacaciones = 'Indica un número entero entre 0 y 60.'
  const sup = validarSupervisor('nueva-ficha', n.supervisorId, empleados)
  if (sup) e.supervisorId = sup
  return e
}

/** Error al cambiar el rol de una ficha (igual que `cambiar_rol`). */
export function errorCambioRol(actorId: string, empleadoId: string, rol: Rol, empleados: Empleado[]): string | undefined {
  if (empleadoId === actorId) return 'No puedes cambiar tu propio rol.'
  if (!empleados.some((e) => e.id === empleadoId)) return 'La ficha no existe.'
  if (rol === 'trabajador' && empleados.some((e) => e.supervisorId === empleadoId && e.activo)) return 'Reasigna primero a las personas que supervisa.'
  return undefined
}
