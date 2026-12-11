// Fase 4 (SIMULADAS): cuentas y accesos en el repositorio de demostración, que repite las reglas
// de la migración 10. No usa Supabase ni envía correos.
import { describe, expect, it, vi } from 'vitest'
import { accionesPermitidas, errorAccionAcceso, errorCambioRol, estadoAcceso, validarNuevoEmpleado } from '@/dominio/accesos'
import type { Empleado, NuevoEmpleado } from '@/tipos'
import { desdeHoy, hoy } from '@/utilidades/fechas'
import { crearDatosDemo } from './demo'
import { AccesoDenegado } from './repositorio'
import { crearRepositorioDemo } from './repositorioDemo'

const repo = () => crearRepositorioDemo(crearDatosDemo())
const nueva = (extra: Partial<NuevoEmpleado> = {}): NuevoEmpleado => ({
  nombre: 'Ana Prueba Ficticia', correo: 'ana.prueba@portal360.example', cargo: 'Analista de soporte', departamento: 'Tecnología',
  rol: 'trabajador', supervisorId: 'e6', ingreso: hoy(), diasVacaciones: 15, ...extra,
})
const ahora = new Date('2026-12-10T12:00:00Z')

describe('reglas de acceso (dominio)', () => {
  it('estadoAcceso sigue el mismo orden que estado_accesos()', () => {
    const vigente = { enviada: '2026-12-10T11:00:00Z', vence: '2026-12-11T11:00:00Z', abierta: true }
    const vencida = { ...vigente, vence: '2026-12-10T11:30:00Z' }
    expect(estadoAcceso(false, true, true, null, ahora)).toBe('Acceso desactivado')
    expect(estadoAcceso(true, false, true, null, ahora)).toBe('Acceso desactivado')
    expect(estadoAcceso(true, true, true, vigente, ahora)).toBe('Cuenta activa')
    expect(estadoAcceso(true, true, false, vigente, ahora)).toBe('Invitación pendiente')
    expect(estadoAcceso(true, true, false, vencida, ahora)).toBe('Sin cuenta')
    expect(estadoAcceso(true, true, false, null, ahora)).toBe('Sin cuenta')
  })

  it('acciones permitidas por estado, y ninguna sobre la propia cuenta', () => {
    expect(accionesPermitidas('Sin cuenta', true, false)).toEqual(['invitar', 'desactivar'])
    expect(accionesPermitidas('Invitación pendiente', true, false)).toEqual(['reenviar', 'desactivar'])
    expect(accionesPermitidas('Cuenta activa', true, false)).toEqual(['desactivar'])
    expect(accionesPermitidas('Acceso desactivado', true, false)).toEqual(['reactivar'])
    expect(accionesPermitidas('Acceso desactivado', false, false)).toEqual([])
    expect(accionesPermitidas('Cuenta activa', true, true)).toEqual([])
  })

  it('errores de invitación y de cambio de acceso', () => {
    const e = { id: 'x', activo: true } as Empleado
    const base = { actorId: 'yo', empleado: e, accesoActivo: true, vinculada: false, invitacion: null, motivo: '', ahora }
    expect(errorAccionAcceso({ ...base, accion: 'invitar', actorId: 'x' })).toMatch(/propia cuenta/)
    expect(errorAccionAcceso({ ...base, accion: 'invitar' })).toBeUndefined()
    expect(errorAccionAcceso({ ...base, accion: 'invitar', vinculada: true })).toMatch(/ya tiene una cuenta/)
    expect(errorAccionAcceso({ ...base, accion: 'invitar', empleado: { ...e, activo: false } })).toMatch(/inactiva/)
    const reciente = { enviada: '2026-12-10T11:59:30Z', vence: '2026-12-11T11:59:30Z', abierta: true }
    expect(errorAccionAcceso({ ...base, accion: 'invitar', invitacion: reciente })).toMatch(/Reenviar/)
    expect(errorAccionAcceso({ ...base, accion: 'reenviar', invitacion: reciente })).toMatch(/Espera unos minutos/)
    expect(errorAccionAcceso({ ...base, accion: 'desactivar', motivo: 'corto' })).toMatch(/10 caracteres/)
    expect(errorAccionAcceso({ ...base, accion: 'desactivar', motivo: 'Finalizó la relación laboral' })).toBeUndefined()
    expect(errorAccionAcceso({ ...base, accion: 'reactivar', motivo: 'Reingreso a la empresa' })).toMatch(/ya está activo/)
  })

  it('valida la ficha nueva como crear_empleado()', () => {
    const d = crearDatosDemo()
    expect(validarNuevoEmpleado(nueva(), d.empleados, d.cargos, hoy())).toEqual({})
    const er = validarNuevoEmpleado(nueva({ nombre: 'A', correo: 'LUIS.FERNANDEZ@portal360.example', cargo: 'Astronauta', ingreso: desdeHoy(120), diasVacaciones: 99, supervisorId: 'e2' }), d.empleados, d.cargos, hoy())
    expect(Object.keys(er).sort()).toEqual(['cargo', 'correo', 'diasVacaciones', 'ingreso', 'nombre', 'supervisorId'])
    expect(er.correo).toMatch(/Ya existe/)
  })

  it('cambio de rol: nunca el propio, ni dejar sin supervisor a un equipo activo', () => {
    const d = crearDatosDemo()
    expect(errorCambioRol('e1', 'e1', 'trabajador', d.empleados)).toMatch(/propio rol/)
    expect(errorCambioRol('e1', 'e6', 'trabajador', d.empleados)).toMatch(/Reasigna/)
    expect(errorCambioRol('e1', 'e2', 'supervisor', d.empleados)).toBeUndefined()
  })
})

describe('repositorio de demostración: cuentas y accesos', () => {
  it('solo RR. HH. recibe el estado de las cuentas', async () => {
    const r = repo()
    expect((await r.cargar('e1')).accesos.length).toBe(12)
    expect((await r.cargar('e2')).accesos).toEqual([])
    expect((await r.cargar('e6')).accesos).toEqual([])
    const a = (await r.cargar('e1')).accesos
    expect(a.find((x) => x.empleadoId === 'e2')?.estado).toBe('Cuenta activa')
    expect(a.find((x) => x.empleadoId === 'e3')?.estado).toBe('Invitación pendiente')
    expect(a.find((x) => x.empleadoId === 'e4')?.estado).toBe('Sin cuenta')
    expect(a.find((x) => x.empleadoId === 'e9')?.estado).toBe('Acceso desactivado')
  })

  it('RR. HH. crea una ficha sin cuenta; los demás roles no pueden', async () => {
    const r = repo()
    await expect(r.crearEmpleado('e2', nueva())).rejects.toThrow(/exclusiva de Recursos Humanos/)
    await expect(r.crearEmpleado('e6', nueva())).rejects.toThrow(/exclusiva de Recursos Humanos/)
    await r.crearEmpleado('e1', nueva({ correo: '  ANA.Prueba@portal360.example ' }))
    const d = await r.cargar('e1')
    const ana = d.empleados.find((e) => e.correo === 'ana.prueba@portal360.example')!
    expect(ana).toMatchObject({ rol: 'trabajador', supervisorId: 'e6', activo: true })
    expect(d.accesos.find((a) => a.empleadoId === ana.id)?.estado).toBe('Sin cuenta')
    await expect(r.crearEmpleado('e1', nueva())).rejects.toThrow(/Ya existe una ficha/)
  })

  it('invitar, impedir duplicados y reenviar después de la espera (simulado)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
      const r = repo()
      await r.gestionarAcceso('e1', 'e4', 'invitar', '')
      let a = (await r.cargar('e1')).accesos.find((x) => x.empleadoId === 'e4')!
      expect(a).toMatchObject({ estado: 'Invitación pendiente', invitacionEnviada: '2026-12-10T12:00:00.000Z', invitacionVence: '2026-12-11T12:00:00.000Z' })
      await expect(r.gestionarAcceso('e1', 'e4', 'invitar', '')).rejects.toThrow(/Reenviar/)
      await expect(r.gestionarAcceso('e1', 'e4', 'reenviar', '')).rejects.toThrow(/Espera unos minutos/)
      vi.setSystemTime(new Date('2026-12-10T12:05:00Z'))
      await r.gestionarAcceso('e12', 'e4', 'reenviar', '')
      a = (await r.cargar('e1')).accesos.find((x) => x.empleadoId === 'e4')!
      expect(a.invitacionEnviada).toBe('2026-12-10T12:05:00.000Z')
      // Al vencer sin usarse, vuelve a «Sin cuenta».
      vi.setSystemTime(new Date('2026-12-12T12:00:00Z'))
      a = (await r.cargar('e1')).accesos.find((x) => x.empleadoId === 'e4')!
      expect(a).toMatchObject({ estado: 'Sin cuenta', invitacionVencida: true })
      await expect(r.gestionarAcceso('e1', 'e2', 'invitar', '')).rejects.toThrow(/ya tiene una cuenta/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('desactivar revoca el acceso de inmediato: sin datos y sin acciones', async () => {
    const r = repo()
    await expect(r.gestionarAcceso('e1', 'e2', 'desactivar', 'corto')).rejects.toThrow(/10 caracteres/)
    await r.gestionarAcceso('e1', 'e2', 'desactivar', 'Prueba de revocación de acceso')
    await expect(r.cargar('e2')).rejects.toBeInstanceOf(AccesoDenegado)
    await expect(r.crearSolicitud('e2', { tipo: 'Permiso personal', desde: desdeHoy(30), hasta: desdeHoy(30), motivo: 'Motivo suficientemente largo', urgente: false })).rejects.toBeInstanceOf(AccesoDenegado)
    expect((await r.cargar('e1')).accesos.find((x) => x.empleadoId === 'e2')?.estado).toBe('Acceso desactivado')
    await r.gestionarAcceso('e1', 'e2', 'reactivar', 'Se revisó y se restituye')
    expect((await r.cargar('e2')).empleados[0].id).toBe('e2')
    expect((await r.cargar('e1')).accesos.find((x) => x.empleadoId === 'e2')?.estado).toBe('Cuenta activa')
  })

  it('separación entre administradores: nadie gestiona su propia cuenta ni su rol', async () => {
    const r = repo()
    await expect(r.gestionarAcceso('e1', 'e1', 'desactivar', 'Intento sobre mi cuenta')).rejects.toThrow(/propia cuenta/)
    await expect(r.cambiarRol('e1', 'e1', 'trabajador')).rejects.toThrow(/propio rol/)
    await expect(r.cambiarRol('e2', 'e3', 'admin')).rejects.toThrow(/exclusiva de Recursos Humanos/)
    await expect(r.gestionarAcceso('e6', 'e2', 'desactivar', 'Un supervisor lo intenta')).rejects.toThrow(/exclusiva de Recursos Humanos/)
    // Otra persona de RR. HH. sí puede, y queda sin acceso en el acto.
    await r.gestionarAcceso('e1', 'e12', 'desactivar', 'Prueba entre administradores')
    await expect(r.cargar('e12')).rejects.toBeInstanceOf(AccesoDenegado)
    await expect(r.gestionarAcceso('e12', 'e1', 'desactivar', 'Intento sin acceso vigente')).rejects.toBeInstanceOf(AccesoDenegado)
  })

  it('«sincronizar» (recuperación de Auth): solo RR. HH., nunca sobre sí misma, sin cambiar nada en la demostración', async () => {
    const r = repo()
    const antes = JSON.stringify((await r.cargar('e1')).accesos)
    await r.gestionarAcceso('e1', 'e2', 'sincronizar', '')
    expect(JSON.stringify((await r.cargar('e1')).accesos)).toBe(antes)
    await expect(r.gestionarAcceso('e1', 'e1', 'sincronizar', '')).rejects.toThrow(/propia cuenta/)
    await expect(r.gestionarAcceso('e6', 'e2', 'sincronizar', '')).rejects.toThrow(/exclusiva de Recursos Humanos/)
    await expect(r.gestionarAcceso('e1', 'e4', 'sincronizar', '')).rejects.toThrow(/todavía no tiene una cuenta/)
  })

  it('el último administrador nunca se queda sin acceso: entre dos, el segundo ya no puede actuar', async () => {
    const r = repo()
    await r.gestionarAcceso('e1', 'e12', 'desactivar', 'Prueba del último administrador')
    await expect(r.gestionarAcceso('e12', 'e1', 'desactivar', 'Intento cruzado del segundo')).rejects.toBeInstanceOf(AccesoDenegado)
    await expect(r.cambiarRol('e12', 'e1', 'trabajador')).rejects.toBeInstanceOf(AccesoDenegado)
    expect((await r.cargar('e1')).accesos.find((x) => x.empleadoId === 'e1')?.estado).toBe('Cuenta activa')
  })

  it('RR. HH. cambia el rol y la ficha lo refleja', async () => {
    const r = repo()
    await r.cambiarRol('e1', 'e2', 'supervisor')
    expect((await r.cargar('e2')).empleados.find((e) => e.id === 'e2')?.rol).toBe('supervisor')
  })
})
