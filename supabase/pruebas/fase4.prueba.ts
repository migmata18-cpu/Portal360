// Fase 4: migración 10 (acceso desactivable, invitaciones, separación estricta y funciones de cuenta).
// Cada prueba parte de la base de la fase 3 con la migración 10 aplicada, y se revierte al terminar.
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { CUENTAS, crearBase, filas, identidad, leerSql, rechaza, transaccion, uuid, valor } from './base'

let db: PGlite
const E = { valeria: uuid('e1'), luis: uuid('e2'), andres: uuid('e4'), martin: uuid('e12'), sofia: '' }
const AUTH: Record<string, string> = {}
const DENEGADO = /permission denied|permiso denegado/i

beforeAll(async () => {
  db = await crearBase()
  await db.exec(leerSql('10_fase4_acceso.sql'))
  E.sofia = await valor<string>(db, `select id::text from public.empleados where correo = 'sofia.herrera@portal360.example'`)
  for (const r of await filas<{ email: string; id: string }>(db, 'select email, id::text from auth.users')) AUTH[r.email] = r.id
})

/** Id de Auth de una cuenta de prueba (leído al inicio, como propietario). */
const authId = async (correo: string) => AUTH[correo]
/** Vuelve a la sesión del propietario (SQL Editor), sin claims. */
const dueno = async () => {
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims', '', true)`)
}
const servidor = (sql: string, params: unknown[] = []) => identidad(db, 'servidor').then(() => db.query(sql, params))

describe('Migración 10', () => {
  test('se aplica sobre la fase 3 y 11_verificacion_fase4.sql da todo OK', async () => {
    const r = await filas<{ comprobacion: string; obtenido: string; esperado: string; estado: string }>(db, leerSql('11_verificacion_fase4.sql'))
    expect(r.filter((x) => x.estado !== 'OK')).toEqual([])
    expect(r).toHaveLength(18)
  })
  test('las funciones nuevas para la aplicación y para el servidor tienen permisos separados', async () => {
    const permiso = (f: string, rol: string) => valor<boolean>(db, `select bool_or(has_function_privilege($2, oid, 'execute')) from pg_proc where proname = $1`, [f, rol])
    for (const f of ['acceso_preparar_invitacion', 'acceso_anular_invitacion', 'acceso_cambiar', 'acceso_estado_auth']) {
      expect(await permiso(f, 'authenticated')).toBe(false)
      expect(await permiso(f, 'anon')).toBe(false)
      expect(await permiso(f, 'service_role')).toBe(true)
    }
    for (const f of ['mi_cuenta', 'estado_accesos', 'crear_empleado']) {
      expect(await permiso(f, 'authenticated')).toBe(true)
      expect(await permiso(f, 'anon')).toBe(false)
    }
  })
})

describe('mi_cuenta: el rol sale de la base, no del navegador', () => {
  test('cada cuenta de prueba obtiene su ficha y su rol', async () => {
    const esperado = { luis: 'trabajador', jose: 'supervisor', valeria: 'admin', martin: 'admin' } as const
    for (const [k, rol] of Object.entries(esperado)) {
      await transaccion(db, async () => {
        await identidad(db, k as keyof typeof CUENTAS)
        const r = (await filas<{ estado: string; rol: string; correo: string }>(db, 'select * from public.mi_cuenta()'))[0]
        expect(r).toMatchObject({ estado: 'activa', rol, correo: CUENTAS[k as keyof typeof CUENTAS] })
      })
    }
  })
  test('sin ficha, ficha inactiva o acceso desactivado: solo el estado, ningún dato', async () => {
    await transaccion(db, async () => {
      await db.query(`insert into auth.users (email, email_confirmed_at) values ('desconocida@portal360.example', now()), ('sofia.herrera@portal360.example', now())`)
      // Sofía está inactiva: se vincula a mano para comprobar qué ve una cuenta vinculada a una ficha inactiva.
      await db.query(`update public.empleados set auth_user_id = (select id from auth.users where email = 'sofia.herrera@portal360.example') where id = $1`, [E.sofia])
      for (const [correo, estado] of [['desconocida@portal360.example', 'sin_ficha'], ['sofia.herrera@portal360.example', 'inactiva']]) {
        await identidad(db, { correo })
        const r = (await filas<Record<string, unknown>>(db, 'select * from public.mi_cuenta()'))[0]
        expect(r.estado).toBe(estado)
        expect(r.nombre ?? r.rol ?? r.correo ?? r.empleado_id).toBeNull()
        expect(await valor(db, 'select count(*)::int from public.empleados')).toBe(0)
        await dueno()
      }
    })
  })
  test('sin sesión no se llama', async () => {
    await transaccion(db, async () => {
      await identidad(db, 'anon')
      await rechaza(db, 'select * from public.mi_cuenta()', [], DENEGADO)
    })
  })
})

describe('Desactivar y reactivar el acceso (solo el servidor, con RR. HH. verificada)', () => {
  test('la aplicación no puede llamar a las funciones de acceso ni cambiar la columna', async () => {
    await transaccion(db, async () => {
      await identidad(db, 'valeria')
      await rechaza(db, `select public.acceso_cambiar($1, $2, false, 'Intento desde el navegador')`, [await authId(CUENTAS.valeria), E.luis], DENEGADO)
      await rechaza(db, `update public.empleados set acceso_activo = false where id = $1`, [E.luis], DENEGADO)
      await rechaza(db, `insert into public.cambios_acceso (empleado_id, accion, actor_id, motivo) values ($1, 'Desactivado', $2, 'Intento directo')`, [E.luis, E.valeria], DENEGADO)
    })
  })
  test('el trigger bloquea cambios de acceso hechos con una sesión, aunque lleguen por otra vía', async () => {
    await transaccion(db, async () => {
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: await authId(CUENTAS.valeria), role: 'authenticated' })])
      await rechaza(db, 'update public.empleados set acceso_activo = false where id = $1', [E.luis], /gestión de accesos/)
    })
  })
  test('desactivar corta el acceso de inmediato y reactivar lo devuelve; todo queda registrado', async () => {
    await transaccion(db, async () => {
      const valeria = await authId(CUENTAS.valeria)
      const luisAuth = await servidor(`select public.acceso_cambiar($1, $2, false, 'Fin del período de prueba ficticio')`, [valeria, E.luis])
      expect(Object.values(luisAuth.rows[0] as object)[0]).toBe(await authId(CUENTAS.luis))
      // Luis conserva su token, pero la base ya no le muestra ni le deja hacer nada.
      await identidad(db, 'luis')
      expect((await filas<{ estado: string }>(db, 'select estado from public.mi_cuenta()'))[0].estado).toBe('desactivada')
      for (const t of ['empleados', 'solicitudes', 'salarios_mensuales', 'soportes', 'bonos']) expect(await valor(db, `select count(*)::int from public.${t}`)).toBe(0)
      await rechaza(db, `select public.crear_solicitud('Vacaciones', current_date + 60, current_date + 60, 'Intento con acceso desactivado')`, [], /Sesión no válida/)
      await rechaza(db, 'select * from public.directorio()', [], /Sesión no válida/)
      expect(await valor(db, `select count(*)::int from storage.objects`)).toBe(0)
      // RR. HH. ve el estado y el registro; Luis no.
      await identidad(db, 'valeria')
      const estado = (await filas<{ estado: string }>(db, 'select estado from public.estado_accesos() where empleado_id = $1', [E.luis]))[0]
      expect(estado.estado).toBe('Acceso desactivado')
      expect(await valor(db, 'select count(*)::int from public.cambios_acceso')).toBe(1)
      await servidor(`select public.acceso_cambiar($1, $2, true, 'Reincorporación ficticia confirmada')`, [valeria, E.luis])
      await identidad(db, 'luis')
      expect((await filas<{ estado: string }>(db, 'select estado from public.mi_cuenta()'))[0].estado).toBe('activa')
      expect(await valor(db, 'select count(*)::int from public.empleados')).toBe(1)
      expect(await valor(db, 'select count(*)::int from public.cambios_acceso')).toBe(0)
      await dueno()
      expect(await filas(db, 'select accion::text from public.cambios_acceso order by fecha, accion')).toEqual([{ accion: 'Desactivado' }, { accion: 'Reactivado' }])
      await rechaza(db, `update public.cambios_acceso set motivo = 'Motivo reescrito después'`, [], /no admite cambios/)
    })
  })
  test('nadie gestiona su propio acceso ni actúa sin ser RR. HH. activa', async () => {
    await transaccion(db, async () => {
      const valeria = await authId(CUENTAS.valeria)
      const luis = await authId(CUENTAS.luis)
      await identidad(db, 'servidor')
      await rechaza(db, `select public.acceso_cambiar($1, $2, false, 'Me desactivo a mí misma')`, [valeria, E.valeria], /tu propia cuenta/)
      await rechaza(db, `select public.acceso_cambiar($1, $2, false, 'Un trabajador intenta desactivar')`, [luis, E.andres], /exclusiva de Recursos Humanos/)
      await rechaza(db, `select public.acceso_cambiar($1, $2, false, 'corto')`, [valeria, E.luis], /al menos 10/)
      await rechaza(db, `select public.acceso_cambiar($1, $2, true, 'Ya estaba activo de antes')`, [valeria, E.luis], /ya está activo/)
      await rechaza(db, `select public.acceso_cambiar(gen_random_uuid(), $1, false, 'Actor inventado por el cliente')`, [E.luis], /exclusiva de Recursos Humanos/)
      // Una persona de RR. HH. desactivada deja de poder actuar, también por el servidor.
      await db.query(`select public.acceso_cambiar($1, $2, false, 'Suspensión ficticia de la segunda cuenta')`, [valeria, E.martin])
      await rechaza(db, `select public.acceso_cambiar($1, $2, false, 'Intento con acceso desactivado')`, [await authId(CUENTAS.martin), E.luis], /exclusiva de Recursos Humanos/)
      await identidad(db, 'martin')
      await rechaza(db, `select public.resolver_solicitud(gen_random_uuid(), true, '')`, [], /Sesión no válida|exclusiva/)
    })
  })
})

describe('Fichas e invitaciones', () => {
  test('RR. HH. crea la ficha; nadie más puede, y el correo no se repite', async () => {
    await transaccion(db, async () => {
      await identidad(db, 'luis')
      await rechaza(db, `select public.crear_empleado('Ana Prueba', 'ana.prueba@portal360.example', 1, 1::smallint, 'admin', null, current_date, 0)`, [], /exclusiva de Recursos Humanos/)
      await identidad(db, 'valeria')
      await rechaza(db, `select public.crear_empleado('Ana Prueba', 'no-es-correo', 1, 1::smallint, 'trabajador', null, current_date, 0)`, [], /correo válido/)
      await rechaza(db, `select public.crear_empleado('Ana Prueba', $1, 1, 1::smallint, 'trabajador', null, current_date, 0)`, [CUENTAS.luis], /Ya existe una ficha/)
      await rechaza(db, `select public.crear_empleado('Ana Prueba', 'ana.prueba@portal360.example', 1, 1::smallint, 'trabajador', $1, current_date, 0)`, [E.andres], /supervisor activo/)
      const id = await valor<string>(db, `select public.crear_empleado('Ana Prueba', ' Ana.Prueba@Portal360.example ', 1, 1::smallint, 'trabajador', $1, current_date, 0)`, [E.valeria])
      const ficha = (await filas<{ correo: string; acceso_activo: boolean; auth_user_id: string | null }>(db, 'select correo, acceso_activo, auth_user_id from public.empleados where id = $1', [id]))[0]
      expect(ficha).toEqual({ correo: 'ana.prueba@portal360.example', acceso_activo: true, auth_user_id: null })
      expect((await filas<{ estado: string }>(db, 'select estado from public.estado_accesos() where empleado_id = $1', [id]))[0].estado).toBe('Sin cuenta')
    })
  })
  test('invitar, reenviar, aceptar: cada paso cambia el estado y no se repiten invitaciones', async () => {
    await transaccion(db, async () => {
      await identidad(db, 'valeria')
      const ana = await valor<string>(db, `select public.crear_empleado('Ana Prueba', 'ana.prueba@portal360.example', 1, 1::smallint, 'trabajador', null, current_date, 0)`)
      const valeria = await authId(CUENTAS.valeria)
      const prep = await servidor('select correo, nombre from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, ana])
      expect(prep.rows[0]).toEqual({ correo: 'ana.prueba@portal360.example', nombre: 'Ana Prueba' })
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, ana], /invitación vigente/)
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, true, 24)', [valeria, ana], /Espera unos minutos/)
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, E.valeria], /tu propia cuenta/)
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, E.luis], /ya tiene una cuenta/)
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, E.sofia], /inactiva/)
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, true, 999)', [valeria, ana], /Vigencia/)
      await identidad(db, 'valeria')
      const fila = async () => (await filas<{ estado: string; invitacion_vencida: boolean }>(db, 'select estado, invitacion_vencida from public.estado_accesos() where empleado_id = $1', [ana]))[0]
      expect(await fila()).toEqual({ estado: 'Invitación pendiente', invitacion_vencida: false })
      expect(await valor(db, 'select count(*)::int from public.invitaciones')).toBe(1)
      await identidad(db, 'luis')
      expect(await valor(db, 'select count(*)::int from public.invitaciones')).toBe(0)
      await rechaza(db, 'select * from public.estado_accesos()', [], /exclusiva de Recursos Humanos/)
      // Una cuenta creada por la invitación sin confirmar no se vincula; al confirmar, sí.
      await dueno()
      await db.query(`insert into auth.users (email) values ('ana.prueba@portal360.example')`)
      await identidad(db, 'valeria')
      expect((await fila()).estado).toBe('Invitación pendiente')
      await dueno()
      await db.query(`update auth.users set email_confirmed_at = now() where email = 'ana.prueba@portal360.example'`)
      await identidad(db, 'valeria')
      expect((await fila()).estado).toBe('Cuenta activa')
      await dueno()
      expect(await valor(db, `select estado::text from public.invitaciones where empleado_id = $1`, [ana])).toBe('Aceptada')
      await rechaza(db, `update public.invitaciones set correo = 'otro@portal360.example'`, [], /conservan el historial/)
      await rechaza(db, `delete from public.invitaciones`, [], /conservan el historial/)
    })
  })
  test('una invitación vencida vuelve a «Sin cuenta» y se puede reenviar', async () => {
    await transaccion(db, async () => {
      await identidad(db, 'valeria')
      const ana = await valor<string>(db, `select public.crear_empleado('Ana Prueba', 'ana.prueba@portal360.example', 1, 1::smallint, 'trabajador', null, current_date, 0)`)
      await dueno()
      await db.query(`insert into public.invitaciones (empleado_id, correo, enviada_por, enviada_en, vence_en) values ($1, 'ana.prueba@portal360.example', $2, now() - interval '3 days', now() - interval '2 days')`, [ana, E.valeria])
      await identidad(db, 'valeria')
      expect((await filas(db, 'select estado, invitacion_vencida from public.estado_accesos() where empleado_id = $1', [ana]))[0]).toEqual({ estado: 'Sin cuenta', invitacion_vencida: true })
      const valeria = await authId(CUENTAS.valeria)
      await servidor('select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, ana])
      await dueno()
      expect(await filas(db, `select estado::text from public.invitaciones where empleado_id = $1 order by enviada_en`, [ana])).toEqual([{ estado: 'Revocada' }, { estado: 'Enviada' }])
    })
  })
  test('desactivar revoca la invitación abierta', async () => {
    await transaccion(db, async () => {
      await identidad(db, 'valeria')
      const ana = await valor<string>(db, `select public.crear_empleado('Ana Prueba', 'ana.prueba@portal360.example', 1, 1::smallint, 'trabajador', null, current_date, 0)`)
      const valeria = await authId(CUENTAS.valeria)
      await servidor('select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, ana])
      const r = await db.query(`select public.acceso_cambiar($1, $2, false, 'Invitación enviada por error')`, [valeria, ana])
      expect(Object.values(r.rows[0] as object)[0]).toBeNull()
      await dueno()
      expect(await valor(db, `select estado::text from public.invitaciones where empleado_id = $1`, [ana])).toBe('Revocada')
      await identidad(db, 'servidor')
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [valeria, ana], /reactívalo/)
    })
  })
})

describe('Separación estricta de funciones', () => {
  test('quien calculó y revisó no aprueba aunque sea la única persona activa de RR. HH.', async () => {
    await transaccion(db, async () => {
      await servidor(`select public.acceso_cambiar($1, $2, false, 'Martín queda fuera para la prueba')`, [await authId(CUENTAS.valeria), E.martin])
      await identidad(db, 'valeria')
      expect(await valor(db, `select count(*)::int from public.empleados where activo and acceso_activo and rol = 'admin'`)).toBe(1)
      const bono = await valor<string>(db, `select id from public.bonos where estado = 'En revisión' and calculado_por = $1 limit 1`, [E.valeria])
      await rechaza(db, `select public.avanzar_bono($1, 'aprobar')`, [bono], /distinta de quien calculó y revisó/)
    })
  })
  test('la opción ya no se puede desactivar', async () => {
    await transaccion(db, async () => {
      await identidad(db, 'valeria')
      await rechaza(db, 'update public.configuracion set separacion_estricta = false where id = 1', [], /configuracion_separacion_estricta/)
    })
  })
})
