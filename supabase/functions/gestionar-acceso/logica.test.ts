// Pruebas SIMULADAS de la Edge Function: Supabase Auth, la base y el correo son dobles de prueba.
// Las reglas de la base (quién puede actuar) se prueban de verdad en supabase/pruebas/fase4.prueba.ts.
import { describe, expect, test } from 'vitest'
import { atender, validarConfiguracion, type Dependencias, type ErrorExterno } from './logica'

const EMPLEADO = '3f2a1b4c-0000-4000-8000-000000000001'
const CFG = { urlActivacion: 'https://portal360-auth.example.netlify.app/activar', horasInvitacion: 24 }

function dobles(o: { usuario?: string | null; errorBase?: ErrorExterno; errorCorreo?: ErrorExterno; errorRecuperar?: ErrorExterno; errorBloqueo?: ErrorExterno; authUser?: string | null; bloquear?: boolean } = {}) {
  const llamadas: string[] = []
  const dep: Dependencias = {
    usuarioDelToken: async (jwt) => { llamadas.push(`token:${jwt}`); return o.usuario === undefined ? 'auth-valeria' : o.usuario },
    rpc: async (f, args) => {
      llamadas.push(`rpc:${f}:${JSON.stringify(args)}`)
      if (o.errorBase) return { data: null, error: o.errorBase }
      if (f === 'acceso_preparar_invitacion') return { data: [{ invitacion_id: 'inv-1', correo: 'ana.prueba@portal360.example', nombre: 'Ana' }], error: null }
      if (f === 'acceso_estado_auth') return { data: [{ auth_user_id: 'auth-luis', bloquear: o.bloquear ?? true }], error: null }
      if (f === 'acceso_cambiar') return { data: o.authUser === undefined ? 'auth-luis' : o.authUser, error: null }
      return { data: 'id', error: null }
    },
    invitar: async (correo, url) => { llamadas.push(`invitar:${correo}:${url}`); return { error: o.errorCorreo ?? null } },
    recuperar: async (correo, url) => { llamadas.push(`recuperar:${correo}:${url}`); return { error: o.errorRecuperar ?? null } },
    bloquear: async (id, b) => { llamadas.push(`bloquear:${id}:${b}`); return { error: o.errorBloqueo ?? null } },
  }
  return { dep, llamadas }
}
const pedir = (cuerpo: unknown, autorizacion: string | null = 'Bearer jwt-valeria', metodo = 'POST') => ({ metodo, autorizacion, cuerpo })

describe('gestionar-acceso (simulada)', () => {
  test('sin token, con token inválido o con otro método no hace nada', async () => {
    for (const [p, estado] of [[pedir({ accion: 'invitar', empleadoId: EMPLEADO }, null), 401], [pedir({ accion: 'invitar', empleadoId: EMPLEADO }, 'Basic x'), 401],
      [pedir({}, 'Bearer x', 'GET'), 405]] as const) {
      const { dep, llamadas } = dobles()
      expect((await atender(p, dep, CFG)).estado).toBe(estado)
      expect(llamadas.filter((l) => !l.startsWith('token'))).toEqual([])
    }
    const { dep, llamadas } = dobles({ usuario: null })
    expect((await atender(pedir({ accion: 'invitar', empleadoId: EMPLEADO }), dep, CFG)).estado).toBe(401)
    expect(llamadas).toEqual(['token:jwt-valeria'])
  })
  test('valida la acción y el id antes de llamar a la base', async () => {
    for (const cuerpo of [{ accion: 'borrar', empleadoId: EMPLEADO }, { accion: 'invitar', empleadoId: '1 or 1=1' }, null, 'texto']) {
      const { dep, llamadas } = dobles()
      expect((await atender(pedir(cuerpo), dep, CFG)).estado).toBe(400)
      expect(llamadas.some((l) => l.startsWith('rpc'))).toBe(false)
    }
  })
  test('el actor es siempre el del token, nunca uno enviado por el navegador', async () => {
    const { dep, llamadas } = dobles()
    await atender(pedir({ accion: 'desactivar', empleadoId: EMPLEADO, motivo: 'Motivo suficiente', p_actor_auth: 'auth-luis', actor: 'otro' }), dep, CFG)
    expect(llamadas.find((l) => l.startsWith('rpc:acceso_cambiar'))).toContain('"p_actor_auth":"auth-valeria"')
  })
  test('invitar: reserva en la base (con la vigencia del servidor) y después envía con la URL del servidor', async () => {
    const { dep, llamadas } = dobles()
    const r = await atender(pedir({ accion: 'invitar', empleadoId: EMPLEADO, redirectTo: 'https://malicioso.example', p_horas: 999 }), dep, CFG)
    expect(r).toEqual({ estado: 200, cuerpo: { ok: true, mensaje: 'Invitación enviada a ana.prueba@portal360.example.' } })
    expect(llamadas.slice(1).map((l) => l.split(':').slice(0, 2).join(':'))).toEqual(['rpc:acceso_preparar_invitacion', 'invitar:ana.prueba@portal360.example'])
    expect(llamadas[1]).toContain('"p_horas":24')
    expect(llamadas[2]).toBe(`invitar:ana.prueba@portal360.example:${CFG.urlActivacion}`)
  })
  test('si la persona ya tenía cuenta en Auth, recibe un enlace para crear su contraseña (la reserva la vincula)', async () => {
    const { dep, llamadas } = dobles({ errorCorreo: { message: 'A user with this email address has already been registered', status: 422, code: 'email_exists' } })
    const r = await atender(pedir({ accion: 'reenviar', empleadoId: EMPLEADO }), dep, CFG)
    expect(r.estado).toBe(200)
    expect(r.cuerpo.mensaje).toMatch(/Ya tenía una cuenta/)
    expect(llamadas.at(-1)).toBe(`recuperar:ana.prueba@portal360.example:${CFG.urlActivacion}`)
    expect(llamadas.some((l) => l.startsWith('rpc:acceso_anular_invitacion'))).toBe(false)
  })
  test('si la base lo rechaza (no es RR. HH., es su propia cuenta…) no se envía ningún correo', async () => {
    const { dep, llamadas } = dobles({ errorBase: { message: 'No puedes invitar ni gestionar tu propia cuenta.', code: '42501' } })
    const r = await atender(pedir({ accion: 'invitar', empleadoId: EMPLEADO }), dep, CFG)
    expect(r.estado).toBe(403)
    expect(r.cuerpo.mensaje).toMatch(/propia cuenta/)
    expect(llamadas.some((l) => l.startsWith('invitar'))).toBe(false)
  })
  test('si el correo falla (sin SMTP) no informa éxito y la reserva queda «Fallida»', async () => {
    const { dep, llamadas } = dobles({ errorCorreo: { message: 'Email address not authorized', status: 400 } })
    const r = await atender(pedir({ accion: 'reenviar', empleadoId: EMPLEADO }), dep, CFG)
    expect(r.estado).toBe(502)
    expect(r.cuerpo.ok).toBe(false)
    expect(r.cuerpo.mensaje).toMatch(/SMTP/)
    expect(llamadas.at(-1)).toBe('rpc:acceso_anular_invitacion:{"p_actor_auth":"auth-valeria","p_invitacion":"inv-1"}')
  })
  test('si también falla el enlace para quien ya tenía cuenta, la reserva queda «Fallida»', async () => {
    const { dep, llamadas } = dobles({ errorCorreo: { message: 'already registered', status: 422 }, errorRecuperar: { message: 'Error sending recovery email' } })
    expect((await atender(pedir({ accion: 'invitar', empleadoId: EMPLEADO }), dep, CFG)).estado).toBe(502)
    expect(llamadas.at(-1)).toMatch(/^rpc:acceso_anular_invitacion/)
  })
  test('desactivar: primero la base, luego bloquea la cuenta en Auth', async () => {
    const { dep, llamadas } = dobles()
    const r = await atender(pedir({ accion: 'desactivar', empleadoId: EMPLEADO, motivo: 'Fin del contrato ficticio' }), dep, CFG)
    expect(r.estado).toBe(200)
    expect(llamadas.slice(1).map((l) => l.split(':')[0] + ':' + l.split(':')[1])).toEqual(['rpc:acceso_cambiar', 'bloquear:auth-luis'])
    expect(llamadas.at(-1)).toBe('bloquear:auth-luis:true')
  })
  test('reactivar desbloquea; sin cuenta creada no llama a Auth; un fallo de Auth se informa', async () => {
    let { dep, llamadas } = dobles()
    await atender(pedir({ accion: 'reactivar', empleadoId: EMPLEADO, motivo: 'Regreso confirmado' }), dep, CFG)
    expect(llamadas.at(-1)).toBe('bloquear:auth-luis:false');
    ({ dep, llamadas } = dobles({ authUser: null }))
    await atender(pedir({ accion: 'desactivar', empleadoId: EMPLEADO, motivo: 'Invitación por error' }), dep, CFG)
    expect(llamadas.some((l) => l.startsWith('bloquear'))).toBe(false);
    ({ dep } = dobles({ errorBloqueo: { message: 'User not found' } }))
    const r = await atender(pedir({ accion: 'desactivar', empleadoId: EMPLEADO, motivo: 'Fin del contrato ficticio' }), dep, CFG)
    expect(r.cuerpo.aviso).toMatch(/no se pudo bloquear.*Reintentar en Supabase Auth/)
  })
  test('sincronizar: aplica en Auth lo que dice la base, se puede repetir y no pide motivo', async () => {
    for (const bloquear of [true, false]) {
      const { dep, llamadas } = dobles({ bloquear })
      const r = await atender(pedir({ accion: 'sincronizar', empleadoId: EMPLEADO }), dep, CFG)
      expect(r.estado).toBe(200)
      expect(llamadas.slice(1).map((l) => l.split(':').slice(0, 2).join(':'))).toEqual(['rpc:acceso_estado_auth', 'bloquear:auth-luis'])
      expect(llamadas.at(-1)).toBe(`bloquear:auth-luis:${bloquear}`)
    }
    const { dep } = dobles({ errorBloqueo: { message: 'timeout' } })
    const r = await atender(pedir({ accion: 'sincronizar', empleadoId: EMPLEADO }), dep, CFG)
    expect(r).toMatchObject({ estado: 502, cuerpo: { ok: false } })
    const rechazo = dobles({ errorBase: { message: 'Esta acción es exclusiva de Recursos Humanos.', code: '42501' } })
    expect((await atender(pedir({ accion: 'sincronizar', empleadoId: EMPLEADO }), rechazo.dep, CFG)).estado).toBe(403)
    expect(rechazo.llamadas.some((l) => l.startsWith('bloquear'))).toBe(false)
  })
  test('una excepción de Auth (red caída) se trata como fallo, no como éxito', async () => {
    const { dep } = dobles()
    dep.bloquear = async () => { throw new Error('fetch failed') }
    const r = await atender(pedir({ accion: 'desactivar', empleadoId: EMPLEADO, motivo: 'Fin del contrato ficticio' }), dep, CFG)
    expect(r.cuerpo.aviso).toMatch(/fetch failed/)
  })
  test('la configuración exige https y la ruta exacta /activar', () => {
    expect(validarConfiguracion(CFG)).toBeNull()
    expect(validarConfiguracion({ ...CFG, urlActivacion: 'http://portal.example/activar' })).toMatch(/https/)
    expect(validarConfiguracion({ ...CFG, urlActivacion: 'https://portal.example/activar?next=https://x' })).toMatch(/activar/)
    expect(validarConfiguracion({ ...CFG, urlActivacion: 'no es url' })).toMatch(/válida/)
    expect(validarConfiguracion({ ...CFG, horasInvitacion: 0 })).toMatch(/168/)
  })
  test('sin configuración válida no actúa', async () => {
    const { dep, llamadas } = dobles()
    expect((await atender(pedir({ accion: 'invitar', empleadoId: EMPLEADO }), dep, { ...CFG, urlActivacion: '' })).estado).toBe(500)
    expect(llamadas).toEqual([])
  })
})
