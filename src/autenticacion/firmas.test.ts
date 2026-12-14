// Cada llamada del repositorio autenticado a una función de la base usa un nombre y unos parámetros que
// existen en los SQL de Portal360 (04, 10 y 12). Un nombre mal escrito fallaría solo en producción.
import { describe, expect, it } from 'vitest'
import operaciones from '../../supabase/04_operaciones.sql?raw'
import acceso from '../../supabase/10_fase4_acceso.sql?raw'
import integracion from '../../supabase/12_fase5_integracion.sql?raw'
import fuente from './repositorioSupabase.ts?raw'

const SQL = [operaciones, acceso, integracion].join('\n')

/** Funciones públicas definidas en los SQL, con sus parámetros. */
function funcionesSql(): Map<string, string[]> {
  const mapa = new Map<string, string[]>()
  for (const m of SQL.matchAll(/create (?:or replace )?function public\.(\w+)\(([^)]*)\)/g)) {
    const parametros = m[2].split(',').map((p) => p.trim().split(/\s+/)[0]).filter(Boolean)
    mapa.set(m[1], parametros)
  }
  return mapa
}

/** Llamadas rpc('nombre', { p_x: …, p_y: … }) del repositorio. */
function llamadas(): { nombre: string; claves: string[] }[] {
  const r: { nombre: string; claves: string[] }[] = []
  for (const m of fuente.matchAll(/rpc\('(\w+)'(?:,\s*\{([^}]*)\})?/g)) {
    r.push({ nombre: m[1], claves: [...(m[2] ?? '').matchAll(/\b(p_?\w*):/g)].map((x) => x[1]).filter((c) => c.startsWith('p')) })
  }
  // La función borrador() arma los parámetros de guardar_evaluacion y enviar_evaluacion.
  const borrador = /return \{ (p_evaluacion[^}]*)\}/.exec(fuente)?.[1] ?? ''
  for (const nombre of ['guardar_evaluacion', 'enviar_evaluacion']) r.push({ nombre, claves: [...borrador.matchAll(/\b(p_\w+):/g)].map((x) => x[1]) })
  return r
}

describe('firmas de las funciones de la base', () => {
  const sql = funcionesSql()
  const usadas = llamadas()

  it('el repositorio usa al menos 45 funciones de la base', () => {
    expect(new Set(usadas.map((u) => u.nombre)).size).toBeGreaterThanOrEqual(45)
  })

  it.each(usadas.map((u) => [u.nombre, u.claves] as const))('%s existe y acepta %j', (nombre, claves) => {
    expect(sql.has(nombre), `public.${nombre} no está en los SQL`).toBe(true)
    for (const c of claves) expect(sql.get(nombre), `${nombre} no tiene el parámetro ${c}`).toContain(c)
  })

  it('las funciones que solo puede ejecutar el servidor no se llaman desde el navegador', () => {
    const nombres = usadas.map((u) => u.nombre)
    expect(nombres).not.toContain('registrar_calculo_bono')
    expect(nombres).not.toContain('registrar_estimacion_vacacional')
  })
})
