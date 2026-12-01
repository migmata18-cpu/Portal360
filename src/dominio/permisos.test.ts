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
    for (const lista of [v.solicitudes, v.inducciones, v.reconocimientos, v.incidencias, v.soportes]) expect(ajenos(lista, 'e2')).toHaveLength(0)
    expect(v.plantillas).toHaveLength(0)
    expect(v.solicitudes.length).toBeGreaterThan(0)
  })

  it('un trabajador ve la cobertura de su departamento sin saber de quién se trata', () => {
    const v = datosVisibles(datos, 'e2')
    expect(v.plantilla).toEqual({ Tecnología: 3 })
    const ajenas = v.ausencias.filter((a) => a.empleadoId !== 'e2')
    expect(ajenas.length).toBeGreaterThan(0)
    expect(ajenas.every((a) => a.empleadoId === null && a.solicitudId === null && a.departamento === 'Tecnología')).toBe(true)
  })

  it('un supervisor ve fechas y categoría de su equipo, nunca motivos, tipos ni documentos', () => {
    const v = datosVisibles(datos, 'e6')
    expect(v.empleados.map((e) => e.id).sort()).toEqual(['e11', 'e2', 'e6'])
    expect(ajenos(v.solicitudes, 'e6')).toHaveLength(0)
    expect(ajenos(v.incidencias, 'e6')).toHaveLength(0)
    expect(v.soportes).toHaveLength(0)
    const delEquipo = v.ausencias.filter((a) => a.empleadoId && a.empleadoId !== 'e6')
    expect(delEquipo.length).toBeGreaterThan(0)
    expect(delEquipo.every((a) => a.solicitudId === null)).toBe(true)
    expect(JSON.stringify(v.ausencias)).not.toMatch(/médic|motivo|Consulta/i)
  })

  it('RR. HH. ve todo, con enlace a cada ficha', () => {
    const v = datosVisibles(datos, 'e1')
    expect(v.solicitudes).toEqual(datos.solicitudes)
    expect(v.soportes).toEqual(datos.soportes)
    expect(v.ausencias.every((a) => a.solicitudId)).toBe(true)
    expect(v.ausencias.some((a) => a.estado === ('Rechazada' as never))).toBe(false)
  })

  it('una cuenta inactiva o inexistente no ve datos de nadie', () => {
    const v = datosVisibles(datos, 'e9')
    expect(v.empleados.map((e) => e.id)).toEqual(['e9'])
    expect([...v.solicitudes, ...v.inducciones, ...v.reconocimientos, ...v.incidencias, ...v.soportes, ...v.ausencias]).toHaveLength(0)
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
    expect(validarSupervisor('e1', 'e6', empleados)).toMatch(/ciclo/)
  })

  it('encuentra el equipo directo', () => {
    expect(equipoDe('e10', empleados).map((e) => e.id).sort()).toEqual(['e3', 'e9'])
  })
})
