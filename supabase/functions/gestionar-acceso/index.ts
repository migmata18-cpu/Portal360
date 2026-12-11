// Edge Function «gestionar-acceso» (Deno, Supabase). Invita, reenvía, desactiva, reactiva y
// sincroniza (vuelve a aplicar en Auth el bloqueo que indica la base) las cuentas.
// La clave service_role la pone Supabase en el entorno de la función: nunca llega al navegador.
//
// Variables (Supabase → Edge Functions → Secrets):
//   PORTAL360_URL_ACTIVACION   https://<sitio autenticado>/activar   (obligatoria)
//   PORTAL360_ORIGENES         orígenes permitidos para CORS, separados por comas (obligatoria)
//   PORTAL360_HORAS_INVITACION 24 por defecto (debe coincidir con «Email OTP Expiration» de Auth)
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las define Supabase automáticamente.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { atender } from './logica.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const ORIGENES = (Deno.env.get('PORTAL360_ORIGENES') ?? '').split(',').map((o) => o.trim()).filter(Boolean)
const configuracion = {
  urlActivacion: Deno.env.get('PORTAL360_URL_ACTIVACION') ?? '',
  horasInvitacion: Number(Deno.env.get('PORTAL360_HORAS_INVITACION') ?? '24'),
}

Deno.serve(async (req) => {
  const origen = req.headers.get('Origin') ?? ''
  const cors: Record<string, string> = ORIGENES.includes(origen)
    ? { 'Access-Control-Allow-Origin': origen, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
    : {}
  if (req.method === 'OPTIONS') return new Response(null, { status: ORIGENES.includes(origen) ? 204 : 403, headers: cors })
  if (origen && !ORIGENES.includes(origen)) return Response.json({ ok: false, mensaje: 'Origen no permitido.' }, { status: 403 })

  const cuerpo = await req.json().catch(() => null)
  const r = await atender({ metodo: req.method, autorizacion: req.headers.get('Authorization'), cuerpo }, {
    usuarioDelToken: async (jwt) => {
      const { data, error } = await admin.auth.getUser(jwt)
      return error ? null : (data.user?.id ?? null)
    },
    rpc: async (funcion, args) => {
      const { data, error } = await admin.rpc(funcion, args)
      return { data, error: error ? { message: error.message, code: error.code } : null }
    },
    invitar: async (correo, redirigirA) => {
      const { error } = await admin.auth.admin.inviteUserByEmail(correo, { redirectTo: redirigirA })
      return { error: error ? { message: error.message, status: error.status, code: error.code } : null }
    },
    recuperar: async (correo, redirigirA) => {
      const { error } = await admin.auth.resetPasswordForEmail(correo, { redirectTo: redirigirA })
      return { error: error ? { message: error.message, status: error.status, code: error.code } : null }
    },
    bloquear: async (id, bloquear) => {
      const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: bloquear ? '876000h' : 'none' })
      return { error: error ? { message: error.message, status: error.status } : null }
    },
  }, configuracion)
  return Response.json(r.cuerpo, { status: r.estado, headers: cors })
})
