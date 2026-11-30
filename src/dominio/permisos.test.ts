import { describe, expect, it } from 'vitest'
import { crearDatosDemo } from '@/datos/demo'
import { datosVisibles, equipoDe, INICIO, validarSupervisor } from './permisos'

const datos = crearDatosDemo()
const ajenos = (lista: { empleadoId: string }[], id: string) => lista.filter((x) => x.empleadoId !== id)

describe('portal inicial por rol', () => {
  it('envía a RR. HH. a la consola y al resto a Mi Portal', () => {
    expect(INICIO.admin).toBe('/rrhh')
    expect(INICIO.supervisor).toBe('/portal')
    expect(INICIO.trabajador).toBe('/portal')
  })
})

describe('datosVisibles', () => {
  it('un trabajador solo ve lo suyo', () => {
    const v = datosVisibles(datos, 'e2')
    expect(v.empleados.map((e) => e.id)).toEqual(['e2'])
    expect(ajenos(v.solicitudes, 'e2')).toHaveLength(0)
    expect(ajenos(v.tareas, 'e2')).toHaveLength(0)
    expect(ajenos(v.incidencias, 'e2')).toHaveLength(0)
    expect(v.solicitudes.length).toBeGreaterThan(0)
  })

  it('un supervisor ve fichas e inducción de su equipo, pero no sus solicitudes ni incidencias', () => {
    const v = datosVisibles(datos, 'e6')
    expect(v.empleados.map((e) => e.id).sort()).toEqual(['e11', 'e2', 'e6'])
    expect(v.tareas.some((t) => t.empleadoId === 'e2')).toBe(true)
    expect(ajenos(v.solicitudes, 'e6')).toHaveLength(0)
    expect(ajenos(v.incidencias, 'e6')).toHaveLength(0)
    expect(v.tareas.every((t) => ['e6', 'e2', 'e11'].includes(t.empleadoId))).toBe(true)
  })

  it('RR. HH. ve todo', () => {
    expect(datosVisibles(datos, 'e1')).toEqual(datos)
  })

  it('una cuenta inactiva o inexistente no ve datos de nadie', () => {
    const v = datosVisibles(datos, 'e9')
    expect(v.empleados.map((e) => e.id)).toEqual(['e9'])
    expect([...v.solicitudes, ...v.tareas, ...v.incidencias]).toHaveLength(0)
    expect(datosVisibles(datos, 'nadie').empleados).toHaveLength(0)
  })
})

describe('validarSupervisor', () => {
  const { empleados } = datos

  it('acepta un supervisor activo o ninguno', () => {
    expect(validarSupervisor('e2', 'e10', empleados)).toBeUndefined()
    expect(validarSupervisor('e2', null, empleados)).toBeUndefined()
  })

  it('rechaza autoasignarse, trabajadores e inactivos', () => {
    expect(validarSupervisor('e6', 'e6', empleados)).toMatch(/propio/)
    expect(validarSupervisor('e2', 'e3', empleados)).toMatch(/supervisor activo/)
    const conInactivo = empleados.map((e) => (e.id === 'e10' ? { ...e, activo: false } : e))
    expect(validarSupervisor('e2', 'e10', conInactivo)).toMatch(/supervisor activo/)
  })

  it('impide ciclos de supervisión', () => {
    // José (e6) depende de Valeria (e1): Valeria no puede depender de José.
    expect(validarSupervisor('e1', 'e6', empleados)).toMatch(/ciclo/)
  })

  it('encuentra el equipo directo', () => {
    expect(equipoDe('e10', empleados).map((e) => e.id).sort()).toEqual(['e3', 'e9'])
  })
})
