import { describe, expect, it } from 'vitest'
import { aISO } from '@/utilidades/fechas'
import { ErrorPortal } from './repositorio'
import { crearRepositorioDemo } from './repositorioDemo'

const lunesProximo = (semanas: number) => {
  const d = new Date()
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7) + semanas * 7)
  return aISO(d)
}

describe('repositorio de demostración', () => {
  it('aplica la visibilidad por rol al cargar', async () => {
    const repo = crearRepositorioDemo()
    expect((await repo.cargar('e2')).empleados).toHaveLength(1)
    expect((await repo.cargar('e1')).empleados.length).toBeGreaterThan(5)
  })

  it('solo RR. HH. resuelve solicitudes, y nunca las propias', async () => {
    const repo = crearRepositorioDemo()
    await expect(repo.resolverSolicitud('e2', 's1', true, '')).rejects.toBeInstanceOf(ErrorPortal)
    await expect(repo.resolverSolicitud('e6', 's1', true, '')).rejects.toThrow(/exclusiva de Recursos Humanos/)
    await repo.crearSolicitud('e1', { tipo: 'Permiso personal', desde: lunesProximo(8), hasta: lunesProximo(8), motivo: 'Trámite personal pendiente' })
    const propia = (await repo.cargar('e1')).solicitudes.find((s) => s.empleadoId === 'e1')
    await expect(repo.resolverSolicitud('e1', propia!.id, true, '')).rejects.toThrow(/propia/)
    await repo.resolverSolicitud('e1', 's1', true, '')
    expect((await repo.cargar('e2')).solicitudes.find((s) => s.id === 's1')?.estado).toBe('Aprobada')
  })

  it('exige motivo al rechazar y descuenta vacaciones al aprobar', async () => {
    const repo = crearRepositorioDemo()
    await expect(repo.resolverSolicitud('e1', 's2', false, '')).rejects.toThrow(/motivo/)
    const antes = (await repo.cargar('e5')).empleados[0].diasVacaciones
    await repo.resolverSolicitud('e1', 's2', true, '')
    expect((await repo.cargar('e5')).empleados[0].diasVacaciones).toBeLessThan(antes)
  })

  it('protege la propia ficha de RR. HH. y los equipos al desactivar', async () => {
    const repo = crearRepositorioDemo()
    const yo = (await repo.cargar('e1')).empleados.find((e) => e.id === 'e1')!
    await expect(repo.guardarEmpleado('e1', 'e1', { ...yo, diasVacaciones: 60 })).rejects.toThrow(/propio/)
    const jose = (await repo.cargar('e1')).empleados.find((e) => e.id === 'e6')!
    await expect(repo.guardarEmpleado('e1', 'e6', { ...jose, activo: false })).rejects.toThrow(/Reasigna/)
    await expect(repo.guardarEmpleado('e1', 'e6', { ...jose, supervisorId: 'e2' })).rejects.toThrow(/supervisor activo/)
  })

  it('cada persona marca solo sus tareas; RR. HH. no registra incidencias propias', async () => {
    const repo = crearRepositorioDemo()
    await expect(repo.alternarTarea('e6', 'e2-t3')).rejects.toThrow(/asignada/)
    await repo.alternarTarea('e2', 'e2-t3')
    expect((await repo.cargar('e2')).tareas.find((t) => t.id === 'e2-t3')?.completada).toBe(true)
    await expect(repo.registrarIncidencia('e1', { empleadoId: 'e1', tipo: 'Reconocimiento', fecha: aISO(new Date()), descripcion: 'Descripción de prueba' })).rejects.toThrow(/propias/)
  })

  it('una cuenta inactiva no puede actuar', async () => {
    const repo = crearRepositorioDemo()
    await expect(repo.crearSolicitud('e9', { tipo: 'Permiso personal', desde: lunesProximo(8), hasta: lunesProximo(8), motivo: 'Motivo suficientemente largo' })).rejects.toThrow(/no está activa/)
  })

  it('cada repositorio empieza con datos limpios', async () => {
    const a = crearRepositorioDemo()
    await a.alternarTarea('e2', 'e2-t3')
    const b = crearRepositorioDemo()
    expect((await b.cargar('e2')).tareas.find((t) => t.id === 'e2-t3')?.completada).toBe(false)
  })
})
