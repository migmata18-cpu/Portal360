// Lógica de la Edge Function «gestionar-acceso», separada del servidor de Deno para poder probarla.
// No usa variables globales de Deno ni de Node: recibe todo lo que necesita como dependencias.
//
// Seguridad, en este orden:
//   1. Solo POST, con un JWT de sesión de Supabase Auth (verificado con Auth, no decodificado a mano).
//   2. La base vuelve a comprobar que esa persona es de RR. HH. activa y que no actúa sobre sí misma
//      (funciones acceso_* de 10_fase4_acceso.sql, ejecutables solo con service_role).
//   3. El enlace de invitación apunta siempre a la URL configurada en el servidor; el navegador
//      no puede elegir a dónde redirige.
//   4. La invitación se reserva en la base ANTES de enviar el correo (con candado), así dos envíos
//      simultáneos no pueden pasar los dos. Si el envío falla, la reserva queda «Fallida».
//   5. Desactivar: primero la base (bloqueo inmediato de los datos), después Auth. Si Auth falla,
//      la acción «sincronizar» vuelve a aplicar en Auth lo que dice la base; se puede repetir.

export type Accion = 'invitar' | 'reenviar' | 'desactivar' | 'reactivar' | 'sincronizar'

export interface ErrorExterno { message: string; code?: string; status?: number }

export interface Dependencias {
  /** Valida el JWT con Supabase Auth y devuelve el id de la persona, o null si no es válido. */
  usuarioDelToken(jwt: string): Promise<string | null>
  /** Llama a una función de la base con service_role. */
  rpc(funcion: string, args: Record<string, unknown>): Promise<{ data: unknown; error: ErrorExterno | null }>
  /** auth.admin.inviteUserByEmail */
  invitar(correo: string, redirigirA: string): Promise<{ error: ErrorExterno | null }>
  /** auth.resetPasswordForEmail: para quien ya tenía una cuenta en Auth sin vincular. */
  recuperar(correo: string, redirigirA: string): Promise<{ error: ErrorExterno | null }>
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
const ACCIONES: Accion[] = ['invitar', 'reenviar', 'desactivar', 'reactivar', 'sincronizar']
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
    const prep = await dep.rpc('acceso_preparar_invitacion', { p_actor_auth: actor, p_empleado: empleadoId, p_reenvio: accion === 'reenviar', p_horas: cfg.horasInvitacion })
    if (prep.error) return errorDeBase(prep.error)
    const fila = (Array.isArray(prep.data) ? prep.data[0] : prep.data) as { invitacion_id?: string; correo?: string } | undefined
    if (!fila?.correo || !fila.invitacion_id) return responder(500, 'No se pudo leer el correo de la ficha.')
    const anular = () => dep.rpc('acceso_anular_invitacion', { p_actor_auth: actor, p_invitacion: fila.invitacion_id }).catch(() => null)

    let envio = await dep.invitar(fila.correo, cfg.urlActivacion).catch((e: unknown) => ({ error: { message: String(e) } as ErrorExterno }))
    let yaTeniaCuenta = false
    if (envio.error && yaRegistrado(envio.error)) {
      // La persona ya tenía una cuenta en Auth (por ejemplo, abrió un enlace viejo que no la vinculó).
      // Se le envía un enlace para crear su contraseña; al entrar, la invitación reservada la vincula.
      yaTeniaCuenta = true
      envio = await dep.recuperar(fila.correo, cfg.urlActivacion).catch((e: unknown) => ({ error: { message: String(e) } as ErrorExterno }))
    }
    if (envio.error) {
      // No se inventa un éxito: la invitación reservada queda «Fallida» y no existe ningún enlace nuevo.
      await anular()
      const sinSmtp = /not authorized|smtp|sending|rate limit|email/i.test(envio.error.message)
      return responder(502, sinSmtp
        ? `Supabase no pudo enviar el correo (${envio.error.message}). Revisa la configuración de SMTP y los límites de envío.`
        : `Supabase Auth rechazó la invitación: ${envio.error.message}`)
    }
    const texto = accion === 'reenviar' ? `Invitación reenviada a ${fila.correo}.` : `Invitación enviada a ${fila.correo}.`
    return responder(200, yaTeniaCuenta ? `${texto} Ya tenía una cuenta en Supabase Auth: recibirá un enlace para crear su contraseña.` : texto)
  }

  if (accion === 'sincronizar') {
    const est = await dep.rpc('acceso_estado_auth', { p_actor_auth: actor, p_empleado: empleadoId })
    if (est.error) return errorDeBase(est.error)
    const fila = (Array.isArray(est.data) ? est.data[0] : est.data) as { auth_user_id?: string; bloquear?: boolean } | undefined
    if (!fila?.auth_user_id || typeof fila.bloquear !== 'boolean') return responder(500, 'No se pudo leer el estado de la cuenta.')
    const b = await dep.bloquear(fila.auth_user_id, fila.bloquear).catch((e: unknown) => ({ error: { message: String(e) } as ErrorExterno }))
    if (b.error) return responder(502, `Supabase Auth sigue sin responder (${b.error.message}). Inténtalo de nuevo en unos minutos.`)
    return responder(200, fila.bloquear ? 'La cuenta quedó bloqueada también en Supabase Auth.' : 'La cuenta quedó desbloqueada también en Supabase Auth.')
  }

  const motivo = typeof c.motivo === 'string' ? c.motivo : ''
  const activar = accion === 'reactivar'
  // Primero la base (el bloqueo de datos es inmediato); después Auth (impide entrar y renovar la sesión).
  const cambio = await dep.rpc('acceso_cambiar', { p_actor_auth: actor, p_empleado: empleadoId, p_activo: activar, p_motivo: motivo })
  if (cambio.error) return errorDeBase(cambio.error)
  const authUserId = typeof cambio.data === 'string' ? cambio.data : null
  if (authUserId) {
    const b = await dep.bloquear(authUserId, !activar).catch((e: unknown) => ({ error: { message: String(e) } as ErrorExterno }))
    if (b.error) {
      return responder(200, activar ? 'Acceso reactivado en Portal360.' : 'Acceso desactivado en Portal360.',
        activar
          ? `La cuenta sigue bloqueada en Supabase Auth (${b.error.message}): usa «Reintentar en Supabase Auth».`
          : `La base ya no le muestra nada, pero no se pudo bloquear la cuenta en Supabase Auth (${b.error.message}): usa «Reintentar en Supabase Auth».`)
    }
  }
  return responder(200, activar ? 'Acceso reactivado.' : 'Acceso desactivado. La persona ya no puede ver ni hacer nada en Portal360.')
}

/** Supabase Auth responde así cuando el correo ya tiene una cuenta confirmada. */
function yaRegistrado(e: ErrorExterno) {
  return e.code === 'email_exists' || (e.status === 422 && /already (been )?registered/i.test(e.message))
}
