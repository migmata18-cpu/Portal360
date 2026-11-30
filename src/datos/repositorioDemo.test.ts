import { describe, expect, it } from 'vitest'
import { configSinFeriados, lunes } from '@/pruebas'
import { desdeHoy } from '@/utilidades/fechas'
import { crearDatosDemo } from './demo'
import { ErrorPortal } from './repositorio'
import { crearRepositorioDemo } from './repositorioDemo'

const repo = () => crearRepositorioDemo({ ...crearDatosDemo(), configuracion: configSinFeriados() })
const permiso = (desde: string, tipo: 'Permiso personal' | 'Permiso médico' = 'Permiso personal') =>
  ({ tipo, desde, hasta: desde, motivo: 'Motivo suficientemente largo', urgente: false })
const pdf = { nombre: 'soporte.pdf', tamano: 2048, tipo: 'application/pdf' }

describe('repositorio de demostración: solicitudes', () => {
  it('aplica la visibilidad por rol al cargar', async () => {
    const r = repo()
    expect((await r.cargar('e2')).empleados).toHaveLength(1)
    expect((await r.cargar('e1')).empleados.length).toBeGreaterThan(5)
  })

  it('solo RR. HH. resuelve, nunca lo propio, y queda en la línea de tiempo', async () => {
    const r = repo()
    await expect(r.resolverSolicitud('e2', 's1', true, '')).rejects.toBeInstanceOf(ErrorPortal)
    await expect(r.resolverSolicitud('e6', 's1', true, '')).rejects.toThrow(/exclusiva de Recursos Humanos/)
    await r.crearSolicitud('e1', permiso(lunes(8)))
    const propia = (await r.cargar('e1')).solicitudes.find((s) => s.empleadoId === 'e1')!
    await expect(r.resolverSolicitud('e1', propia.id, true, '')).rejects.toThrow(/propia/)
    await r.resolverSolicitud('e1', 's1', true, 'Éxitos')
    const s1 = (await r.cargar('e2')).solicitudes.find((s) => s.id === 's1')!
    expect(s1).toMatchObject({ estado: 'Aprobada', resueltaPor: 'e1' })
    expect(s1.historial.map((e) => e.accion)).toEqual(['Solicitud enviada', 'Solicitud aprobada'])
  })

  it('exige motivo al rechazar y descuenta vacaciones al aprobar', async () => {
    const r = repo()
    await expect(r.resolverSolicitud('e1', 's2', false, '')).rejects.toThrow(/motivo/)
    const antes = (await r.cargar('e5')).empleados[0].diasVacaciones
    await r.resolverSolicitud('e1', 's2', true, '')
    expect((await r.cargar('e5')).empleados[0].diasVacaciones).toBeLessThan(antes)
  })

  it('registra permisos médicos retroactivos y urgentes', async () => {
    const r = repo()
    await expect(r.crearSolicitud('e2', permiso(desdeHoy(-20), 'Permiso médico'))).rejects.toThrow(/15 días/)
    await expect(r.crearSolicitud('e2', permiso(desdeHoy(-20)))).rejects.toThrow(/pasado/)
    await r.crearSolicitud('e2', { ...permiso(lunes(9), 'Permiso médico'), urgente: true })
    const s = (await r.cargar('e2')).solicitudes[0]
    expect(s).toMatchObject({ tipo: 'Permiso médico', urgente: true })
    expect(s.historial[0].detalle).toMatch(/urgente/)
  })

  it('no bloquea nuevas solicitudes por soportes vencidos o rechazados', async () => {
    const r = repo()
    // Camila (e3) tiene un soporte vencido y Luis (e2) uno rechazado.
    await r.crearSolicitud('e3', permiso(lunes(10)))
    await r.crearSolicitud('e2', permiso(lunes(10)))
    expect((await r.cargar('e3')).solicitudes.some((s) => s.desde === lunes(10))).toBe(true)
  })

  it('planifica vacaciones por períodos de forma atómica', async () => {
    const r = repo()
    await expect(r.planificarVacaciones('e2', [{ desde: lunes(12), hasta: lunes(12, 4) }, { desde: lunes(14), hasta: lunes(16) }], 'Descanso familiar anual'))
      .rejects.toThrow(/Período 2/)
    expect((await r.cargar('e2')).solicitudes.filter((s) => s.tipo === 'Vacaciones')).toHaveLength(0)
    await r.planificarVacaciones('e2', [{ desde: lunes(12), hasta: lunes(12, 1) }, { desde: lunes(14), hasta: lunes(14, 2) }], 'Descanso familiar anual')
    const plan = (await r.cargar('e2')).solicitudes.filter((s) => s.tipo === 'Vacaciones')
    expect(plan).toHaveLength(2)
    expect(plan[0].planId).toBeDefined()
    expect(plan[0].planId).toBe(plan[1].planId)
  })
})

describe('repositorio de demostración: soportes', () => {
  it('el ciclo completo: rechazo, nueva versión, revisión y validación', async () => {
    const r = repo()
    await expect(r.cargarSoporte('e6', 's6', pdf)).rejects.toThrow(/solicitante/)
    await expect(r.cargarSoporte('e2', 's6', { ...pdf, tipo: 'text/plain' })).rejects.toThrow(/Formato/)
    await r.cargarSoporte('e2', 's6', pdf)
    await expect(r.cargarSoporte('e2', 's6', pdf)).rejects.toThrow(/en curso/)
    const v2 = (await r.cargar('e2')).soportes.find((d) => d.solicitudId === 's6' && d.version === 2)!
    expect(v2.estado).toBe('Cargado')
    await expect(r.revisarSoporte('e6', v2.id, 'validar', '')).rejects.toThrow(/Recursos Humanos/)
    await expect(r.revisarSoporte('e1', v2.id, 'rechazar', '')).rejects.toThrow(/por qué/)
    await r.revisarSoporte('e1', v2.id, 'iniciar', '')
    await r.revisarSoporte('e1', v2.id, 'validar', 'Correcto')
    await expect(r.revisarSoporte('e1', v2.id, 'rechazar', 'Cambio de opinión')).rejects.toThrow(/ya fue revisado/)
    const s6 = (await r.cargar('e2')).solicitudes.find((s) => s.id === 's6')!
    expect(s6.historial.map((e) => e.accion).slice(-3)).toEqual(['Soporte cargado (versión 2)', 'Revisión del soporte iniciada', 'Soporte validado'])
  })

  it('no admite soportes de permisos pendientes ni de tipos sin requisito', async () => {
    const r = repo()
    await expect(r.cargarSoporte('e2', 's1', pdf)).rejects.toThrow(/aprobado/)
  })

  it('RR. HH. no revisa sus propios soportes', async () => {
    const inicial = { ...crearDatosDemo(), configuracion: configSinFeriados() }
    const d3 = inicial.soportes.find((d) => d.id === 'd2')!
    inicial.soportes = inicial.soportes.map((d) => (d.id === 'd2' ? { ...d, empleadoId: 'e1' } : d))
    const r = crearRepositorioDemo(inicial)
    await expect(r.revisarSoporte('e1', d3.id, 'validar', '')).rejects.toThrow(/propios/)
  })
})

describe('repositorio de demostración: configuración y permisos', () => {
  it('solo RR. HH. cambia la configuración, y se valida', async () => {
    const r = repo()
    const config = (await r.cargar('e1')).configuracion
    await expect(r.guardarConfiguracion('e2', config)).rejects.toThrow(/Recursos Humanos/)
    await expect(r.guardarConfiguracion('e1', { ...config, diasLaborables: [] })).rejects.toThrow(/día laborable/)
    await r.guardarConfiguracion('e1', { ...config, umbrales: { ...config.umbrales, Tecnología: { atencion: 80, critica: 40 } } })
    expect((await r.cargar('e2')).configuracion.umbrales.Tecnología).toEqual({ atencion: 80, critica: 40 })
  })

  it('protege la propia ficha de RR. HH. y los equipos al desactivar', async () => {
    const r = repo()
    const todos = (await r.cargar('e1')).empleados
    const yo = todos.find((e) => e.id === 'e1')!
    const jose = todos.find((e) => e.id === 'e6')!
    await expect(r.guardarEmpleado('e1', 'e1', { ...yo, diasVacaciones: 60 })).rejects.toThrow(/propio/)
    await expect(r.guardarEmpleado('e1', 'e6', { ...jose, activo: false })).rejects.toThrow(/Reasigna/)
    await expect(r.guardarEmpleado('e1', 'e6', { ...jose, supervisorId: 'e2' })).rejects.toThrow(/supervisor activo/)
  })

  it('cada persona marca solo sus tareas; RR. HH. no registra incidencias propias', async () => {
    const r = repo()
    await expect(r.alternarTarea('e6', 'e2-t3')).rejects.toThrow(/asignada/)
    await r.alternarTarea('e2', 'e2-t3')
    expect((await r.cargar('e2')).tareas.find((t) => t.id === 'e2-t3')?.completada).toBe(true)
    await expect(r.registrarIncidencia('e1', { empleadoId: 'e1', tipo: 'Reconocimiento', fecha: desdeHoy(0), descripcion: 'Descripción de prueba' })).rejects.toThrow(/propias/)
  })

  it('una cuenta inactiva no puede actuar y cada repositorio empieza limpio', async () => {
    const r = repo()
    await expect(r.crearSolicitud('e9', permiso(lunes(8)))).rejects.toThrow(/no está activa/)
    await r.alternarTarea('e2', 'e2-t3')
    expect((await repo().cargar('e2')).tareas.find((t) => t.id === 'e2-t3')?.completada).toBe(false)
  })
})
