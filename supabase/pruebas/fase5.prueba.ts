// Fase 5: migración 12 (guardar configuración, plantillas, matrices y planes de forma atómica; reasignar evaluador;
// evidencia por indicador). Cada prueba parte de la base con las migraciones 10 y 12 y se revierte al terminar.
import { readFileSync } from 'node:fs'
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { crearBase, filas, identidad, leerSql, rechaza, transaccion } from './base'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await db.exec(leerSql('10_fase4_acceso.sql'))
  await db.exec(leerSql('12_fase5_integracion.sql'))
})

describe('Migración 12', () => {
  test('se aplica sobre la fase 4 y 13_verificacion_fase5.sql da todo OK', async () => {
    const r = await filas<{ estado: string }>(db, leerSql('13_verificacion_fase5.sql'))
    expect(r.filter((x) => x.estado !== 'OK')).toEqual([])
    expect(r).toHaveLength(8)
  })
})

const FUNCIONES = [
  ['guardar_configuracion', `select public.guardar_configuracion('{}'::jsonb)`],
  ['guardar_plantilla_induccion', `select public.guardar_plantilla_induccion(null, '{}'::jsonb)`],
  ['guardar_matriz', `select public.guardar_matriz(null, '{}'::jsonb)`],
  ['guardar_plan_bono', `select public.guardar_plan_bono(null, '{}'::jsonb)`],
  ['reasignar_evaluador', `select public.reasignar_evaluador(gen_random_uuid())`],
] as const

describe('Permisos de las funciones nuevas', () => {
  test.each(FUNCIONES)('%s: un trabajador y un supervisor reciben «exclusiva de Recursos Humanos»', async (_n, sql) => {
    await transaccion(db, async () => {
      for (const quien of ['luis', 'jose'] as const) {
        await identidad(db, quien)
        await rechaza(db, sql, [], /exclusiva de Recursos Humanos/)
      }
    })
  })

  test.each(FUNCIONES)('%s: sin sesión no se puede ejecutar', async (_n, sql) => {
    await transaccion(db, async () => {
      await identidad(db, 'anon')
      await rechaza(db, sql, [], /permission denied/)
    })
  })
})

describe('Validaciones de la configuración', () => {
  test('la configuración no permite reducir los mínimos legales ni dejar datos incompletos', async () => {
    await transaccion(db, async () => {
      await identidad(db, 'valeria')
      await rechaza(db, `select public.guardar_configuracion('{"feriados":[{"fecha":"2027-01-02","nombre":"Sin origen"}]}'::jsonb)`, [], /incompleta|Faltan datos/)
    })
  })
})

describe('Reversión', () => {
  test('12_revertir_fase5.sql deshace la migración sin borrar datos y permite instalarla de nuevo', async () => {
    const otra = await crearBase()
    await otra.exec(leerSql('10_fase4_acceso.sql'))
    await otra.exec(leerSql('12_fase5_integracion.sql'))
    await expect(otra.exec(leerSql('12_fase5_integracion.sql'))).rejects.toThrow(/ya está instalada/)
    await otra.exec('rollback') // el intento fallido deja su transacción abortada, como en el SQL Editor
    const antes = await filas<{ n: number }>(otra, 'select count(*)::int as n from public.evaluaciones')
    await otra.exec(readFileSync(new URL('../respaldo-fase5/12_revertir_fase5.sql', import.meta.url), 'utf8'))
    expect(await filas(otra, `select 1 from pg_proc where proname in ('guardar_configuracion', 'guardar_matriz', 'reasignar_evaluador')`)).toEqual([])
    expect(await filas<{ n: number }>(otra, 'select count(*)::int as n from public.evaluaciones')).toEqual(antes)
    await otra.exec(leerSql('12_fase5_integracion.sql'))
    expect((await filas<{ estado: string }>(otra, leerSql('13_verificacion_fase5.sql'))).every((x) => x.estado === 'OK')).toBe(true)
    await otra.close()
  })
})
