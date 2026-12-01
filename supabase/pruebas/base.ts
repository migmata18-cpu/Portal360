// Base de datos de prueba en memoria (PGlite = PostgreSQL 17 en WebAssembly) con los SQL de Portal360.
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect } from 'vitest'

const leer = (archivo: string) => readFileSync(new URL(`../${archivo}`, import.meta.url), 'utf8')

export const ARCHIVOS = [
  '01_estructura.sql', '02_restricciones_indices.sql', '03_funciones.sql', '04_operaciones.sql',
  '05_seguridad.sql', '06_storage.sql', '07_datos_demo.sql',
]

/** Mismo identificador determinista que usa scripts/generar-semilla-sql.ts. */
export const uuid = (id: string) => {
  const h = createHash('md5').update(`portal360-demo:${id}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export const CUENTAS = {
  luis: 'luis.fernandez@portal360.example',
  jose: 'jose.paredes@portal360.example',
  valeria: 'valeria.rojas@portal360.example',
  martin: 'martin.salazar@portal360.example',
} as const
export type Quien = keyof typeof CUENTAS | 'anon' | 'servidor' | { correo: string }

/** Base vacía con solo la emulación de Supabase (como un proyecto nuevo). */
export async function crearBaseVacia(): Promise<PGlite> {
  const db = new PGlite({ extensions: { btree_gist } })
  await db.exec(leer('pruebas/emulacion-supabase.sql'))
  return db
}

export const leerSql = leer

export async function crearBase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { btree_gist } })
  await db.exec(leer('pruebas/emulacion-supabase.sql'))
  // Dos cuentas existen ANTES de cargar los datos (las vincula 08) y dos se crean DESPUÉS (las vincula el trigger).
  await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()), ($2, now())', [CUENTAS.luis, CUENTAS.jose])
  for (const a of ARCHIVOS) await db.exec(leer(a))
  await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()), ($2, now())', [CUENTAS.valeria, CUENTAS.martin])
  await db.exec(leer('08_usuarios_demo.sql'))
  return db
}

/** Cambia la identidad dentro de la transacción en curso, como lo haría Supabase con el JWT de la sesión. */
export async function identidad(db: PGlite, quien: Quien) {
  await db.exec('reset role')
  if (quien === 'anon') {
    await db.exec(`select set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon`)
  } else if (quien === 'servidor') {
    await db.exec(`select set_config('request.jwt.claims', '{"role":"service_role"}', true); set local role service_role`)
  } else {
    const correo = typeof quien === 'string' ? CUENTAS[quien] : quien.correo
    const r = await db.query<{ id: string }>('select id from auth.users where email = $1', [correo])
    const claims = JSON.stringify({ sub: r.rows[0].id, role: 'authenticated', email: correo })
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
    await db.exec('set local role authenticated')
  }
}

/** Ejecuta un escenario como una persona y lo revierte al terminar: cada prueba parte de los mismos datos. */
export async function como<T>(db: PGlite, quien: Quien, escenario: () => Promise<T>): Promise<T> {
  await db.exec('begin')
  try {
    await identidad(db, quien)
    return await escenario()
  } finally {
    await db.exec('rollback')
  }
}

/** Agrupa varios pasos (con distintas identidades) en una transacción que siempre se revierte. */
export async function transaccion(db: PGlite, pasos: () => Promise<void>) {
  await db.exec('begin')
  try {
    await pasos()
  } finally {
    await db.exec('rollback')
  }
}

export async function filas<T = Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows
}

export async function valor<T = unknown>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<Record<string, T>>(sql, params)
  return Object.values(r.rows[0] ?? {})[0] as T
}

/** La instrucción debe fallar con un mensaje que coincida. La transacción sigue utilizable. */
export async function rechaza(db: PGlite, sql: string, params: unknown[], mensaje: RegExp) {
  await db.exec('savepoint intento')
  let error: unknown = null
  try {
    await db.query(sql, params)
  } catch (e) {
    error = e
  }
  await db.exec('rollback to savepoint intento')
  expect(error, `Se esperaba un rechazo: ${sql}`).not.toBeNull()
  expect((error as Error).message).toMatch(mensaje)
}
