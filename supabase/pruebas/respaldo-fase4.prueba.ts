// Respaldo, reversión y restauración de la fase 4 (supabase/respaldo-fase4/), con datos ficticios.
// Comprueba que: el respaldo no toca nada (ni el respaldo anterior), revertir deja la estructura
// idéntica a la fase 3, restaurar devuelve los datos exactos y la migración 10 se puede volver a aplicar.
import type { PGlite } from '@electric-sql/pglite'
import { describe, expect, test } from 'vitest'
import { crearBase, filas, leerSql, uuid, valor } from './base'

const E = { valeria: uuid('e1'), luis: uuid('e2'), jose: uuid('e6') }
const RESPALDO = leerSql('respaldo-fase4/1_respaldo.sql')
const REVERTIR = leerSql('respaldo-fase4/2_revertir.sql')
const RESTAURAR = leerSql('respaldo-fase4/3_restaurar_datos.sql')
const MIGRACION = leerSql('10_fase4_acceso.sql')

/** Contenido de las 52 tablas de la fase 3 (columnas de la fase 3), para comparar exactamente. */
async function datos(db: PGlite, columnasFase3: Record<string, string[]>) {
  const r: Record<string, string[]> = {}
  for (const [t, cols] of Object.entries(columnasFase3)) {
    const lista = cols.map((c) => `"${c}"`).join(', ')
    r[t] = (await filas<{ x: string }>(db, `select jsonb_build_array(${lista})::text as x from public."${t}" order by 1`)).map((f) => f.x)
  }
  return r
}
async function columnas(db: PGlite) {
  const r: Record<string, string[]> = {}
  for (const f of await filas<{ t: string; c: string }>(db, `select table_name as t, column_name as c from information_schema.columns
    where table_schema = 'public' and table_name in (select tablename from pg_tables where schemaname = 'public') order by table_name, ordinal_position`)) (r[f.t] ??= []).push(f.c)
  return r
}
/** Cambios de la fase 4 y de datos normales, como los que podría haber antes de decidir volver atrás. */
async function usarFase4(db: PGlite) {
  const auth = async (correo: string) => valor<string>(db, 'select id::text from auth.users where email = $1', [correo])
  const valeria = await auth('valeria.rojas@portal360.example')
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: valeria, role: 'authenticated' })])
  await db.exec('set role authenticated')
  const ana = await valor<string>(db, `select public.crear_empleado('Ana Ficticia', 'ana.ficticia@portal360.example', 1, 1::smallint, 'trabajador', null, current_date, 0)`)
  await db.query(`select public.cambiar_rol($1, 'admin')`, [E.jose])
  await db.query('select public.guardar_avatar(3::smallint, 2::smallint)')
  await db.exec('reset role')
  await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`)
  await db.exec('set role service_role')
  await db.query('select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, ana])
  await db.query(`select public.acceso_cambiar($1, $2, false, 'Prueba de reversión ficticia')`, [valeria, E.luis])
  await db.exec('reset role')
  await db.query(`select set_config('request.jwt.claims', '', false)`)
  return ana
}

describe('Respaldo previo a la migración 10', () => {
  test('copia 52 tablas y la estructura; no toca el respaldo anterior; no se repite ni se hace después de la migración', async () => {
    const db = await crearBase()
    // Simula el respaldo anterior de las pruebas reales: debe quedar intacto.
    await db.exec(`create schema respaldo_pruebas; create table respaldo_pruebas._info as select now() as creado_en, 52 as tablas`)
    const antes = await valor(db, 'select creado_en::text from respaldo_pruebas._info')
    await db.exec(RESPALDO)
    expect(await valor(db, 'select count(*)::int from respaldo_fase4._tablas')).toBe(52)
    expect(await valor(db, `select count(*)::int from respaldo_fase4._estructura where tipo = 'funcion'`)).toBeGreaterThan(90)
    expect(await valor(db, 'select count(*)::int from respaldo_fase4._auth_usuarios')).toBe(4)
    expect(await valor(db, 'select creado_en::text from respaldo_pruebas._info')).toBe(antes)
    for (const rol of ['anon', 'authenticated']) expect(await valor(db, `select has_schema_privilege($1, 'respaldo_fase4', 'usage')`, [rol])).toBe(false)
    await expect(db.exec(RESPALDO)).rejects.toThrow(/Ya existe un respaldo/)
    const otra = await crearBase()
    await otra.exec(MIGRACION)
    await expect(otra.exec(RESPALDO)).rejects.toThrow(/ya está aplicada/)
  })
})

describe('Volver atrás', () => {
  test('revertir deja la estructura idéntica a la fase 3, conserva el historial y mantiene bloqueados a los desactivados; restaurar devuelve los datos exactos', async () => {
    const db = await crearBase()
    const cols = await columnas(db)
    const original = await datos(db, cols)
    await db.exec(RESPALDO)
    await db.exec(MIGRACION)
    await usarFase4(db)
    await db.exec(REVERTIR) // si la estructura no quedara idéntica, el propio script fallaría
    expect(await valor(db, `select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'empleados' and column_name = 'acceso_activo'`)).toBe(0)
    expect(await valor(db, `select to_regclass('public.invitaciones') is null`)).toBe(true)
    expect(await valor(db, 'select count(*)::int from respaldo_fase4.revertido_invitaciones')).toBe(1)
    expect(await valor(db, 'select count(*)::int from respaldo_fase4.revertido_cambios_acceso')).toBe(1)
    // Luis tenía el acceso desactivado: en la fase 3 sigue sin poder entrar (ficha inactiva).
    expect(await filas(db, 'select empleado_id::text from respaldo_fase4.revertido_accesos')).toEqual([{ empleado_id: E.luis }])
    expect(await valor(db, 'select activo from public.empleados where id = $1', [E.luis])).toBe(false)
    await db.exec(RESTAURAR)
    expect(await datos(db, cols)).toEqual(original)
    // La fase 4 se puede volver a aplicar y la verificación da todo OK.
    await db.exec(MIGRACION)
    const v = await filas<{ estado: string; comprobacion: string }>(db, leerSql('11_verificacion_fase4.sql'))
    expect(v.filter((x) => x.estado !== 'OK')).toEqual([])
  })
  test('revertir dos veces o sin respaldo no hace nada', async () => {
    const db = await crearBase()
    await db.exec(MIGRACION)
    await expect(db.exec(REVERTIR)).rejects.toThrow(/No hay respaldo/)
    const db2 = await crearBase()
    await db2.exec(RESPALDO)
    await expect(db2.exec(REVERTIR)).rejects.toThrow(/no está aplicada/)
  })
  test('restaurar solo los datos conservando la fase 4: datos exactos, historial de la ficha nueva fuera y accesos desactivados intactos', async () => {
    const db = await crearBase()
    const cols = await columnas(db)
    const original = await datos(db, cols)
    const datosSin = await datos(db, { ...cols, configuracion: cols.configuracion.filter((c) => c !== 'separacion_estricta') })
    expect(Object.keys(original)).toHaveLength(52)
    await db.exec(RESPALDO)
    await db.exec(MIGRACION)
    const ana = await usarFase4(db)
    await db.exec(RESTAURAR)
    // En la fase 4 la separación estricta es obligatoria: es la única columna que no vuelve a su valor anterior.
    const sinSeparacion = { ...cols, configuracion: cols.configuracion.filter((c) => c !== 'separacion_estricta') }
    expect(await datos(db, sinSeparacion)).toEqual(datosSin)
    expect(await valor(db, 'select separacion_estricta from public.configuracion')).toBe(true)
    expect(await valor(db, 'select count(*)::int from public.invitaciones where empleado_id = $1', [ana])).toBe(0)
    // Luis sigue con el acceso desactivado (coincide con el bloqueo en Auth); se reactiva por la vía normal.
    expect(await valor(db, 'select acceso_activo from public.empleados where id = $1', [E.luis])).toBe(false)
    expect(await valor(db, 'select count(*)::int from public.cambios_acceso')).toBe(1)
    const v = await filas<{ estado: string; orden: number }>(db, leerSql('11_verificacion_fase4.sql'))
    // 12 «Fichas con acceso desactivado» = 1 (Luis) y 18 «bloqueo en Auth» = 1: aquí no hay Auth real que lo bloquee.
    expect(v.filter((x) => x.estado !== 'OK').map((x) => x.orden)).toEqual([12, 18])
  })
  test('si falla la comprobación final, no cambia nada', async () => {
    const db = await crearBase()
    await db.exec(RESPALDO)
    await db.exec(MIGRACION)
    // Una diferencia de estructura ajena a la migración 10 (alguien creó una función a mano).
    await db.exec(`create function public.funcion_ajena() returns int language sql set search_path = '' as $$ select 1 $$`)
    await expect(db.exec(REVERTIR)).rejects.toThrow(/no quedó igual.*funcion_ajena/)
    await db.exec('rollback').catch(() => {})
    expect(await valor(db, `select count(*)::int from information_schema.columns where table_name = 'empleados' and column_name = 'acceso_activo'`)).toBe(1)
    expect(await valor(db, `select to_regclass('respaldo_fase4.revertido_invitaciones') is null`)).toBe(true)
  })
})
