// Edge Function «motor-calculo» (Deno, Supabase). Fase 5.
// Registra los cálculos definitivos de bonos y las estimaciones vacacionales revisadas.
// Solo RR. HH. con ficha y acceso activos; el monto lo calcula SIEMPRE el servidor.
//
// La lógica vive en src/servidor/motor.ts (con pruebas). «npm run motor» la empaqueta en
// motor.generado.js junto con las reglas de src/dominio: no edites ese archivo a mano.
//
// Usa los mismos secretos que gestionar-acceso (PORTAL360_ORIGENES). SUPABASE_URL y
// SUPABASE_SERVICE_ROLE_KEY las define Supabase automáticamente: nunca llegan al navegador.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { atenderMotor, hoyCaracas, leerDatos } from './motor.generado.js'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const ORIGENES = (Deno.env.get('PORTAL360_ORIGENES') ?? '').split(',').map((o) => o.trim()).filter(Boolean)

Deno.serve(async (req) => {
  const origen = req.headers.get('Origin') ?? ''
  const cors: Record<string, string> = ORIGENES.includes(origen)
    ? { 'Access-Control-Allow-Origin': origen, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
    : {}
  if (req.method === 'OPTIONS') return new Response(null, { status: ORIGENES.includes(origen) ? 204 : 403, headers: cors })
  if (origen && !ORIGENES.includes(origen)) return Response.json({ ok: false, mensaje: 'Origen no permitido.' }, { status: 403 })

  const cuerpo = await req.json().catch(() => null)
  const r = await atenderMotor({ metodo: req.method, autorizacion: req.headers.get('Authorization'), cuerpo }, {
    usuarioDelToken: async (jwt: string) => {
      const { data, error } = await admin.auth.getUser(jwt)
      return error ? null : (data.user?.id ?? null)
    },
    fichaRRHH: async (authId: string) => {
      const { data } = await admin.from('empleados').select('id')
        .eq('auth_user_id', authId).eq('activo', true).eq('acceso_activo', true).eq('rol', 'admin').maybeSingle()
      return (data?.id as string | undefined) ?? null
    },
    leerDatos: () => leerDatos(admin, { servidor: true }),
    rpc: async (funcion: string, args: Record<string, unknown>) => {
      const { data, error } = await admin.rpc(funcion, args)
      return { data, error: error ? { message: error.message, code: error.code } : null }
    },
    hoy: () => hoyCaracas(),
  })
  return Response.json(r.cuerpo, { status: r.estado, headers: cors })
})
