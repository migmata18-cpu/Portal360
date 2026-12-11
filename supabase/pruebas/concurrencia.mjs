// Portal360 | Prueba de concurrencia REAL de la fase 4 (dos conexiones simultáneas a PostgreSQL 17).
// PGlite (npm run test:sql) tiene una sola conexión, así que no puede reproducir operaciones
// simultáneas. Este script arranca un PostgreSQL 17 local y temporal (paquete embedded-postgres),
// carga 01–08 + la migración 10 con datos ficticios y cruza operaciones entre dos sesiones.
// No se conecta a Supabase ni a internet; al terminar borra la base temporal.
//
// Uso (desde la carpeta del proyecto; los paquetes no se guardan en package.json):
//   npm install --no-save embedded-postgres@17.12.0-beta.19 pg@8
//   node supabase/pruebas/concurrencia.mjs
// Opcional: --migracion=<archivo> para probar otra versión de la migración 10 (por ejemplo la
// anterior, para ver los fallos que corrige esta revisión). PORTAL360_PG_MODULOS=<carpeta
// node_modules> si los paquetes están instalados en otro lugar.
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const RAIZ = new URL('../', import.meta.url)
const leer = (archivo) => readFileSync(new URL(archivo, RAIZ), 'utf8')
const arg = process.argv.find((a) => a.startsWith('--migracion='))
const MIGRACION = arg ? readFileSync(arg.slice('--migracion='.length), 'utf8') : leer('10_fase4_acceso.sql')
const MODULOS = process.env.PORTAL360_PG_MODULOS ?? new URL('../../node_modules/', import.meta.url).pathname
const importar = (ruta) => import(pathToFileURL(join(MODULOS, ruta)).href)
const { default: EmbeddedPostgres } = await importar('embedded-postgres/dist/index.js')
const { default: pg } = await importar('pg/lib/index.js')

const uuid = (id) => {
  const h = createHash('md5').update(`portal360-demo:${id}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
const E = { valeria: uuid('e1'), martin: uuid('e12'), luis: uuid('e2') }
const CORREO = { valeria: 'valeria.rojas@portal360.example', martin: 'martin.salazar@portal360.example', luis: 'luis.fernandez@portal360.example', jose: 'jose.paredes@portal360.example' }
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

// Base temporal: contraseña aleatoria de un solo uso, solo en 127.0.0.1.
const carpeta = mkdtempSync(join(tmpdir(), 'portal360-pg-'))
const clave = randomBytes(18).toString('hex')
const puerto = 55000 + Math.floor(Math.random() * 4000)
const servidor = new EmbeddedPostgres({ databaseDir: carpeta, user: 'postgres', password: clave, port: puerto, persistent: false, onLog: () => {}, onError: () => {} })
const conectar = async (base) => { const c = new pg.Client({ host: '127.0.0.1', port: puerto, user: 'postgres', password: clave, database: base }); await c.connect(); return c }

const resultados = []
const comprobar = (nombre, ok, detalle = '') => { resultados.push({ nombre, ok }); console.log(`${ok ? 'OK   ' : 'FALLA'} ${nombre}${detalle ? ` — ${detalle}` : ''}`) }

try {
  await servidor.initialise()
  await servidor.start()
  const raiz = await conectar('postgres')
  await raiz.query('create database base')
  const b = await conectar('base')
  await b.query(leer('pruebas/emulacion-supabase.sql'))
  await b.query('insert into auth.users (email, email_confirmed_at) values ($1, now()), ($2, now())', [CORREO.luis, CORREO.jose])
  for (const a of ['01_estructura.sql', '02_restricciones_indices.sql', '03_funciones.sql', '04_operaciones.sql', '05_seguridad.sql', '06_storage.sql', '07_datos_demo.sql']) await b.query(leer(a))
  await b.query('insert into auth.users (email, email_confirmed_at) values ($1, now()), ($2, now())', [CORREO.valeria, CORREO.martin])
  await b.query(leer('08_usuarios_demo.sql'))
  await b.query(MIGRACION)
  const AUTH = Object.fromEntries((await b.query('select email, id::text from auth.users')).rows.map((r) => [r.email, r.id]))
  await b.end()
  console.log(`PostgreSQL ${(await raiz.query('show server_version')).rows[0].server_version} local con la fase 3 + ${arg ? arg.slice(12) : '10_fase4_acceso.sql'}\n`)

  let n = 0
  /** Base nueva (copia de «base») para cada escenario. */
  const escenario = async () => { const nombre = `esc${++n}`; await raiz.query(`create database ${nombre} template base`); return nombre }

  /** Prepara la identidad dentro de la transacción, como Supabase con el JWT (o service_role). */
  const identidad = async (c, quien) => {
    if (quien === 'dueno') return
    if (quien === 'servidor') {
      await c.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', true)`)
      await c.query('set local role service_role')
      return
    }
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: AUTH[CORREO[quien]], role: 'authenticated' })])
    await c.query('set local role authenticated')
  }
  const intentar = (c, sql, params) => c.query(sql, params).then(() => ({ ok: true }), (e) => ({ ok: false, codigo: e.code, mensaje: e.message }))

  /**
   * Dos sesiones a la vez: A ejecuta su operación y NO confirma todavía; B lanza la suya mientras
   * tanto (si hay candado, queda esperando); luego A confirma y B termina.
   */
  const cruzar = async (base, a, bOp) => {
    const ca = await conectar(base)
    const cb = await conectar(base)
    await ca.query('begin'); await identidad(ca, a.quien)
    await cb.query('begin'); await identidad(cb, bOp.quien)
    const ra = await intentar(ca, a.sql, a.params)
    const pb = intentar(cb, bOp.sql, bOp.params)
    const espero = await Promise.race([pb.then(() => false), esperar(400).then(() => true)])
    await ca.query(ra.ok ? 'commit' : 'rollback')
    const rb = await pb
    await cb.query(rb.ok ? 'commit' : 'rollback')
    await ca.end(); await cb.end()
    return { ra, rb, espero }
  }
  const consultar = async (base, sql, params) => { const c = await conectar(base); const r = (await c.query(sql, params)).rows; await c.end(); return r }
  const admins = async (base) => Number((await consultar(base, `select count(*) from public.empleados where rol = 'admin' and activo and acceso_activo and auth_user_id is not null`))[0].count)
  const sinBloqueo = (r) => ![r.ra, r.rb].some((x) => x.codigo === '40P01')
  const motivo = (r) => [r.ra, r.rb].map((x, i) => `${'AB'[i]}: ${x.ok ? 'confirmada' : `rechazada («${x.mensaje}»)`}`).join('; ') + (r.espero ? '; B esperó a A' : '; B no esperó')

  // 1. Dos administradores se quitan el acceso mutuamente a la vez (Edge Function).
  {
    const base = await escenario()
    const r = await cruzar(base,
      { quien: 'servidor', sql: `select public.acceso_cambiar($1, $2, false, 'Prueba simultánea ficticia')`, params: [AUTH[CORREO.valeria], E.martin] },
      { quien: 'servidor', sql: `select public.acceso_cambiar($1, $2, false, 'Prueba simultánea ficticia')`, params: [AUTH[CORREO.martin], E.valeria] })
    const quedan = await admins(base)
    comprobar('1. Desactivación cruzada entre los dos administradores: queda al menos uno', quedan >= 1 && sinBloqueo(r), `${motivo(r)}; quedan ${quedan}`)
  }
  // 2. Se quitan el rol mutuamente a la vez (función de la fase 3 desde la aplicación).
  {
    const base = await escenario()
    const r = await cruzar(base,
      { quien: 'valeria', sql: `select public.cambiar_rol($1, 'supervisor')`, params: [E.martin] },
      { quien: 'martin', sql: `select public.cambiar_rol($1, 'supervisor')`, params: [E.valeria] })
    const quedan = await admins(base)
    comprobar('2. Cambio de rol cruzado: queda al menos uno', quedan >= 1 && sinBloqueo(r), `${motivo(r)}; quedan ${quedan}`)
  }
  // 3. Vías distintas a la vez: ficha inactiva (fase 3) contra desactivación de acceso (fase 4).
  {
    const base = await escenario()
    const m = (await consultar(base, 'select nombre, cargo_id, departamento_id, supervisor_id, dias_vacaciones from public.empleados where id = $1', [E.martin]))[0]
    const r = await cruzar(base,
      { quien: 'valeria', sql: 'select public.actualizar_empleado($1, $2, $3, $4, $5, $6, false)', params: [E.martin, m.nombre, m.cargo_id, m.departamento_id, m.supervisor_id, m.dias_vacaciones] },
      { quien: 'servidor', sql: `select public.acceso_cambiar($1, $2, false, 'Prueba simultánea ficticia')`, params: [AUTH[CORREO.martin], E.valeria] })
    const quedan = await admins(base)
    comprobar('3. Ficha inactiva + acceso desactivado cruzados: queda al menos uno', quedan >= 1 && sinBloqueo(r), `${motivo(r)}; quedan ${quedan}`)
  }
  // 4. Dos sesiones del SQL Editor a la vez (sin funciones: cambio directo de la columna).
  {
    const base = await escenario()
    const r = await cruzar(base,
      { quien: 'dueno', sql: 'update public.empleados set acceso_activo = false where id = $1', params: [E.martin] },
      { quien: 'dueno', sql: 'update public.empleados set acceso_activo = false where id = $1', params: [E.valeria] })
    const quedan = await admins(base)
    comprobar('4. Cambios directos simultáneos desde el SQL Editor: queda al menos uno', quedan >= 1 && sinBloqueo(r), `${motivo(r)}; quedan ${quedan}`)
  }
  // 5. Dos invitaciones a la misma ficha a la vez (Valeria y Martín pulsan «Invitar»).
  {
    const base = await escenario()
    const c = await conectar(base)
    await c.query('begin'); await identidad(c, 'valeria')
    const ana = (await c.query(`select public.crear_empleado('Ana Ficticia', 'ana.ficticia@portal360.example', 1, 1::smallint, 'trabajador', null, current_date, 0) as id`)).rows[0].id
    await c.query('commit'); await c.end()
    const nueva = MIGRACION.includes('p_horas integer)\nreturns table (invitacion_id')
    const sql = nueva ? 'select * from public.acceso_preparar_invitacion($1, $2, false, 24)' : 'select * from public.acceso_preparar_invitacion($1, $2, false)'
    const r = await cruzar(base, { quien: 'servidor', sql, params: [AUTH[CORREO.valeria], ana] }, { quien: 'servidor', sql, params: [AUTH[CORREO.martin], ana] })
    const correos = [r.ra, r.rb].filter((x) => x.ok).length
    const abiertas = Number((await consultar(base, `select count(*) from public.invitaciones where empleado_id = $1 and estado = 'Enviada'`, [ana]))[0].count)
    comprobar('5. Dos invitaciones simultáneas: solo una pasa a enviar el correo y queda una abierta', correos === 1 && abiertas === 1 && sinBloqueo(r),
      `${motivo(r)}; correos que se enviarían: ${correos}; invitaciones abiertas: ${abiertas}`)
  }
  // 6. Invitación y desactivación del mismo empleado a la vez, en los dos órdenes.
  if (MIGRACION.includes('returns table (invitacion_id')) {
    for (const orden of ['invitar primero', 'desactivar primero']) {
      const base = await escenario()
      const c = await conectar(base)
      await c.query('begin'); await identidad(c, 'valeria')
      const ana = (await c.query(`select public.crear_empleado('Ana Ficticia', 'ana.ficticia@portal360.example', 1, 1::smallint, 'trabajador', null, current_date, 0) as id`)).rows[0].id
      await c.query('commit'); await c.end()
      const inv = { quien: 'servidor', sql: 'select * from public.acceso_preparar_invitacion($1, $2, false, 24)', params: [AUTH[CORREO.valeria], ana] }
      const des = { quien: 'servidor', sql: `select public.acceso_cambiar($1, $2, false, 'Prueba simultánea ficticia')`, params: [AUTH[CORREO.martin], ana] }
      const r = orden === 'invitar primero' ? await cruzar(base, inv, des) : await cruzar(base, des, inv)
      const f = (await consultar(base, `select e.acceso_activo, (select count(*) from public.invitaciones i where i.empleado_id = e.id and i.estado = 'Enviada')::int as abiertas from public.empleados e where e.id = $1`, [ana]))[0]
      comprobar(`6. Invitar y desactivar a la vez (${orden}): ninguna invitación abierta con el acceso desactivado`, !f.acceso_activo && f.abiertas === 0 && sinBloqueo(r), motivo(r))
    }
    // 7. La persona abre el enlace justo cuando RR. HH. la desactiva.
    for (const orden of ['enlace primero', 'desactivar primero']) {
      const base = await escenario()
      const c = await conectar(base)
      await c.query('begin'); await identidad(c, 'valeria')
      const ana = (await c.query(`select public.crear_empleado('Ana Ficticia', 'ana.ficticia@portal360.example', 1, 1::smallint, 'trabajador', null, current_date, 0) as id`)).rows[0].id
      await c.query('commit'); await identidad(c, 'dueno')
      await c.query('begin'); await identidad(c, 'servidor')
      await c.query('select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [AUTH[CORREO.valeria], ana])
      await c.query('commit')
      await c.query(`insert into auth.users (email) values ('ana.ficticia@portal360.example')`)
      await c.end()
      const enlace = { quien: 'dueno', sql: `update auth.users set email_confirmed_at = now() where email = 'ana.ficticia@portal360.example'`, params: [] }
      const des = { quien: 'servidor', sql: `select public.acceso_cambiar($1, $2, false, 'Prueba simultánea ficticia')`, params: [AUTH[CORREO.valeria], ana] }
      const r = orden === 'enlace primero' ? await cruzar(base, enlace, des) : await cruzar(base, des, enlace)
      const f = (await consultar(base, `select e.acceso_activo, e.auth_user_id is not null as vinculada,
        (select string_agg(i.estado::text, ',') from public.invitaciones i where i.empleado_id = e.id) as invitaciones from public.empleados e where e.id = $1`, [ana]))[0]
      const coherente = orden === 'enlace primero' ? f.vinculada && f.invitaciones === 'Aceptada' : !f.vinculada && f.invitaciones === 'Revocada'
      comprobar(`7. Abrir el enlace y desactivar a la vez (${orden}): estado coherente y acceso desactivado`, coherente && !f.acceso_activo && sinBloqueo(r),
        `${motivo(r)}; vinculada: ${f.vinculada ? 'sí' : 'no'}; invitación: ${f.invitaciones}`)
    }
  }
  await raiz.end()
} finally {
  await servidor.stop().catch(() => {})
  rmSync(carpeta, { recursive: true, force: true })
}

const fallas = resultados.filter((r) => !r.ok).length
console.log(`\n${resultados.length - fallas}/${resultados.length} comprobaciones correctas.`)
process.exitCode = fallas ? 1 : 0
