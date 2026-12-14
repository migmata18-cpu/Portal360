// Fase 4 (SIMULADAS): repositorio autenticado y mensajes, con un cliente de Supabase FALSO.
// No hay red ni proyecto real: comprueban qué pide la aplicación y cómo interpreta las respuestas.
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccesoDenegado, ErrorPortal } from '@/datos/repositorio'
import { modoAutenticado, obtenerCliente } from './cliente'
import { errorDeEnlace, mensajeAuth, mensajeBase } from './mensajes'
import { crearRepositorioSupabase } from './repositorioSupabase'

const EMP = {
  id: 'u-1', nombre: 'Valeria Rojas', correo: 'valeria.rojas@portal360.example', rol: 'admin', supervisor_id: null, ingreso: '2022-01-01',
  dias_vacaciones: 18, activo: true, avatar_color: null, avatar_estilo: null, cargos: { nombre: 'Gerente de RR. HH.' }, departamentos: { nombre: 'Recursos Humanos' },
}

function falso(cuenta: Record<string, unknown>, empleados = [EMP], invocar?: (n: string, o: unknown) => unknown) {
  const llamadas: { tipo: string; nombre: string; args?: unknown }[] = []
  // Consulta encadenable (select/order/range/eq) que responde con los datos indicados, como PostgREST.
  const consulta = (datos: unknown[]) => {
    const q = { select: () => q, order: () => q, eq: () => q, maybeSingle: () => q, range: (a: number) => q.desde(a), desde: (a: number) => ({ ...q, then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: datos.slice(a, a + 1000), error: null }).then(ok) }),
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: datos, error: null }).then(ok) }
    return q
  }
  const cliente = {
    rpc: async (nombre: string, args?: unknown) => {
      llamadas.push({ tipo: 'rpc', nombre, args })
      if (nombre === 'mi_cuenta') return { data: [cuenta], error: null }
      if (nombre === 'estado_accesos') return { data: [{ empleado_id: 'u-2', estado: 'Invitación pendiente', acceso_activo: true, invitacion_enviada_en: 'a', invitacion_vence_en: 'b', invitacion_vencida: false, ultimo_acceso: null }], error: null }
      if (nombre === 'cambiar_rol') return { data: null, error: { code: '42501', message: 'No puedes cambiar tu propio rol.' } }
      return { data: null, error: null }
    },
    from: (tabla: string) => {
      llamadas.push({ tipo: 'from', nombre: tabla })
      if (tabla === 'empleados') return consulta(empleados)
      if (tabla === 'cargos') return consulta([{ id: 7, nombre: 'Gerente de RR. HH.' }])
      if (tabla === 'departamentos') return consulta([{ id: 1, nombre: 'Recursos Humanos' }])
      return consulta([])
    },
    functions: { invoke: async (n: string, o: unknown) => { llamadas.push({ tipo: 'funcion', nombre: n, args: o }); return invocar ? invocar(n, o) : { data: { ok: true, mensaje: 'ok' }, error: null } } },
  }
  return { cliente: cliente as unknown as SupabaseClient, llamadas }
}

// Claves FICTICIAS: la URL no existe y la clave publicable no es de ningún proyecto.
const FICTICIO = { url: 'https://proyectoficticio0000.supabase.co', clave: 'sb_publishable_clave_ficticia_de_prueba' }

/** Vuelve a cargar cliente.ts con otras variables, como si se hubiera compilado con ellas. */
async function clienteCon(variables: Record<string, string>) {
  for (const [k, v] of Object.entries(variables)) vi.stubEnv(k, v)
  vi.resetModules()
  return import('./cliente')
}

describe('separación de modos', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.doUnmock('@supabase/supabase-js')
    vi.resetModules()
  })

  it('sin configurar el modo autenticado no existe cliente de Supabase', async () => {
    expect(modoAutenticado()).toBe(false)
    await expect(obtenerCliente()).rejects.toThrow(/demostración/)
  })

  it('las pruebas no heredan las variables del sitio que se compila', () => {
    // vite.config.ts (test.env) las deja vacías aunque Netlify defina las del modo autenticado.
    expect(import.meta.env.VITE_PORTAL360_MODO).toBe('')
    expect(import.meta.env.VITE_SUPABASE_URL).toBe('')
    expect(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY).toBe('')
  })

  it('modo autenticado con claves ficticias: crea el cliente (simulado) solo con la clave publicable y sin red', async () => {
    const creados: { url: string; clave: string; opciones: { auth: Record<string, unknown> } }[] = []
    vi.doMock('@supabase/supabase-js', () => ({
      createClient: (url: string, clave: string, opciones: { auth: Record<string, unknown> }) => {
        creados.push({ url, clave, opciones })
        return { simulado: true }
      },
    }))
    const red = vi.spyOn(globalThis, 'fetch')
    const c = await clienteCon({ VITE_PORTAL360_MODO: 'autenticado', VITE_SUPABASE_URL: FICTICIO.url, VITE_SUPABASE_PUBLISHABLE_KEY: FICTICIO.clave })
    expect(c.modoAutenticado()).toBe(true)
    expect(await c.obtenerCliente()).toEqual({ simulado: true })
    expect(await c.obtenerCliente()).toBe(await c.obtenerCliente()) // un solo cliente por pestaña
    expect(creados).toHaveLength(1)
    expect(creados[0]).toMatchObject({ url: FICTICIO.url, clave: FICTICIO.clave, opciones: { auth: { storageKey: 'portal360-sesion', flowType: 'implicit' } } })
    expect(red).not.toHaveBeenCalled()
    red.mockRestore()
  })

  it.each([
    ['clave secreta', { VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_ficticia' }, /SECRETA/],
    ['sin clave', { VITE_SUPABASE_PUBLISHABLE_KEY: '' }, /Faltan/],
    ['URL ajena a Supabase', { VITE_SUPABASE_URL: 'https://malicioso.example' }, /supabase\.co/],
  ])('modo autenticado mal configurado (%s): no crea ningún cliente', async (_caso, cambio, problema) => {
    const crear = vi.fn()
    vi.doMock('@supabase/supabase-js', () => ({ createClient: crear }))
    const c = await clienteCon({ VITE_PORTAL360_MODO: 'autenticado', VITE_SUPABASE_URL: FICTICIO.url, VITE_SUPABASE_PUBLISHABLE_KEY: FICTICIO.clave, ...cambio })
    const { ENTORNO } = await import('./entorno')
    expect(ENTORNO.problema).toMatch(problema)
    expect(c.modoAutenticado()).toBe(false)
    await expect(c.obtenerCliente()).rejects.toThrow(/demostración/)
    expect(crear).not.toHaveBeenCalled()
  })

  it('las pruebas unitarias no pueden hacer peticiones reales', async () => {
    await expect(fetch(`${FICTICIO.url}/rest/v1/empleados`)).rejects.toThrow(/no usan la red/)
  })
})

describe('repositorio autenticado (cliente simulado)', () => {
  it('la identidad y el rol salen de mi_cuenta; RR. HH. recibe el estado de las cuentas', async () => {
    const { cliente, llamadas } = falso({ estado: 'activa', empleado_id: 'u-1', rol: 'admin' })
    const d = await crearRepositorioSupabase(cliente).cargar('u-1')
    expect(d.empleados[0]).toMatchObject({ id: 'u-1', rol: 'admin', cargo: 'Gerente de RR. HH.', departamento: 'Recursos Humanos' })
    expect(d.accesos).toEqual([expect.objectContaining({ empleadoId: 'u-2', estado: 'Invitación pendiente' })])
    expect(d.cargos).toEqual(['Gerente de RR. HH.'])
    expect(llamadas.map((l) => l.nombre)).toContain('estado_accesos')
  })

  it('un trabajador no pide el estado de las cuentas', async () => {
    const { cliente, llamadas } = falso({ estado: 'activa', empleado_id: 'u-1', rol: 'trabajador' }, [{ ...EMP, rol: 'trabajador' }])
    expect((await crearRepositorioSupabase(cliente).cargar('u-1')).accesos).toEqual([])
    expect(llamadas.map((l) => l.nombre)).not.toContain('estado_accesos')
  })

  it.each([['sin_ficha', /no está vinculada/], ['inactiva', /inactiva/], ['desactivada', /desactivado/]])('cuenta «%s»: sin datos', async (estado, texto) => {
    const { cliente, llamadas } = falso({ estado, empleado_id: null })
    const promesa = crearRepositorioSupabase(cliente).cargar('u-1')
    await expect(promesa).rejects.toBeInstanceOf(AccesoDenegado)
    await expect(promesa).rejects.toThrow(texto)
    expect(llamadas.some((l) => l.tipo === 'from')).toBe(false)
  })

  it('si la sesión cambió de persona, se rechaza', async () => {
    const { cliente } = falso({ estado: 'activa', empleado_id: 'otra' })
    await expect(crearRepositorioSupabase(cliente).cargar('u-1')).rejects.toThrow(/sesión cambió/)
  })

  it('la gestión de accesos va a la Edge Function, nunca a una tabla', async () => {
    const { cliente, llamadas } = falso({ estado: 'activa', empleado_id: 'u-1' })
    await crearRepositorioSupabase(cliente).gestionarAcceso('u-1', 'u-2', 'desactivar', 'Motivo de prueba ficticio')
    expect(llamadas.at(-1)).toEqual({ tipo: 'funcion', nombre: 'gestionar-acceso', args: { body: { accion: 'desactivar', empleadoId: 'u-2', motivo: 'Motivo de prueba ficticio' } } })
  })

  it('muestra el mensaje de la Edge Function cuando rechaza, y el aviso parcial', async () => {
    const rechazo = falso({ estado: 'activa' }, [EMP], () => ({ data: null, error: { context: new Response(JSON.stringify({ ok: false, mensaje: 'Esta acción es exclusiva de Recursos Humanos.' }), { status: 403 }) } }))
    await expect(crearRepositorioSupabase(rechazo.cliente).gestionarAcceso('u-1', 'u-2', 'invitar', '')).rejects.toThrow('Esta acción es exclusiva de Recursos Humanos.')
    const parcial = falso({ estado: 'activa' }, [EMP], () => ({ data: { ok: true, mensaje: 'Acceso desactivado en Portal360.', aviso: 'Auth no respondió' }, error: null }))
    await expect(crearRepositorioSupabase(parcial.cliente).gestionarAcceso('u-1', 'u-2', 'desactivar', 'x'.repeat(10))).rejects.toThrow(/Atención: Auth no respondió/)
    const caida = falso({ estado: 'activa' }, [EMP], () => ({ data: null, error: new Error('Failed to send a request') }))
    await expect(crearRepositorioSupabase(caida.cliente).gestionarAcceso('u-1', 'u-2', 'invitar', '')).rejects.toThrow(/gestionar-acceso/)
  })

  it('traduce los errores de la base; los módulos de la fase 5 llaman a sus funciones de la base', async () => {
    const { cliente, llamadas } = falso({ estado: 'activa', empleado_id: 'u-1' })
    const r = crearRepositorioSupabase(cliente)
    await expect(r.cambiarRol('u-1', 'u-1', 'trabajador')).rejects.toThrow('No puedes cambiar tu propio rol.')
    await r.crearSolicitud('u-1', { tipo: 'Vacaciones', desde: '2027-01-04', hasta: '2027-01-08', motivo: ' Descanso ficticio ', urgente: true })
    // La identidad la pone la base; las vacaciones nunca se marcan como urgentes.
    expect(llamadas.at(-1)).toEqual({ tipo: 'rpc', nombre: 'crear_solicitud', args: { p_tipo: 'Vacaciones', p_desde: '2027-01-04', p_hasta: '2027-01-08', p_motivo: 'Descanso ficticio', p_urgente: false } })
    // Sin catálogo cargado, un cargo desconocido se rechaza antes de llegar a la base.
    await expect(r.crearEmpleado('u-1', { nombre: 'Ana', correo: 'a@b.example', cargo: 'X', departamento: 'Ventas', rol: 'trabajador', supervisorId: null, ingreso: '2026-01-01', diasVacaciones: 0 })).rejects.toBeInstanceOf(ErrorPortal)
  })
})

describe('mensajes', () => {
  it('no revela si un correo existe y traduce los errores de Auth', () => {
    expect(mensajeAuth({ code: 'invalid_credentials' })).toBe('El correo o la contraseña no son correctos.')
    expect(mensajeAuth({ message: 'Invalid login credentials' })).toBe('El correo o la contraseña no son correctos.')
    expect(mensajeAuth({ code: 'user_banned' })).toMatch(/desactivado/)
    expect(mensajeAuth({ code: 'signup_disabled' })).toMatch(/registro público está desactivado/)
    expect(mensajeAuth({ status: 429 })).toMatch(/Demasiados intentos/)
    expect(mensajeAuth({ message: 'algo raro con token eyJabc' })).not.toMatch(/eyJ/)
  })
  it('enlaces vencidos o inválidos', () => {
    expect(errorDeEnlace('#error=access_denied&error_code=otp_expired&error_description=x')).toMatch(/venció/)
    expect(errorDeEnlace('#error=server_error')).toMatch(/no es válido/)
    expect(errorDeEnlace('#access_token=abc')).toBeNull()
  })
  it('solo muestra mensajes de la base que ya vienen preparados', () => {
    expect(mensajeBase({ code: '42501', message: 'Esta acción es exclusiva de Recursos Humanos.' })).toBe('Esta acción es exclusiva de Recursos Humanos.')
    expect(mensajeBase({ code: 'XX000', message: 'detalle interno del servidor' })).toBe('No se pudo completar la acción. Inténtalo de nuevo.')
    expect(mensajeBase({ code: '23P01', message: 'Ya tienes una solicitud en esas fechas.' })).toBe('Ya tienes una solicitud en esas fechas.')
  })
  it('nunca muestra textos técnicos de PostgreSQL', () => {
    expect(mensajeBase({ code: '23514', message: 'new row for relation "solicitudes" violates check constraint "x"' })).toBe('Algún dato está fuera de los límites permitidos. Revisa el formulario.')
    expect(mensajeBase({ code: '23P01', message: 'conflicting key value violates exclusion constraint "ciclos_sin_solape"' })).toBe('Las fechas se solapan con otro registro existente.')
    expect(mensajeBase({ code: '42501', message: 'new row violates row-level security policy for table "objetivos"' })).toBe('No tienes permiso para realizar esta acción.')
    expect(mensajeBase({ code: '23502', message: 'null value in column "origen" violates not-null constraint' })).toMatch(/Faltan datos/)
  })
})
