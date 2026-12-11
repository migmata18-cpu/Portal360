// Operaciones de Supabase Auth usadas por las pantallas de acceso. Solo funcionan en modo autenticado.
// La contraseña viaja directamente a Supabase Auth: Portal360 no la guarda ni la registra.
import { ENTORNO } from './entorno'
import { obtenerCliente } from './cliente'
import { problemaClave } from './destino'
import { mensajeAuth } from './mensajes'

export class ErrorAutenticacion extends Error {}

/** URL de la página /activar en el sitio actual (debe estar en Redirect URLs de Supabase). */
export const urlActivacion = () => `${window.location.origin}/activar`

export async function iniciarSesion(correo: string, clave: string): Promise<void> {
  const cliente = await obtenerCliente()
  const { error } = await cliente.auth.signInWithPassword({ email: correo.trim().toLowerCase(), password: clave })
  if (error) throw new ErrorAutenticacion(mensajeAuth(error))
}

/** Siempre responde igual, exista o no la cuenta: no revela qué correos están registrados. */
export async function solicitarRecuperacion(correo: string): Promise<void> {
  const cliente = await obtenerCliente()
  const { error } = await cliente.auth.resetPasswordForEmail(correo.trim().toLowerCase(), { redirectTo: urlActivacion() })
  // Solo se informan los límites de envío y la falta de conexión; el resto se oculta.
  if (error && (error.status === 429 || /rate limit|fetch|network/i.test(error.message))) throw new ErrorAutenticacion(mensajeAuth(error))
}

/** Define la contraseña desde un enlace de invitación o de recuperación (requiere la sesión del enlace). */
export async function establecerClave(clave: string, confirmacion: string): Promise<void> {
  const problema = problemaClave(clave, confirmacion)
  if (problema) throw new ErrorAutenticacion(problema)
  const cliente = await obtenerCliente()
  const { data } = await cliente.auth.getSession()
  if (!data.session) throw new ErrorAutenticacion('El enlace venció o ya se usó. Solicita uno nuevo.')
  const { error } = await cliente.auth.updateUser({ password: clave })
  if (error) throw new ErrorAutenticacion(mensajeAuth(error))
}

/** Cierra la sesión en este navegador y revoca el token de renovación en Supabase. */
export async function cerrarSesion(): Promise<void> {
  const cliente = await obtenerCliente()
  await cliente.auth.signOut({ scope: 'local' })
}

export const configuracionValida = () => ENTORNO.modo === 'autenticado' && !ENTORNO.problema
