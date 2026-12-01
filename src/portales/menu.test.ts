import { House, UsersRound } from 'lucide-react'
import { describe, expect, test } from 'vitest'
import { estaActiva } from './menu'

const inicio = { ruta: '/portal', texto: 'Inicio', icono: House }
const solicitudes = { ruta: '/portal/solicitudes', texto: 'Solicitudes', icono: House, tambien: ['/portal/vacaciones', '/portal/solicitudes/'] }
const equipo = { ruta: '/equipo', texto: 'Mi equipo', icono: UsersRound, tambien: ['/equipo/'] }

describe('opción activa del menú lateral', () => {
  test('Inicio solo se activa en su ruta exacta', () => {
    expect(estaActiva(inicio, '/portal')).toBe(true)
    expect(estaActiva(inicio, '/portal/')).toBe(true)
    expect(estaActiva(inicio, '/portal/solicitudes')).toBe(false)
  })
  test('las subsecciones mantienen activa su sección', () => {
    expect(estaActiva(solicitudes, '/portal/vacaciones')).toBe(true)
    expect(estaActiva(solicitudes, '/portal/solicitudes/s1')).toBe(true)
    expect(estaActiva(equipo, '/equipo/calendario')).toBe(true)
  })
  test('una ruta solo activa una opción', () => {
    const rutas = ['/portal', '/portal/vacaciones', '/equipo', '/equipo/evaluaciones/x']
    for (const r of rutas) expect([inicio, solicitudes, equipo].filter((e) => estaActiva(e, r))).toHaveLength(1)
  })
  test('no confunde rutas con el mismo prefijo', () => {
    expect(estaActiva(equipo, '/equipos')).toBe(false)
  })
})
