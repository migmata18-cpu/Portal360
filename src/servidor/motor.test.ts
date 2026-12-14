// Motor de cálculo del servidor (Edge Function motor-calculo), con dependencias SIMULADAS y datos ficticios.
import { describe, expect, it, vi } from 'vitest'
import { crearDatosDemo } from '@/datos/demo'
import { atenderMotor, hoyCaracas, type DependenciasMotor } from './motor'

const RRHH = 'e1'
function deps(cambios: Partial<DependenciasMotor> = {}): DependenciasMotor & { rpc: ReturnType<typeof vi.fn> } {
  return {
    usuarioDelToken: async (jwt) => (jwt === 'valido' ? 'auth-1' : null),
    fichaRRHH: async () => RRHH,
    leerDatos: async () => crearDatosDemo(),
    rpc: vi.fn(async () => ({ data: 'id', error: null })),
    hoy: () => '2026-12-14',
    ...cambios,
  } as DependenciasMotor & { rpc: ReturnType<typeof vi.fn> }
}
const pedir = (cuerpo: unknown, d = deps(), metodo = 'POST', autorizacion: string | null = 'Bearer valido') => atenderMotor({ metodo, autorizacion, cuerpo }, d)
const BONO = { accion: 'bonos', planId: 'x', periodo: '2026-11-01', empleadoIds: ['e2'] }

describe('motor-calculo: acceso', () => {
  it('solo POST, con sesión válida y de RR. HH.', async () => {
    expect((await pedir(BONO, deps(), 'GET')).estado).toBe(405)
    expect((await pedir(BONO, deps(), 'POST', null)).estado).toBe(401)
    expect((await pedir(BONO, deps(), 'POST', 'Bearer vencido')).estado).toBe(401)
    const trabajador = await pedir(BONO, deps({ fichaRRHH: async () => null }))
    expect(trabajador).toEqual({ estado: 403, cuerpo: { ok: false, mensaje: 'Esta acción es exclusiva de Recursos Humanos.' } })
  })

  it('rechaza peticiones mal formadas sin leer datos', async () => {
    const leer = vi.fn(async () => crearDatosDemo())
    for (const cuerpo of [null, {}, { accion: 'borrar' }, { ...BONO, empleadoIds: 'e2' }, { accion: 'estimacion', entrada: { empleadoId: 'e2', periodo: 1.5, inicio: '2027-01-01', dias: 5, incluyeBono: true } }])
      expect((await pedir(cuerpo, deps({ leerDatos: leer }))).estado).toBe(400)
    expect(leer).not.toHaveBeenCalled()
  })
})

describe('motor-calculo: reglas', () => {
  it('un plan inexistente o inactivo se rechaza y no registra nada', async () => {
    const d = deps()
    expect(await pedir(BONO, d)).toEqual({ estado: 422, cuerpo: { ok: false, mensaje: 'Selecciona un plan activo.' } })
    expect(d.rpc).not.toHaveBeenCalled()
  })

  it('nadie gestiona su propia estimación vacacional', async () => {
    const d = deps()
    const r = await pedir({ accion: 'estimacion', entrada: { empleadoId: RRHH, periodo: 1, inicio: '2027-01-11', dias: 5, incluyeBono: false } }, d)
    expect(r.estado).toBe(422)
    expect(r.cuerpo.mensaje).toMatch(/tu propia compensación/)
    expect(d.rpc).not.toHaveBeenCalled()
  })

  it('un período que no ha terminado no admite cálculo definitivo', async () => {
    const datos = crearDatosDemo()
    const plan = datos.planes.find((p) => p.estado === 'Activa')!
    const r = await pedir({ accion: 'bonos', planId: plan.id, periodo: plan.vigenciaDesde, empleadoIds: ['e2'] }, deps({ hoy: () => plan.vigenciaDesde }))
    expect(r.estado).toBe(422)
  })

  it('un error inesperado no muestra detalles técnicos', async () => {
    const r = await pedir(BONO, deps({ leerDatos: async () => { throw new Error('detalle interno con clave sb_secret_ficticia') } }))
    expect(r).toEqual({ estado: 500, cuerpo: { ok: false, mensaje: 'No se pudo completar el cálculo. Inténtalo de nuevo.' } })
  })

  it('la fecha de hoy es la de Venezuela (UTC−4)', () => {
    expect(hoyCaracas(new Date('2026-12-15T03:30:00Z'))).toBe('2026-12-14')
    expect(hoyCaracas(new Date('2026-12-15T04:30:00Z'))).toBe('2026-12-15')
  })
})
