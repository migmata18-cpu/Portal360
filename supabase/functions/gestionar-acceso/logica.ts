// Lógica de la Edge Function «gestionar-acceso», separada del servidor de Deno para poder probarla.
// No usa variables globales de Deno ni de Node: recibe todo lo que necesita como dependencias.
//
// Seguridad, en este orden:
//   1. Solo POST, con un JWT de sesión de Supabase Auth (verificado con Auth, no decodificado a mano).
//   2. La base vuelve a comprobar que esa persona es de RR. HH. activa y que no actúa sobre sí misma
//      (funciones acceso_* de 10_fase4_acceso.sql, ejecutables solo con service_role).
//   3. El enlace de invitación apunta siempre a la URL configurada en el servidor; el navegador
//      no puede elegir a dónde redirige.

export type Accion = 'invitar' | 'reenviar' | 'desactivar' | 'reactivar'

export interface ErrorExterno { message: string; code?: string; status?: number }

export interface Dependencias {
  /** Valida el JWT con Supabase Auth y devuelve el id de la persona, o null si no es válido. */
  usuarioDelToken(jwt: string): Promise<string | null>
  /** Llama a una función de la base con service_role. */
  rpc(funcion: string, args: Record<string, unknown>): Promise<{ data: unknown; error: ErrorExterno | null }>
  /** auth.admin.inviteUserByEmail */
  invitar(correo: string, redirigirA: string): Promise<{ error: ErrorExterno | null }>
  /** Bloquea (o desbloquea) la cuenta en Supabase Auth: impide iniciar sesión y renovar la sesión. */
  bloquear(authUserId: string, bloquear: boolean): Promise<{ error: ErrorExterno | null }>
}

export interface Configuracion {
  /** URL de la página /activar de Portal360 (debe estar en Redirect URLs de Supabase). */
  urlActivacion: string
  /** Vigencia registrada de la invitación; debe coincidir con la caducidad del enlace en Auth. */
  horasInvitacion: number
}

export interface Peticion { metodo: string; autorizacion: string | null; cuerpo: unknown }
export interface Respuesta { estado: number; cuerpo: { ok: boolean; mensaje: string; aviso?: string } }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ACCIONES: Accion[] = ['invitar', 'reenviar', 'desactivar', 'reactivar']
const responder = (estado: number, mensaje: string, aviso?: string): Respuesta => ({ estado, cuerpo: { ok: estado < 300, mensaje, ...(aviso ? { aviso } : {}) } })

/** Traduce el error de una función de la base a una respuesta HTTP con su mensaje (que ya está en español). */
function errorDeBase(e: ErrorExterno): Respuesta {
  const estado = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '23514' || e.code === '23505' ? 409 : e.code === '22023' ? 400 : 500
  return responder(estado, estado === 500 ? 'Error de la base de datos. Inténtalo de nuevo.' : e.message)
}

export function validarConfiguracion(c: Configuracion): string | null {
  let url: URL
  try {
    url = new URL(c.urlActivacion)
  } catch {
    return 'PORTAL360_URL_ACTIVACION no es una URL válida.'
  }
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') return 'PORTAL360_URL_ACTIVACION debe usar https.'
  if (url.pathname !== '/activar' || url.search || url.hash) return 'PORTAL360_URL_ACTIVACION debe terminar exactamente en /activar.'
  if (!Number.isInteger(c.horasInvitacion) || c.horasInvitacion < 1 || c.horasInvitacion > 168) return 'La vigencia de la invitación debe estar entre 1 y 168 horas.'
  return null
}

export async function atender(p: Peticion, dep: Dependencias, cfg: Configuracion): Promise<Respuesta> {
  if (p.metodo !== 'POST') return responder(405, 'Método no permitido.')
  const problema = validarConfiguracion(cfg)
  if (problema) return responder(500, `La función no está configurada: ${problema}`)

  const jwt = /^Bearer (\S+)$/.exec(p.autorizacion ?? '')?.[1]
  if (!jwt) return responder(401, 'Inicia sesión para continuar.')
  const actor = await dep.usuarioDelToken(jwt).catch(() => null)
  if (!actor) return responder(401, 'Tu sesión no es válida o expiró. Inicia sesión de nuevo.')

  const c = (p.cuerpo && typeof p.cuerpo === 'object' ? p.cuerpo : {}) as Record<string, unknown>
  const accion = c.accion as Accion
  const empleadoId = c.empleadoId
  if (!ACCIONES.includes(accion)) return responder(400, 'Acción no válida.')
  if (typeof empleadoId !== 'string' || !UUID.test(empleadoId)) return responder(400, 'Ficha no válida.')

  if (accion === 'invitar' || accion === 'reenviar') {
    const prep = await dep.rpc('acceso_preparar_invitacion', { p_actor_auth: actor, p_empleado: empleadoId, p_reenvio: accion === 'reenviar' })
    if (prep.error) return errorDeBase(prep.error)
    const fila = (Array.isArray(prep.data) ? prep.data[0] : prep.data) as { correo?: string } | undefined
    if (!fila?.correo) return responder(500, 'No se pudo leer el correo de la ficha.')

    const envio = await dep.invitar(fila.correo, cfg.urlActivacion)
    if (envio.error) {
      // No se inventa un éxito: si Auth o el correo fallan, no se registra la invitación.
      const sinSmtp = /not authorized|smtp|sending|rate limit|email/i.test(envio.error.message)
      return responder(502, sinSmtp
        ? `Supabase no pudo enviar el correo (${envio.error.message}). Revisa la configuración de SMTP y los límites de envío.`
        : `Supabase Auth rechazó la invitación: ${envio.error.message}`)
    }
    const reg = await dep.rpc('acceso_registrar_invitacion', { p_actor_auth: actor, p_empleado: empleadoId, p_horas: cfg.horasInvitacion })
    if (reg.error) return responder(500, 'El correo se envió, pero no se pudo registrar la invitación. Avisa al administrador del proyecto.')
    return responder(200, accion === 'reenviar' ? `Invitación reenviada a ${fila.correo}.` : `Invitación enviada a ${fila.correo}.`)
  }

  const motivo = typeof c.motivo === 'string' ? c.motivo : ''
  const activar = accion === 'reactivar'
  // Primero la base (el bloqueo de datos es inmediato); después Auth (impide entrar y renovar la sesión).
  const cambio = await dep.rpc('acceso_cambiar', { p_actor_auth: actor, p_empleado: empleadoId, p_activo: activar, p_motivo: motivo })
  if (cambio.error) return errorDeBase(cambio.error)
  const authUserId = typeof cambio.data === 'string' ? cambio.data : null
  if (authUserId) {
    const b = await dep.bloquear(authUserId, !activar)
    if (b.error) {
      return responder(200, activar ? 'Acceso reactivado en Portal360.' : 'Acceso desactivado en Portal360.',
        activar
          ? `La cuenta sigue bloqueada en Supabase Auth (${b.error.message}): desbloquéala desde el panel.`
          : `La base ya no le muestra nada, pero no se pudo bloquear la cuenta en Supabase Auth (${b.error.message}).`)
    }
  }
  return responder(200, activar ? 'Acceso reactivado.' : 'Acceso desactivado. La persona ya no puede ver ni hacer nada en Portal360.')
}
