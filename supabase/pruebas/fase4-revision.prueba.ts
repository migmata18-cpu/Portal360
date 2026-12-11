// Revisión de seguridad de la fase 4 (antes de instalarla en Supabase). Datos ficticios, solo en local.
//   1. Nunca se queda Portal360 sin una persona de RR. HH. que pueda entrar.
//   2. Las invitaciones vencidas, revocadas, reemplazadas o fallidas no vinculan cuentas.
//   3. Las invitaciones se reservan de una en una (la concurrencia real está en concurrencia.mjs).
//   4. Recuperación si Supabase Auth falla: la base indica qué bloqueo aplicar.
//   5. Las políticas y funciones de la fase 3 respetan la desactivación del acceso.
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { CUENTAS, crearBase, filas, identidad, leerSql, rechaza, transaccion, uuid, valor } from './base'

let db: PGlite
const E = { valeria: uuid('e1'), luis: uuid('e2'), jose: uuid('e6'), martin: uuid('e12') }
const AUTH: Record<string, string> = {}
const RRHH_MINIMO = /al menos una persona de RR\. HH\./

beforeAll(async () => {
  db = await crearBase()
  await db.exec(leerSql('10_fase4_acceso.sql'))
  for (const r of await filas<{ email: string; id: string }>(db, 'select email, id::text from auth.users')) AUTH[r.email] = r.id
})

const dueno = async () => {
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims', '', true)`)
}
const servidor = async (sql: string, params: unknown[] = []) => { await identidad(db, 'servidor'); return db.query(sql, params) }
const adminsQuePuedenEntrar = () => valor<number>(db, `select count(*)::int from public.empleados where rol = 'admin' and activo and acceso_activo and auth_user_id is not null`)
const crearFicha = async (correo: string) => {
  await identidad(db, 'valeria')
  return valor<string>(db, `select public.crear_empleado('Persona Ficticia', $1, 1, 1::smallint, 'trabajador', null, current_date, 0)`, [correo])
}
const invitar = async (empleado: string, reenvio = false) =>
  (await servidor('select invitacion_id::text as id from public.acceso_preparar_invitacion($1, $2, $3, 24)', [AUTH[CUENTAS.valeria], empleado, reenvio])).rows[0] as { id: string }
/** Simula que la persona abre el enlace de Auth: se crea la cuenta y luego se confirma el correo. */
const abrirEnlace = async (correo: string) => {
  await dueno()
  await db.query('insert into auth.users (email) values ($1) on conflict (email) do nothing', [correo])
  await db.query('update auth.users set email_confirmed_at = now() where email = $1', [correo])
}
const vinculada = (empleado: string) => valor<boolean>(db, 'select auth_user_id is not null from public.empleados where id = $1', [empleado])

describe('1. Siempre queda al menos una persona de RR. HH. con acceso', () => {
  test('con dos administradores, cada uno puede quitarle el acceso al otro, pero no al último', async () => {
    await transaccion(db, async () => {
      expect(await adminsQuePuedenEntrar()).toBe(2)
      await servidor(`select public.acceso_cambiar($1, $2, false, 'Suspensión ficticia de Martín')`, [AUTH[CUENTAS.valeria], E.martin])
      // Martín ya no puede actuar; Valeria no puede actuar sobre sí misma: queda ella sola.
      await rechaza(db, `select public.acceso_cambiar($1, $2, false, 'Martín intenta quitar a Valeria')`, [AUTH[CUENTAS.martin], E.valeria], /exclusiva de Recursos Humanos/)
      await dueno()
      expect(await adminsQuePuedenEntrar()).toBe(1)
    })
  })
  test('ninguna vía deja la base sin RR. HH.: ni el SQL Editor, ni la aplicación, ni borrar la cuenta de Auth', async () => {
    await transaccion(db, async () => {
      await servidor(`select public.acceso_cambiar($1, $2, false, 'Suspensión ficticia de Martín')`, [AUTH[CUENTAS.valeria], E.martin])
      await dueno()
      // Propietario (SQL Editor o service_role): el trigger protege igual.
      await rechaza(db, `update public.empleados set acceso_activo = false where id = $1`, [E.valeria], RRHH_MINIMO)
      await rechaza(db, `update public.empleados set activo = false where id = $1`, [E.valeria], RRHH_MINIMO)
      await rechaza(db, `update public.empleados set rol = 'trabajador' where id = $1`, [E.valeria], RRHH_MINIMO)
      await rechaza(db, `delete from public.empleados where id = $1`, [E.valeria], RRHH_MINIMO)
      // Borrar su cuenta en Authentication dejaría la ficha sin vínculo: también se impide.
      await rechaza(db, `delete from auth.users where id = $1`, [AUTH[CUENTAS.valeria]], RRHH_MINIMO)
      // Los cambios que no le quitan el acceso siguen permitidos.
      await db.query(`update public.empleados set avatar_color = 2 where id = $1`, [E.valeria])
      expect(await adminsQuePuedenEntrar()).toBe(1)
    })
  })
  test('el trigger también cubre al nuevo administrador: si hay otro, sí se puede retirar', async () => {
    await transaccion(db, async () => {
      // José pasa a RR. HH.; ahora hay 3 y Valeria puede quitarle el rol a Martín.
      await identidad(db, 'valeria')
      await db.query(`select public.cambiar_rol($1, 'admin')`, [E.jose])
      await db.query(`select public.cambiar_rol($1, 'supervisor')`, [E.martin])
      await dueno()
      expect(await adminsQuePuedenEntrar()).toBe(2)
    })
  })
  test('las funciones que cambian acceso o rol toman el mismo candado antes de comprobar quién actúa', async () => {
    for (const f of ['acceso_cambiar', 'acceso_preparar_invitacion', 'acceso_anular_invitacion', 'cambiar_rol', 'actualizar_empleado']) {
      const def = await valor<string>(db, `select pg_get_functiondef(oid) from pg_proc where proname = $1`, [f])
      const candado = def.indexOf('privado.bloquear_accesos()')
      const actor = def.search(/privado\.exigir_rrhh(_por_auth)?\(/)
      expect(candado, f).toBeGreaterThan(0)
      expect(candado, `${f}: el candado va antes de la comprobación del actor`).toBeLessThan(actor)
    }
  })
})

describe('2. Solo una invitación vigente vincula una cuenta', () => {
  test('vigente: vincula y queda «Aceptada»', async () => {
    await transaccion(db, async () => {
      const ana = await crearFicha('ana.ficticia@portal360.example')
      await invitar(ana)
      await abrirEnlace('ana.ficticia@portal360.example')
      expect(await vinculada(ana)).toBe(true)
      expect(await valor(db, `select estado::text from public.invitaciones where empleado_id = $1`, [ana])).toBe('Aceptada')
    })
  })
  test('sin invitación, vencida, revocada al desactivar o fallida: no vincula', async () => {
    await transaccion(db, async () => {
      const sin = await crearFicha('sin.invitacion@portal360.example')
      const vencida = await crearFicha('vencida@portal360.example')
      const revocada = await crearFicha('revocada@portal360.example')
      const fallida = await crearFicha('fallida@portal360.example')
      await invitar(vencida)
      await invitar(revocada)
      const f = await invitar(fallida)
      await servidor('select public.acceso_anular_invitacion($1, $2)', [AUTH[CUENTAS.valeria], f.id])
      await servidor(`select public.acceso_cambiar($1, $2, false, 'Invitación enviada por error')`, [AUTH[CUENTAS.valeria], revocada])
      await dueno()
      // La vencida: se adelanta el reloj (el historial no se puede editar desde la aplicación).
      await db.exec('alter table public.invitaciones disable trigger invitaciones_protegidas')
      await db.query(`update public.invitaciones set enviada_en = now() - interval '2 days', vence_en = now() - interval '1 day' where empleado_id = $1`, [vencida])
      await db.exec('alter table public.invitaciones enable trigger invitaciones_protegidas')
      for (const [ficha, correo] of [[sin, 'sin.invitacion'], [vencida, 'vencida'], [revocada, 'revocada'], [fallida, 'fallida']]) {
        await abrirEnlace(`${correo}@portal360.example`)
        expect(await vinculada(ficha), correo).toBe(false)
      }
      expect(await filas(db, `select i.estado::text from public.invitaciones i join public.empleados e on e.id = i.empleado_id where e.correo like any (array['vencida%', 'revocada%', 'fallida%']) order by e.correo`))
        .toEqual([{ estado: 'Fallida' }, { estado: 'Revocada' }, { estado: 'Enviada' }])
      // Sin vínculo, la cuenta no ve nada ni obtiene un rol.
      await identidad(db, { correo: 'revocada@portal360.example' })
      expect((await filas<{ estado: string }>(db, 'select estado from public.mi_cuenta()'))[0].estado).toBe('sin_ficha')
      expect(await valor(db, 'select count(*)::int from public.empleados')).toBe(0)
    })
  })
  test('reactivar no revive la invitación revocada: hace falta una nueva', async () => {
    await transaccion(db, async () => {
      const ana = await crearFicha('ana.ficticia@portal360.example')
      await invitar(ana)
      await servidor(`select public.acceso_cambiar($1, $2, false, 'Pausa ficticia del ingreso')`, [AUTH[CUENTAS.valeria], ana])
      await servidor(`select public.acceso_cambiar($1, $2, true, 'Se confirma el ingreso ficticio')`, [AUTH[CUENTAS.valeria], ana])
      await abrirEnlace('ana.ficticia@portal360.example')
      expect(await vinculada(ana)).toBe(false)
    })
  })
  test('reemplazada: al reenviar, la anterior queda «Revocada» y solo existe una abierta', async () => {
    await transaccion(db, async () => {
      const ana = await crearFicha('ana.ficticia@portal360.example')
      await invitar(ana)
      await dueno()
      await db.exec('alter table public.invitaciones disable trigger invitaciones_protegidas')
      await db.query(`update public.invitaciones set enviada_en = now() - interval '10 minutes' where empleado_id = $1`, [ana])
      await db.exec('alter table public.invitaciones enable trigger invitaciones_protegidas')
      const nueva = await invitar(ana, true)
      await dueno()
      expect(await filas(db, `select estado::text, id::text = $2 as nueva from public.invitaciones where empleado_id = $1 order by enviada_en`, [ana, nueva.id]))
        .toEqual([{ estado: 'Revocada', nueva: false }, { estado: 'Enviada', nueva: true }])
      // El enlace válido de Auth es siempre el del último envío; la base acepta solo la invitación abierta.
      await abrirEnlace('ana.ficticia@portal360.example')
      expect(await filas(db, `select estado::text from public.invitaciones where empleado_id = $1 order by enviada_en`, [ana])).toEqual([{ estado: 'Revocada' }, { estado: 'Aceptada' }])
    })
  })
  test('quien ya tenía cuenta en Auth sin vincular queda vinculado al iniciar sesión, solo con una invitación vigente', async () => {
    await transaccion(db, async () => {
      const ana = await crearFicha('ana.ficticia@portal360.example')
      await abrirEnlace('ana.ficticia@portal360.example') // cuenta confirmada en Auth, sin invitación: no vincula
      await db.query(`update auth.users set last_sign_in_at = now() where email = 'ana.ficticia@portal360.example'`)
      expect(await vinculada(ana)).toBe(false)
      await invitar(ana) // la Edge Function le envía un enlace de recuperación; al entrar se actualiza last_sign_in_at
      await dueno()
      await db.query(`update auth.users set last_sign_in_at = now() where email = 'ana.ficticia@portal360.example'`)
      expect(await vinculada(ana)).toBe(true)
    })
  })
  test('el vínculo exige el mismo correo de la ficha y nunca reemplaza un vínculo existente', async () => {
    await transaccion(db, async () => {
      const ana = await crearFicha('ana.ficticia@portal360.example')
      await invitar(ana)
      await abrirEnlace('otra.persona@portal360.example')
      expect(await vinculada(ana)).toBe(false)
      // Una cuenta ya vinculada (Luis) que inicia sesión no cambia nada.
      await db.query(`update auth.users set last_sign_in_at = now() where email = $1`, [CUENTAS.luis])
      expect(await valor(db, 'select auth_user_id::text from public.empleados where id = $1', [E.luis])).toBe(AUTH[CUENTAS.luis])
    })
  })
})

describe('3. Invitaciones simultáneas (secuencia; la prueba con dos conexiones reales está en concurrencia.mjs)', () => {
  test('la invitación se reserva antes de enviar: un segundo envío ve la reserva y se rechaza', async () => {
    await transaccion(db, async () => {
      const ana = await crearFicha('ana.ficticia@portal360.example')
      await invitar(ana)
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, false, 24)', [AUTH[CUENTAS.martin], ana], /invitación vigente/)
      await rechaza(db, 'select * from public.acceso_preparar_invitacion($1, $2, true, 24)', [AUTH[CUENTAS.martin], ana], /Espera unos minutos/)
      await dueno()
      expect(await valor(db, `select count(*)::int from public.invitaciones where empleado_id = $1 and estado = 'Enviada'`, [ana])).toBe(1)
    })
  })
  test('anular solo cierra una reserva abierta y lo puede hacer únicamente RR. HH.', async () => {
    await transaccion(db, async () => {
      const ana = await crearFicha('ana.ficticia@portal360.example')
      const r = await invitar(ana)
      await rechaza(db, 'select public.acceso_anular_invitacion($1, $2)', [AUTH[CUENTAS.luis], r.id], /exclusiva de Recursos Humanos/)
      await db.query('select public.acceso_anular_invitacion($1, $2)', [AUTH[CUENTAS.valeria], r.id])
      await db.query('select public.acceso_anular_invitacion($1, $2)', [AUTH[CUENTAS.valeria], r.id]) // repetir no cambia nada
      await identidad(db, 'valeria')
      expect((await filas(db, 'select estado from public.estado_accesos() where empleado_id = $1', [ana]))[0]).toEqual({ estado: 'Sin cuenta' })
      await invitar(ana) // tras un fallo se puede volver a invitar de inmediato
    })
  })
})

describe('4. Si Supabase Auth falla, la base indica qué aplicar (acción «sincronizar»)', () => {
  test('acceso_estado_auth refleja la base y solo lo usa el servidor con RR. HH. activa', async () => {
    await transaccion(db, async () => {
      const estado = async () => (await servidor('select auth_user_id::text, bloquear from public.acceso_estado_auth($1, $2)', [AUTH[CUENTAS.valeria], E.luis])).rows[0]
      expect(await estado()).toEqual({ auth_user_id: AUTH[CUENTAS.luis], bloquear: false })
      await db.query(`select public.acceso_cambiar($1, $2, false, 'Prueba de recuperación ficticia')`, [AUTH[CUENTAS.valeria], E.luis])
      expect(await estado()).toEqual({ auth_user_id: AUTH[CUENTAS.luis], bloquear: true })
      await rechaza(db, 'select * from public.acceso_estado_auth($1, $2)', [AUTH[CUENTAS.luis], E.jose], /exclusiva de Recursos Humanos/)
      await rechaza(db, 'select * from public.acceso_estado_auth($1, $2)', [AUTH[CUENTAS.valeria], E.valeria], /propia cuenta/)
      await identidad(db, 'valeria')
      await rechaza(db, 'select * from public.acceso_estado_auth($1, $2)', [AUTH[CUENTAS.valeria], E.luis], /permission denied/)
    })
  })
  test('mientras Auth no se sincroniza, la cuenta desactivada sigue sin ver ni hacer nada, y la verificación lo detecta', async () => {
    await transaccion(db, async () => {
      await servidor(`select public.acceso_cambiar($1, $2, false, 'Auth no respondió en esta prueba')`, [AUTH[CUENTAS.valeria], E.luis])
      await dueno()
      const fila18 = async () => (await filas<{ orden: number; obtenido: string }>(db, leerSql('11_verificacion_fase4.sql'))).find((x) => x.orden === 18)?.obtenido
      expect(await fila18()).toBe('1') // desactivada en la base, sin bloquear en Auth
      await identidad(db, 'luis')
      expect(await valor(db, 'select count(*)::int from public.solicitudes')).toBe(0)
      await dueno()
      await db.query(`update auth.users set banned_until = now() + interval '100 years' where id = $1`, [AUTH[CUENTAS.luis]]) // lo que hace «sincronizar»
      expect(await fila18()).toBe('0')
    })
  })
})

describe('5. La fase 3 respeta la desactivación del acceso', () => {
  test('ninguna política ni función consulta la sesión sin pasar por las ayudas que exigen acceso activo', async () => {
    const politicas = await filas<{ tabla: string; nombre: string }>(db, `
      select tablename as tabla, policyname as nombre from pg_policies
      where schemaname in ('public', 'storage') and (coalesce(qual, '') || coalesce(with_check, '')) ~ 'auth\\.(uid|jwt|role)\\(\\)'`)
    expect(politicas).toEqual([])
    // Funciones que leen auth.uid(): las ayudas de identidad (que exigen acceso_activo) y las que solo registran o bloquean.
    const permitidas = ['yo', 'es_rrhh', 'es_supervisor_de', 'mi_cuenta', 'proteger_empleado', 'auditar', 'carga_administrativa']
    const usan = await filas<{ f: string }>(db, `select p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and p.prosrc ~ 'auth\\.uid\\(\\)' order by 1`)
    expect(usan.map((x) => x.f).filter((f) => !permitidas.includes(f))).toEqual([])
    for (const f of ['yo', 'es_rrhh', 'es_supervisor_de']) {
      expect(await valor<string>(db, `select prosrc from pg_proc where proname = $1 and pronamespace = 'privado'::regnamespace`, [f]), f).toMatch(/acceso_activo/)
    }
  })
  test('trabajador, supervisor y RR. HH. desactivados: 0 filas en todas las tablas y en Storage', async () => {
    await transaccion(db, async () => {
      for (const id of [E.luis, E.jose, E.martin]) {
        await servidor(`select public.acceso_cambiar($1, $2, false, 'Revisión de seguridad ficticia')`, [AUTH[CUENTAS.valeria], id])
        await dueno()
        // Un archivo propio en cada bucket, para comprobar que tampoco lo ve.
        for (const b of ['soportes-permisos', 'evidencias-induccion', 'evidencias-desempeno', 'documentos-reconocimientos'])
          await db.query(`insert into storage.objects (bucket_id, name) values ($1, $2 || '/revision.pdf') on conflict do nothing`, [b, id])
      }
      const tablas = (await filas<{ t: string }>(db, `select tablename as t from pg_tables where schemaname = 'public' order by 1`)).map((x) => x.t)
      expect(tablas.length).toBe(54)
      for (const quien of ['luis', 'jose', 'martin'] as const) {
        await identidad(db, quien)
        const conFilas: string[] = []
        for (const t of tablas) {
          await db.exec('savepoint t')
          try {
            if ((await valor<number>(db, `select count(*)::int from public.${t}`)) > 0) conFilas.push(t)
          } catch { /* sin permiso de lectura: tampoco ve nada */ }
          await db.exec('rollback to savepoint t')
        }
        expect(conFilas, quien).toEqual([])
        expect(await valor(db, 'select count(*)::int from storage.objects'), quien).toBe(0)
        await rechaza(db, `insert into storage.objects (bucket_id, name) values ('soportes-permisos', $1 || '/otro.pdf')`, [quien === 'luis' ? E.luis : quien === 'jose' ? E.jose : E.martin], /row-level security|permission denied/)
      }
    })
  })
  test('ninguna función de la aplicación hace algo para una cuenta desactivada (salvo mi_cuenta, que solo dice el estado)', async () => {
    await transaccion(db, async () => {
      await servidor(`select public.acceso_cambiar($1, $2, false, 'Revisión de seguridad ficticia')`, [AUTH[CUENTAS.valeria], E.martin])
      await dueno()
      const funciones = await filas<{ f: string; n: number }>(db, `select p.proname as f, p.pronargs::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') and p.prokind = 'f' and p.proname <> 'mi_cuenta' order by 1`)
      expect(funciones.length).toBeGreaterThan(30)
      await identidad(db, 'martin') // era RR. HH.: el caso con más permisos
      const sinRechazo: string[] = []
      // Argumentos nulos, salvo donde la función valida la forma antes (y luego delega en otra que exige sesión).
      const argumentos: Record<string, string> = { planificar_vacaciones: `array[current_date + 60], array[current_date + 60], 'Revisión de seguridad'` }
      for (const { f, n } of funciones) {
        await db.exec('savepoint f')
        try {
          const r = await db.query(`select * from public.${f}(${argumentos[f] ?? Array.from({ length: n }, () => 'null').join(', ')})`)
          // Las de consulta pueden responder, pero sin ningún dato.
          if (r.rows.some((x) => Object.values(x as object).some((v) => v !== null && v !== 0 && v !== false && !(Array.isArray(v) && v.length === 0)))) sinRechazo.push(f)
        } catch (e) {
          if (!/Sesión no válida|exclusiva|permission denied|cuenta inactiva/i.test((e as Error).message)) sinRechazo.push(`${f}: ${(e as Error).message}`)
        }
        await db.exec('rollback to savepoint f')
      }
      expect(sinRechazo).toEqual([])
    })
  })
})
