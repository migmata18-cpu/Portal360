import { describe, expect, it } from 'vitest'
import type { Solicitud, Soporte } from '@/tipos'
import { configSinFeriados } from '@/pruebas'
import { estadoDocumental, fechaLimite, necesitaAccion, puedeCargar, resumenDocumental, transicion, validarArchivo } from './documentos'

const config = configSinFeriados()
const permiso = (extra: Partial<Solicitud> = {}): Solicitud => ({
  id: 's', empleadoId: 'e', tipo: 'Permiso por estudios', desde: '2026-12-01', hasta: '2026-12-02',
  motivo: 'Examen final', estado: 'Aprobada', creada: '2026-11-20', urgente: false, historial: [], ...extra,
})
const soporte = (estado: Soporte['estado'], version = 1): Soporte => ({
  id: `d${version}`, solicitudId: 's', empleadoId: 'e', version, estado, fueraDePlazo: false,
  archivo: { nombre: 'a.pdf', tamano: 10, tipo: 'application/pdf' }, cargadoEn: '2026-12-02T10:00:00Z',
})

describe('soportes documentales', () => {
  it('calcula el plazo según la configuración del permiso', () => {
    expect(fechaLimite(permiso(), config)).toBe('2026-12-07') // fin + 5 días
    expect(fechaLimite(permiso({ tipo: 'Permiso personal' }), config)).toBeNull()
    expect(fechaLimite(permiso({ tipo: 'Vacaciones' }), config)).toBeNull()
  })

  it('recorre todos los estados', () => {
    const s = permiso()
    expect(estadoDocumental(permiso({ tipo: 'Permiso personal' }), [], config, '2026-12-03')).toBe('No requerido')
    expect(estadoDocumental(permiso({ estado: 'Pendiente' }), [], config, '2026-12-03')).toBeNull()
    expect(estadoDocumental(s, [], config, '2026-12-03')).toBe('Pendiente')
    expect(estadoDocumental(s, [soporte('Cargado')], config, '2026-12-03')).toBe('Cargado')
    expect(estadoDocumental(s, [soporte('En revisión')], config, '2026-12-03')).toBe('En revisión')
    expect(estadoDocumental(s, [soporte('Validado')], config, '2026-12-20')).toBe('Validado')
    expect(estadoDocumental(s, [soporte('Rechazado')], config, '2026-12-03')).toBe('Rechazado')
    expect(estadoDocumental(s, [soporte('Rechazado')], config, '2026-12-08')).toBe('Vencido')
    expect(estadoDocumental(s, [], config, '2026-12-08')).toBe('Vencido')
  })

  it('usa la versión más reciente al volver a presentar', () => {
    expect(estadoDocumental(permiso(), [soporte('Rechazado', 1), soporte('Cargado', 2)], config, '2026-12-03')).toBe('Cargado')
  })

  it('permite cargar desde el inicio del permiso aprobado, incluso fuera de plazo', () => {
    expect(puedeCargar(permiso(), config, '2026-11-30')).toBe(false)
    expect(puedeCargar(permiso(), config, '2026-12-01')).toBe(true)
    expect(puedeCargar(permiso(), config, '2027-01-30')).toBe(true)
    expect(puedeCargar(permiso({ estado: 'Pendiente' }), config, '2026-12-01')).toBe(false)
    expect(puedeCargar(permiso({ tipo: 'Permiso personal' }), config, '2026-12-01')).toBe(false)
  })

  it('solo permite transiciones válidas de revisión', () => {
    expect(transicion('Cargado', 'iniciar')).toBe('En revisión')
    expect(transicion('En revisión', 'validar')).toBe('Validado')
    expect(transicion('Cargado', 'rechazar')).toBe('Rechazado')
    expect(transicion('Validado', 'rechazar')).toBeNull()
    expect(transicion('Rechazado', 'validar')).toBeNull()
    expect(transicion('En revisión', 'iniciar')).toBeNull()
  })

  it('valida formato y tamaño del archivo', () => {
    expect(validarArchivo({ nombre: 'a.pdf', tamano: 1000, tipo: 'application/pdf' })).toBeUndefined()
    expect(validarArchivo({ nombre: 'a.docx', tamano: 1000, tipo: 'application/msword' })).toMatch(/Formato/)
    expect(validarArchivo({ nombre: 'a.png', tamano: 6 * 1024 * 1024, tipo: 'image/png' })).toMatch(/5 MB/)
    expect(validarArchivo({ nombre: 'a.png', tamano: 0, tipo: 'image/png' })).toMatch(/vacío/)
  })

  it('resume el cumplimiento y señala lo que requiere acción', () => {
    const otras = [permiso({ id: 'x' }), permiso({ id: 'y' }), permiso({ id: 'z', tipo: 'Permiso personal' })]
    const docs = [soporte('Validado'), { ...soporte('Cargado'), solicitudId: 'x' }]
    const r = resumenDocumental([permiso(), ...otras], docs, config, '2026-12-03')
    expect(r).toMatchObject({ requeridos: 3, validados: 1, porRevisar: 1, pendientes: 1, cumplimiento: 33 })
    expect(necesitaAccion('Vencido')).toBe(true)
    expect(necesitaAccion('Validado')).toBe(false)
    expect(resumenDocumental([], [], config, '2026-12-03').cumplimiento).toBe(100)
  })
})
