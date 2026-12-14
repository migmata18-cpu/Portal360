// Traducción de respuestas de Supabase a mensajes claros en español. Nunca muestra tokens ni claves.

export type EstadoCuenta = 'activa' | 'sin_ficha' | 'inactiva' | 'desactivada'

/** Mensaje para una cuenta que no puede entrar (resultado de mi_cuenta()). */
export function mensajeCuenta(estado: Exclude<EstadoCuenta, 'activa'>): string {
  switch (estado) {
    case 'sin_ficha': return 'Tu cuenta no está vinculada a ninguna ficha de empleado. Comunícate con Recursos Humanos.'
    case 'inactiva': return 'Tu ficha de empleado está inactiva. Comunícate con Recursos Humanos.'
    case 'desactivada': return 'Tu acceso a Portal360 fue desactivado. Comunícate con Recursos Humanos.'
  }
}

export function esEstadoCuenta(v: unknown): v is EstadoCuenta {
  return v === 'activa' || v === 'sin_ficha' || v === 'inactiva' || v === 'desactivada'
}

interface ErrorAuth { message?: string; code?: string; status?: number }

/** Errores de Supabase Auth (inicio de sesión, recuperación, cambio de contraseña). */
export function mensajeAuth(e: ErrorAuth | null | undefined): string {
  const codigo = e?.code ?? ''
  const texto = (e?.message ?? '').toLowerCase()
  // Mismo mensaje para correo inexistente y contraseña incorrecta: no revela qué cuentas existen.
  if (codigo === 'invalid_credentials' || texto.includes('invalid login credentials')) return 'El correo o la contraseña no son correctos.'
  if (codigo === 'email_not_confirmed') return 'Tu cuenta aún no está activada. Usa el enlace de la invitación que recibiste.'
  if (codigo === 'user_banned' || texto.includes('banned')) return 'Tu acceso a Portal360 fue desactivado. Comunícate con Recursos Humanos.'
  if (codigo === 'signup_disabled' || texto.includes('signups not allowed')) return 'El registro público está desactivado. Solo Recursos Humanos puede invitar nuevas cuentas.'
  if (codigo === 'same_password') return 'La nueva contraseña debe ser distinta de la anterior.'
  if (codigo === 'weak_password' || texto.includes('password should')) return 'La contraseña no cumple los requisitos de seguridad. Usa al menos 10 caracteres con letras y números.'
  if (codigo === 'over_request_rate_limit' || codigo === 'over_email_send_rate_limit' || e?.status === 429 || texto.includes('rate limit'))
    return 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.'
  if (codigo === 'session_not_found' || codigo === 'session_expired' || texto.includes('auth session missing'))
    return 'Tu sesión expiró. Inicia sesión de nuevo.'
  if (texto.includes('failed to fetch') || texto.includes('network')) return 'No hay conexión con el servidor. Revisa tu conexión a internet.'
  return 'No se pudo completar la operación. Inténtalo de nuevo.'
}

/** Errores de los enlaces de invitación o recuperación (vienen en el fragmento #error=… de la URL). */
export function errorDeEnlace(hash: string): string | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  if (!p.get('error') && !p.get('error_code')) return null
  if (p.get('error_code') === 'otp_expired') return 'El enlace venció o ya se usó. Pide a Recursos Humanos una nueva invitación o solicita otra recuperación de contraseña.'
  return 'El enlace no es válido. Pide a Recursos Humanos una nueva invitación o solicita otra recuperación de contraseña.'
}

/** Códigos de error que la base devuelve con un mensaje ya preparado para mostrarse. */
const CODIGOS_CON_MENSAJE = new Set(['42501', 'P0002', '23514', '23505', '22023', '23503', 'P0001', '23P01'])

/** Mensajes técnicos de PostgreSQL (restricciones, columnas, RLS): nunca se muestran tal cual. */
const TECNICO = /violates|constraint|relation "|column "|null value|row-level security|syntax|invalid input/i

/** Texto claro para los errores técnicos más comunes, según su código. */
const POR_CODIGO: Record<string, string> = {
  '42501': 'No tienes permiso para realizar esta acción.',
  '23505': 'Ese registro ya existe.',
  '23514': 'Algún dato está fuera de los límites permitidos. Revisa el formulario.',
  '23502': 'Faltan datos obligatorios. Revisa el formulario.',
  '23503': 'Uno de los registros relacionados ya no existe. Actualiza la página.',
  '23P01': 'Las fechas se solapan con otro registro existente.',
  '22P02': 'Hay un valor que no es válido. Revisa el formulario.',
}

/** Errores de las funciones de la base (PostgREST). */
export function mensajeBase(e: { message?: string; code?: string } | null | undefined): string {
  if (e?.code && e.message && TECNICO.test(e.message) && POR_CODIGO[e.code]) return POR_CODIGO[e.code]
  if (e?.code && CODIGOS_CON_MENSAJE.has(e.code) && e.message && !TECNICO.test(e.message)) return e.message
  if (e?.code === 'PGRST301' || e?.code === 'PGRST303') return 'Tu sesión expiró. Inicia sesión de nuevo.'
  if ((e?.message ?? '').toLowerCase().includes('failed to fetch')) return 'No hay conexión con el servidor. Revisa tu conexión a internet.'
  return 'No se pudo completar la acción. Inténtalo de nuevo.'
}
