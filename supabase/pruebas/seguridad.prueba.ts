// Pruebas de seguridad y de reglas transaccionales de la base de datos de Portal360.
// Cada escenario actúa con la identidad indicada (como lo haría Supabase con el JWT) y se revierte al terminar.
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { como, crearBase, crearBaseVacia, filas, leerSql, identidad, rechaza, transaccion, uuid, valor } from './base'
import type { Quien } from './base'

let db: PGlite
beforeAll(async () => { db = await crearBase() })

const E = { valeria: uuid('e1'), luis: uuid('e2'), camila: uuid('e3'), andres: uuid('e4'), mariana: uuid('e5'), jose: uuid('e6'), elena: uuid('e11'), martin: uuid('e12') }
const tarea = (ruta: string, etapa: string, clave: string) => uuid(`${ruta}:${etapa}:${clave}`)
const n = (sql: string, params: unknown[] = []) => valor<number>(db, `select count(*)::int from (${sql}) x`, params)
async function como2(correo: string, pasos: () => Promise<void>) { await identidad(db, { correo } as Quien); await pasos() }
const DENEGADO = /permission denied|permiso denegado/i
const RLS = /row-level security|seguridad a nivel de fila/i

describe('Carga e invariantes generales', () => {
  test('crea 52 tablas, todas con RLS, y vincula las 4 cuentas de demostración', async () => {
    expect(await valor(db, `select count(*)::int from pg_tables where schemaname = 'public'`)).toBe(52)
    expect(await valor(db, `select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity`)).toBe(0)
    expect(await valor(db, 'select count(*)::int from public.empleados where auth_user_id is not null')).toBe(4)
    expect(await valor(db, 'select count(*)::int from public.empleados')).toBe(12)
    expect(await valor(db, 'select count(*)::int from public.tasas_bcv')).toBe(0)
  })

  test('las consultas de 09_verificacion.sql dan el resultado esperado', async () => {
    expect(await n(`select table_name from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'`)).toBe(0)
    expect(await n(`select p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`)).toBe(0)
    expect(await n(`select p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public', 'privado') and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)).toBe(0)
    expect(await n(`select 1 from pg_proc where proname in ('registrar_calculo_bono', 'registrar_estimacion_vacacional') and has_function_privilege('authenticated', oid, 'execute')`)).toBe(0)
    expect(await n(`select 1 from storage.buckets where not public and file_size_limit = 5242880`)).toBe(4)
  })
})

describe('Acceso anónimo', () => {
  test('sin sesión no se lee ninguna tabla', async () => {
    await como(db, 'anon', async () => {
      for (const t of ['empleados', 'solicitudes', 'salarios_mensuales', 'bonos', 'configuracion', 'feriados'])
        await rechaza(db, `select * from public.${t}`, [], DENEGADO)
    })
  })
  test('sin sesión no se ejecuta ninguna operación', async () => {
    await como(db, 'anon', async () => {
      await rechaza(db, `select public.directorio()`, [], DENEGADO)
      await rechaza(db, `select public.crear_solicitud('Vacaciones', current_date + 30, current_date + 31, 'Prueba sin sesión')`, [], DENEGADO)
      expect(await n('select * from storage.objects')).toBe(0)
    })
  })
  test('una cuenta sin ficha o inactiva no ve datos', async () => {
    await db.query(`insert into auth.users (email, email_confirmed_at) values ('desconocida@portal360.example', now()), ('sofia.herrera@portal360.example', now())`)
    for (const correo of ['desconocida@portal360.example', 'sofia.herrera@portal360.example']) {
      await como(db, { correo }, async () => {
        expect(await n('select * from public.solicitudes')).toBe(0)
        expect(await n('select * from public.feriados')).toBe(0)
        await rechaza(db, 'select * from public.directorio()', [], /Sesión no válida/)
        await rechaza(db, `select public.crear_solicitud('Vacaciones', current_date + 30, current_date + 31, 'Prueba de cuenta inactiva')`, [], /Sesión no válida/)
      })
    }
    // Sofía está inactiva: su cuenta no se vincula con la ficha y no ve nada.
    expect(await valor(db, `select auth_user_id from public.empleados where correo = 'sofia.herrera@portal360.example'`)).toBeNull()
    await como(db, { correo: 'sofia.herrera@portal360.example' }, async () => {
      expect(await n('select * from public.empleados')).toBe(0)
    })
  })
})

describe('Trabajador (Luis): solo sus datos y sin elevación de privilegios', () => {
  test('ve únicamente su ficha, sus solicitudes, sus salarios y sus bonos', async () => {
    await como(db, 'luis', async () => {
      expect(await valor(db, 'select count(*)::int from public.empleados')).toBe(1)
      expect(await n('select * from public.solicitudes where empleado_id <> $1', [E.luis])).toBe(0)
      expect(await n('select * from public.solicitudes')).toBeGreaterThan(0)
      expect(await n('select * from public.salarios_mensuales where empleado_id <> $1', [E.luis])).toBe(0)
      expect(await n('select * from public.compensacion_condiciones')).toBe(1)
      expect(await n('select * from public.bonos')).toBe(0)
      expect(await n('select * from public.auditoria')).toBe(0)
      expect(await n('select * from public.incidencias where empleado_id <> $1', [E.luis])).toBe(0)
      // El directorio muestra nombres, pero no correo, saldo ni rol.
      const dir = await filas(db, 'select * from public.directorio()')
      expect(dir).toHaveLength(11)
      expect(Object.keys(dir[0])).not.toContain('correo')
    })
  })
  test('no puede cambiar su rol, su saldo ni crear fichas', async () => {
    await como(db, 'luis', async () => {
      await rechaza(db, `update public.empleados set rol = 'admin' where id = $1`, [E.luis], DENEGADO)
      await rechaza(db, `update public.empleados set dias_vacaciones = 99 where id = $1`, [E.luis], DENEGADO)
      await rechaza(db, `select public.cambiar_rol($1, 'admin')`, [E.luis], /exclusiva de Recursos Humanos/)
      await rechaza(db, `select public.actualizar_empleado($1, 'Luis', 1, 1::smallint, null, 99, true)`, [E.luis], /exclusiva de Recursos Humanos/)
      await rechaza(db, `insert into public.empleados (nombre, correo, cargo_id, departamento_id, rol, ingreso) values ('Intruso Admin', 'x@portal360.example', 1, 1, 'admin', current_date)`, [], RLS)
      expect(await valor(db, `select privado.carga_administrativa()`)).toBe(false)
    })
    // Aunque alguien active la marca de carga, con sesión de usuario no se desactivan las protecciones.
    await transaccion(db, async () => {
    await db.query(`select set_config('request.jwt.claims', $1, true), set_config('portal360.cargando', 'si', true)`, [JSON.stringify({ sub: E.luis, role: 'authenticated' })])
    expect(await valor(db, 'select privado.carga_administrativa()')).toBe(false)
    })
  })
  test('la protección de la ficha propia actúa aunque la escritura llegue por otra vía', async () => {
    // Defensa en profundidad: aunque una función futura olvidara validar, el trigger impide la autoelevación.
    await transaccion(db, async () => {
      const uid = await valor<string>(db, 'select auth_user_id from public.empleados where id = $1', [E.luis])
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })])
      await rechaza(db, `update public.empleados set rol = 'admin' where id = $1`, [E.luis], /No puedes cambiar tu propio rol/)
      await rechaza(db, `update public.empleados set dias_vacaciones = 99 where id = $1`, [E.luis], /No puedes cambiar tu propio rol, estado, saldo/)
      await rechaza(db, `update public.empleados set auth_user_id = null where id = $1`, [E.jose], /solo se cambia desde la administración/)
    })
  })
  test('no escribe directamente en tablas ni registra cálculos', async () => {
    await como(db, 'luis', async () => {
      await rechaza(db, `insert into public.solicitudes (empleado_id, tipo, desde, hasta, motivo, estado) values ($1, 'Vacaciones', current_date + 40, current_date + 41, 'Directo a la tabla', 'Aprobada')`, [E.luis], DENEGADO)
      await rechaza(db, `update public.solicitudes set estado = 'Aprobada'`, [], DENEGADO)
      await rechaza(db, `select public.registrar_calculo_bono(null, null, null, null, '{}', 1, null, null, true, '{}')`, [], DENEGADO)
      await rechaza(db, `insert into public.feriados (fecha, nombre, origen) values (current_date + 3, 'Feriado inventado', 'Empresa')`, [], RLS)
      await rechaza(db, `select public.resolver_solicitud($1, true, '')`, [uuid('s1')], /exclusiva de Recursos Humanos/)
    })
  })
  test('no ve la evaluación hasta que RR. HH. la valida', async () => {
    await como(db, 'luis', async () => {
      expect(await n('select * from public.evaluaciones where empleado_id = $1', [E.luis])).toBe(1)
      expect(await n('select * from public.evaluacion_contenido')).toBe(0)
      expect(await n('select * from public.evaluacion_envios')).toBe(0)
    })
  })
  test('no ve propuestas de reconocimiento sobre sí mismo ni puede proponerse', async () => {
    await como(db, 'luis', async () => {
      expect(await n('select * from public.distinciones')).toBe(0) // dz1 sigue «Propuesto»
      await rechaza(db, `select public.proponer_reconocimiento($1, 'Calidad', 'Autopropuesta', 'Me lo merezco por mi trabajo.', current_date)`, [E.luis], /No puedes proponerte/)
      await rechaza(db, `select public.proponer_reconocimiento($1, 'Calidad', 'Para Camila', 'Excelente atención al cliente.', current_date)`, [E.camila], /reportes directos/)
    })
  })
})

describe('Solicitudes: saldo, solapes y aprobación única', () => {
  test('no se solicita más saldo del disponible ni fechas solapadas', async () => {
    await como(db, 'luis', async () => {
      await rechaza(db, `select public.crear_solicitud('Vacaciones', privado.hoy() + 40, privado.hoy() + 80, 'Vacaciones demasiado largas')`, [], /No hay saldo suficiente/)
      await db.query(`select public.crear_solicitud('Vacaciones', privado.hoy() + 40, privado.hoy() + 44, 'Descanso planificado con la familia')`)
      await rechaza(db, `select public.crear_solicitud('Permiso personal', privado.hoy() + 42, privado.hoy() + 42, 'Trámite en las mismas fechas')`, [], /Ya tienes una solicitud en esas fechas/)
      await rechaza(db, `select public.crear_solicitud('Vacaciones', privado.hoy() - 3, privado.hoy() - 1, 'Vacaciones en el pasado')`, [], /pasado/)
      // El saldo comprometido en solicitudes pendientes cuenta: no se puede pedir dos veces el mismo saldo.
      await rechaza(db, `select public.crear_solicitud('Vacaciones', privado.hoy() + 60, privado.hoy() + 80, 'Segundo bloque que excede el saldo')`, [], /No hay saldo suficiente/)
    })
  })
  test('aprobar descuenta el saldo una sola vez, aunque otra persona de RR. HH. lo intente', async () => {
    await transaccion(db, async () => {
    const antes = await valor<number>(db, 'select dias_vacaciones from public.empleados where id = $1', [E.mariana])
    const dias = await valor<number>(db, 'select privado.dias_habiles(desde, hasta) from public.solicitudes where id = $1', [uuid('s2')])
    await identidad(db, 'valeria')
    await db.query(`select public.resolver_solicitud($1, true, 'Aprobada.')`, [uuid('s2')])
    await rechaza(db, `select public.resolver_solicitud($1, true, 'Otra vez')`, [uuid('s2')], /ya no está pendiente/)
    await identidad(db, 'martin')
    await rechaza(db, `select public.resolver_solicitud($1, false, 'Rechazo tardío de otra cuenta')`, [uuid('s2')], /ya no está pendiente/)
    await db.exec('reset role')
    expect(await valor(db, 'select dias_vacaciones from public.empleados where id = $1', [E.mariana])).toBe(antes - dias)
    expect(await n(`select * from public.historial_eventos where entidad_id = $1 and accion = 'Solicitud aprobada'`, [uuid('s2')])).toBe(1)
    })
  })
  test('RR. HH. no resuelve sus propias solicitudes y un rechazo exige motivo', async () => {
    await transaccion(db, async () => {
    await identidad(db, 'valeria')
    // Primer día hábil desde hoy + 50 (la prueba no debe depender del día de la semana en que se ejecuta).
    const dia = `(select d::date from generate_series(privado.hoy() + 50, privado.hoy() + 64, interval '1 day') d
      where extract(isodow from d) < 6 and not exists (select 1 from public.feriados f where f.fecha = d::date) order by d limit 1)`
    const id = await valor<string>(db, `select public.crear_solicitud('Permiso personal', ${dia}, ${dia}, 'Diligencia personal de prueba')`)
    await rechaza(db, `select public.resolver_solicitud($1, true, '')`, [id], /propia solicitud/)
    await identidad(db, 'martin')
    await rechaza(db, `select public.resolver_solicitud($1, false, '')`, [id], /motivo del rechazo/)
    await db.query(`select public.resolver_solicitud($1, true, 'Aprobada por la segunda cuenta.')`, [id])
    })
  })
  test('una ausencia protegida aprobada extiende la inducción sin revelar el motivo al supervisor', async () => {
    await transaccion(db, async () => {
    await identidad(db, 'luis')
    const id = await valor<string>(db, `select public.crear_solicitud('Permiso médico', privado.hoy(), privado.hoy() + 1, 'Reposo indicado por el médico')`)
    await identidad(db, 'valeria')
    await db.query(`select public.resolver_solicitud($1, true, 'Aprobada.')`, [id])
    await identidad(db, 'jose')
    expect(await n(`select * from public.extensiones_plazo where ruta_id = $1 and atribuible = 'Ausencia protegida'`, [uuid('r-e2')])).toBe(1)
    expect(await n('select * from public.extension_motivos')).toBe(0)
    expect(await n('select * from public.historial_eventos where entidad_id = $1 and privado', [uuid('r-e2')])).toBe(0)
    expect(await n('select * from public.solicitudes where empleado_id <> $1', [E.jose])).toBe(0) // el supervisor no ve solicitudes ajenas…
    const ausencias = await filas<{ categoria: string }>(db, 'select * from public.ausencias_visibles() where empleado_id = $1', [E.luis])
    expect(ausencias.length).toBeGreaterThan(0) // …solo ausencias, sin motivo ni tipo de permiso
    expect(ausencias.every((a) => ['Vacaciones', 'Permiso'].includes(a.categoria))).toBe(true)
    expect(Object.keys(ausencias[0])).not.toContain('motivo')
    await identidad(db, 'luis')
    expect(await n('select * from public.extension_motivos')).toBe(1)
    })
  })
})

describe('Supervisor (José): su equipo, sin salarios ni montos', () => {
  test('ve a su equipo pero no sus salarios ni sus bonos', async () => {
    await como(db, 'jose', async () => {
      expect((await filas<{ id: string }>(db, 'select id from public.empleados order by nombre')).map((x) => x.id).sort()).toEqual([E.elena, E.jose, E.luis].sort())
      expect(await n('select * from public.salarios_mensuales where empleado_id <> $1', [E.jose])).toBe(0)
      expect(await n('select * from public.bonos where empleado_id <> $1', [E.jose])).toBe(0)
      const equipo = await filas(db, 'select * from public.bonos_equipo()')
      expect(equipo).toHaveLength(1)
      expect(Object.keys(equipo[0]).some((k) => k.includes('monto'))).toBe(false)
      expect(await n('select * from public.estimaciones_vacacionales')).toBe(0)
    })
  })
  test('no ve los documentos restringidos de la inducción', async () => {
    await como(db, 'jose', async () => {
      const restringidas = `select d.* from public.ruta_tarea_detalle d join public.ruta_tareas t on t.id = d.tarea_id where t.restringida`
      expect(await n(restringidas)).toBe(0)
      expect(await n('select * from public.ruta_tarea_detalle')).toBeGreaterThan(0)
    })
    await como(db, 'luis', async () => {
      expect(await n(`select d.* from public.ruta_tarea_detalle d join public.ruta_tareas t on t.id = d.tarea_id where t.restringida`)).toBe(3)
    })
  })
  test('no valida tareas, no se evalúa a sí mismo y no evalúa fuera de su equipo', async () => {
    await como(db, 'jose', async () => {
      await rechaza(db, 'select public.revisar_tarea($1, true)', [tarea('r-e2', 'seguridad', 'seguridad-2')], /exclusiva de Recursos Humanos/)
      await rechaza(db, `select public.guardar_evaluacion($1, '[]', '', '', '')`, [uuid('ev-m-e6')], /evaluarse a sí mismo/)
      await rechaza(db, `select public.guardar_evaluacion($1, '[]', '', '', '')`, [uuid('ev-m-e3')], /supervisor directo asignado/)
      await rechaza(db, `select public.registrar_avance($1, 2, 'Avance de mi propio objetivo')`, [uuid('o9')], /Solo el supervisor directo o RR. HH./)
      await rechaza(db, `select public.proponer_reconocimiento($1, 'Calidad', 'Cero incidentes en el portal de clientes', 'Duplicado del reconocimiento validado.', fecha)
        from public.distinciones where id = $2`, [E.elena, uuid('dz2')], /Ya existe un reconocimiento igual/)
    })
  })
})

describe('Evaluaciones: resultado calculado en la base y versiones conservadas', () => {
  test('el supervisor envía y la base calcula la puntuación; la persona la ve solo al validarse', async () => {
    await transaccion(db, async () => {
    await identidad(db, 'jose')
    const notas = JSON.stringify([
      { indicadorId: 'm-tec-i1', alcanzado: 40 }, { indicadorId: 'm-tec-i2', alcanzado: 4 },
      { indicadorId: 'm-tec-i3', nota: 4 }, { indicadorId: 'm-tec-i4', nota: 4 }, { indicadorId: 'm-tec-i5', nota: 4 },
    ])
    await rechaza(db, `select public.enviar_evaluacion($1, '[{"indicadorId":"m-tec-i1","alcanzado":40}]', 'Fortalezas claras del período', 'Mejoras concretas del período', '')`, [uuid('ev-m-e2')], /Completa/)
    await rechaza(db, `select public.enviar_evaluacion($1, '[{"indicadorId":"inventado","nota":5}]', 'Fortalezas claras del período', 'Mejoras concretas', '')`, [uuid('ev-m-e2')], /no pertenecen a la matriz/)
    expect(Number(await valor(db, `select public.enviar_evaluacion($1, $2, 'Resuelve con rapidez y calidad.', 'Documentar más las soluciones.', '')`, [uuid('ev-m-e2'), notas]))).toBe(90)
    await rechaza(db, `select public.guardar_evaluacion($1, $2, 'x', 'y', '')`, [uuid('ev-m-e2'), notas], /ya fue enviada/)
    await identidad(db, 'luis')
    expect(await n('select * from public.evaluacion_contenido')).toBe(0)
    await identidad(db, 'valeria')
    await db.query('select public.revisar_evaluacion($1, true)', [uuid('ev-m-e2')])
    await identidad(db, 'luis')
    expect(Number(await valor(db, 'select puntuacion from public.evaluacion_contenido'))).toBe(90)
    })
  })
  test('una evaluación cerrada no se modifica y sus envíos son inalterables', async () => {
    await transaccion(db, async () => {
    await identidad(db, 'valeria')
    await db.query('select public.cerrar_evaluacion($1)', [uuid('ev-t-e4')])
    await db.exec('reset role') // ni siquiera el propietario de la base puede alterarla
    await rechaza(db, `update public.calificaciones set nota = 5 where evaluacion_id = $1`, [uuid('ev-t-e4')], /no se modifican/)
    await rechaza(db, `update public.evaluacion_envios set puntuacion = 100 where evaluacion_id = $1`, [uuid('ev-t-e4')], /conserva el historial/)
    await rechaza(db, `delete from public.historial_eventos`, [], /conserva el historial/)
    })
  })
  test('una matriz solo se activa si suma 100 % y una activa no se edita', async () => {
    await como(db, 'valeria', async () => {
      await rechaza(db, 'select public.activar_matriz($1, true)', [uuid('m-lider')], /sumar exactamente 100/)
      await rechaza(db, `update public.matriz_indicadores set peso = 50 where matriz_id = $1`, [uuid('m-tec')], /Solo se edita en borrador/)
      await rechaza(db, `update public.matrices set estado = 'Activa' where id = $1`, [uuid('m-lider')], /función de activación/)
    })
  })
})

describe('Inducción: doble validación y reconocimientos sin duplicados', () => {
  test('RR. HH. no valida sin la conformidad del supervisor cuando la etapa la exige', async () => {
    await transaccion(db, async () => {
    const t = tarea('r-e2', 'seguridad', 'seguridad-2')
    await identidad(db, 'valeria')
    await rechaza(db, 'select public.revisar_tarea($1, true)', [t], /Falta la conformidad del supervisor \(José Paredes\)/)
    await identidad(db, 'jose')
    await db.query(`select public.observar_tarea($1, 'Recorrió las rutas conmigo.', true)`, [t])
    await identidad(db, 'valeria')
    await db.query('select public.revisar_tarea($1, true)', [t])
    await rechaza(db, 'select public.revisar_tarea($1, true)', [t], /no está pendiente de validación/)
    })
  })
  test('solo la persona en inducción entrega, en su propia carpeta', async () => {
    await transaccion(db, async () => {
    const t = tarea('r-e2', 'seguridad', 'seguridad-3')
    await identidad(db, 'jose')
    await rechaza(db, `select public.entregar_tarea($1, 'Nota', $2, 'acta.pdf', 1000, 'application/pdf')`, [t, `${E.luis}/acta.pdf`], /Solo la persona en inducción/)
    await identidad(db, 'luis')
    await rechaza(db, `select public.entregar_tarea($1, 'Nota', $2, 'acta.pdf', 1000, 'application/pdf')`, [t, `${E.camila}/acta.pdf`], /tu carpeta privada/)
    await db.query(`select public.entregar_tarea($1, 'Versión firmada', $2, 'acta.pdf', 1000, 'application/pdf')`, [t, `${E.luis}/acta-firmada.pdf`])
    })
  })
  test('otorgar reconocimientos dos veces no los duplica', async () => {
    await transaccion(db, async () => {
    const antes = await valor<number>(db, 'select count(*)::int from public.reconocimientos_induccion')
    const cohortes = await filas<{ cohorte: string }>(db, 'select distinct cohorte from public.rutas_induccion')
    for (let i = 0; i < 2; i++) for (const c of cohortes) await db.query('select privado.otorgar_reconocimientos($1)', [c.cohorte])
    expect(await valor(db, 'select count(*)::int from public.reconocimientos_induccion')).toBe(antes)
    await rechaza(db, `insert into public.reconocimientos_induccion (empleado_id, tipo, ruta_id, cohorte) select empleado_id, tipo, ruta_id, cohorte from public.reconocimientos_induccion limit 1`, [], /duplicate key|llave duplicada/)
    })
  })
})

describe('Bonos: separación de funciones, pago único y ajustes sin sobrescribir', () => {
  test('quien calcula o revisa no aprueba cuando hay dos personas en RR. HH.', async () => {
    await transaccion(db, async () => {
    await identidad(db, 'valeria')
    await db.query(`select public.avanzar_bono($1, 'revisar')`, [uuid('bn4')])
    await rechaza(db, `select public.avanzar_bono($1, 'aprobar')`, [uuid('bn4')], /distinta de quien calculó y revisó/)
    await rechaza(db, `select public.avanzar_bono($1, 'aprobar')`, [uuid('bn3')], /distinta de quien calculó y revisó/)
    await identidad(db, 'martin')
    await db.query(`select public.avanzar_bono($1, 'aprobar')`, [uuid('bn4')])
    // Dos aprobaciones seguidas (simulan dos personas a la vez): la segunda encuentra el estado ya cambiado.
    await rechaza(db, `select public.avanzar_bono($1, 'aprobar')`, [uuid('bn4')], /no admite esa acción/)
    await identidad(db, 'jose')
    await rechaza(db, `select public.avanzar_bono($1, 'aprobar')`, [uuid('bn4')], /exclusiva de Recursos Humanos/)
    })
  })
  test('nadie gestiona su propio bono', async () => {
    await transaccion(db, async () => {
    await db.exec('reset role')
    // Bono ficticio de Martín calculado por Valeria, insertado como administración para la prueba.
    await db.query(`insert into public.bonos (plan_id, periodo_desde, periodo_hasta, empleado_id, plan_copia, calculo, moneda, monto, estado, calculado_por)
      select plan_id, periodo_desde, periodo_hasta, $1, plan_copia, calculo, moneda, 10, 'Calculado', $2 from public.bonos where id = $3`, [E.martin, E.valeria, uuid('bn4')])
    const id = await valor<string>(db, 'select id from public.bonos where empleado_id = $1', [E.martin])
    await identidad(db, 'martin')
    await rechaza(db, `select public.avanzar_bono($1, 'revisar')`, [id], /su propio bono/)
    await rechaza(db, `select public.anular_bono($1, 'Intento de anular mi propio bono')`, [id], /su propio bono/)
    })
  })
  test('un pago se registra una vez; después solo se agregan ajustes auditados', async () => {
    await transaccion(db, async () => {
    await identidad(db, 'valeria')
    await db.query(`select public.registrar_pago($1, 'NOM-PRUEBA-01', privado.hoy())`, [uuid('bn2')])
    await rechaza(db, `select public.registrar_pago($1, 'NOM-PRUEBA-02', privado.hoy())`, [uuid('bn2')], /bono aprobado/)
    await rechaza(db, `select public.anular_bono($1, 'Anular un bono ya pagado')`, [uuid('bn1')], /usa un ajuste auditado/)
    await rechaza(db, `select public.ajustar_pago($1, 'Pago complementario', 1, 'NOM-AJ-01', 'Diferencia detectada en conciliación')`, [uuid('bn1')], /no puede superar el monto máximo/)
    await db.query(`select public.ajustar_pago($1, 'Corrección de datos del pago', null, 'NOM-AJ-02', 'La referencia original tenía un dígito errado')`, [uuid('bn1')])
    await rechaza(db, `update public.ajustes_pago set motivo = 'cambiado'`, [], DENEGADO)
    await db.exec('reset role')
    await rechaza(db, `update public.ajustes_pago set motivo = 'cambiado por el propietario'`, [], /conserva el historial/)
    await rechaza(db, `update public.bonos set monto = 1 where id = $1`, [uuid('bn1')], /congelado/)
    await rechaza(db, `delete from public.bonos where id = $1`, [uuid('bn1')], /no se borran/)
    })
  })
  test('el servidor no registra dos cálculos vigentes del mismo plan, período y persona', async () => {
    await transaccion(db, async () => {
    const periodo = await valor<string>(db, `select periodo_desde::text from public.bonos where id = $1`, [uuid('bn1')])
    await identidad(db, 'servidor')
    await rechaza(db, `select public.registrar_calculo_bono($1, $2, $3, $4, '{}', 100, null, null, true, '{}')`, [uuid('pb-desempeno'), periodo, E.elena, E.valeria], /Ya existe un cálculo vigente/)
    await rechaza(db, `select public.registrar_calculo_bono($1, $2, $3, $4, '{}', 999, null, null, true, '{}')`, [uuid('pb-desempeno'), periodo, E.camila, E.valeria], /Monto inválido/)
    await rechaza(db, `select public.registrar_calculo_bono($1, $2, $3, $3, '{}', 10, null, null, true, '{}')`, [uuid('pb-desempeno'), periodo, E.valeria], /distinta de la beneficiaria/)
    await rechaza(db, `select public.registrar_calculo_bono($1, privado.hoy(), $2, $3, '{}', 10, null, null, true, '{}')`, [uuid('pb-desempeno'), E.camila, E.valeria], /periodicidad del plan|aún no termina/)
    // Anular libera el cálculo: el nuevo queda enlazado al anterior, que se conserva.
    await identidad(db, 'valeria')
    await db.query(`select public.anular_bono($1, 'Recalcular con la evaluación corregida')`, [uuid('bn4')])
    await identidad(db, 'servidor')
    const nuevo = await valor<string>(db, `select public.registrar_calculo_bono($1, $2, $3, $4, '{}', 150, null, null, true, array['objetivo:x'])`, [uuid('pb-desempeno'), periodo, E.jose, E.valeria])
    expect(await valor(db, 'select reemplaza_a from public.bonos where id = $1', [nuevo])).toBe(uuid('bn4'))
    // El mismo objetivo no puede alimentar otro bono vigente.
    await rechaza(db, `select public.registrar_calculo_bono($1, $2, $3, $4, '{}', 150, null, null, true, array['objetivo:x'])`, [uuid('pb-desempeno'), periodo, E.camila, E.valeria], /ya alimenta otro bono/)
    })
  })
  test('la tasa BCV no puede ser futura y no se edita', async () => {
    await como(db, 'valeria', async () => {
      await rechaza(db, `select public.registrar_tasa(privado.hoy() + 1, 40.5, 'Banco Central de Venezuela')`, [], /no puede ser futura/)
      await db.query(`select public.registrar_tasa(privado.hoy(), 40.5, 'Dato de prueba, no es una tasa real')`)
      await rechaza(db, `update public.tasas_bcv set valor = 1`, [], DENEGADO)
    })
  })
})

describe('Vacaciones: el bono vacacional se paga una sola vez', () => {
  const registrar = (incluye: boolean) => db.query(`select public.registrar_estimacion_vacacional($1, $2, 1::smallint, privado.hoy() + 30, 15::smallint, $3, 'Bs.', 1000, 0, $4, '{}', '{}', null)`,
    [E.andres, E.valeria, incluye, incluye ? 500 : 0])
  test('segunda estimación con bono del mismo período: rechazada; tras anular, permitida', async () => {
    await transaccion(db, async () => {
    await identidad(db, 'servidor')
    const r = await registrar(true)
    const id = (r.rows[0] as Record<string, string>).registrar_estimacion_vacacional
    await db.exec('savepoint s')
    await expect(registrar(true)).rejects.toThrow(/se paga una sola vez/)
    await db.exec('rollback to savepoint s')
    await registrar(false) // un segundo tramo de disfrute sin bono sí procede
    await identidad(db, 'valeria')
    await db.query(`select public.anular_estimacion($1, 'Error en los días de disfrute')`, [id])
    await identidad(db, 'servidor')
    await registrar(true)
    })
  })
  test('RR. HH. no gestiona su propia compensación y el navegador no registra estimaciones', async () => {
    await como(db, 'valeria', async () => {
      await rechaza(db, `select public.registrar_salario($1, to_char(privado.hoy() - 31, 'YYYY-MM'), 99999)`, [E.valeria], /propia compensación/)
      await rechaza(db, `select public.registrar_postergacion($1, 1::smallint, 'Acumulación (art. 199)', 'Solicitud de prueba sin firma', false)`, [E.andres], /a solicitud del trabajador/)
      await rechaza(db, `select public.registrar_estimacion_vacacional($1, $2, 1::smallint, privado.hoy(), 15::smallint, true, 'Bs.', 1, 0, 1, '{}', '{}', null)`, [E.andres, E.valeria], DENEGADO)
    })
    await como(db, 'martin', async () => {
      await rechaza(db, `select public.registrar_salario($1, to_char(privado.hoy() + 40, 'YYYY-MM'), 1000)`, [E.andres], /no sea futuro/)
      await rechaza(db, `select public.registrar_salario($1, to_char(privado.hoy() - 31, 'YYYY-MM'), 1000)`, [E.andres], /explica el motivo/)
    })
  })
  test('la configuración no puede bajar de los mínimos legales', async () => {
    await como(db, 'valeria', async () => {
      await rechaza(db, 'update public.configuracion set vac_dias_base = 10', [], /config_vac_art190/)
      await rechaza(db, 'update public.configuracion set vac_remunerar_descansos = false', [], /config_vac_descansos/)
    })
    await como(db, 'luis', async () => {
      expect((await db.query('update public.configuracion set umbral_bono = 0')).affectedRows).toBe(0)
    })
  })
})

describe('Almacenamiento privado de documentos', () => {
  const subir = (bucket: string, nombre: string) => db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, nombre])
  test('cada quien sube solo a su carpeta y en el bucket que le corresponde', async () => {
    await como(db, 'luis', async () => {
      await subir('soportes-permisos', `${E.luis}/constancia.pdf`)
      await rechaza(db, 'insert into storage.objects (bucket_id, name) values ($1, $2)', ['soportes-permisos', `${E.camila}/falso.pdf`], RLS)
      await rechaza(db, 'insert into storage.objects (bucket_id, name) values ($1, $2)', ['soportes-permisos', `${E.luis}/../${E.camila}/x.pdf`], RLS)
      await rechaza(db, 'insert into storage.objects (bucket_id, name) values ($1, $2)', ['documentos-reconocimientos', `${E.luis}/autorreconocimiento.pdf`], RLS)
      // Sin políticas de cambio: reemplazar o renombrar archivos no afecta ninguna fila.
      expect((await db.query(`update storage.objects set name = name || '.bak'`)).affectedRows).toBe(0)
    })
  })
  test('el supervisor no descarga documentos restringidos ni soportes médicos', async () => {
    await transaccion(db, async () => {
    const archivos = await filas<{ ruta_archivo: string; restringida: boolean }>(db,
      `select d.ruta_archivo, t.restringida from public.ruta_tarea_detalle d join public.ruta_tareas t on t.id = d.tarea_id
       join public.ruta_etapas e on e.id = t.etapa_id where e.ruta_id = $1 and d.ruta_archivo is not null`, [uuid('r-e2')])
    for (const a of archivos) await subir('evidencias-induccion', a.ruta_archivo)
    await subir('soportes-permisos', `${E.luis}/constancia-medica.pdf`)
    await identidad(db, 'jose')
    const visibles = (await filas<{ name: string }>(db, `select name from storage.objects where bucket_id = 'evidencias-induccion'`)).map((x) => x.name)
    expect(visibles.length).toBe(archivos.filter((a) => !a.restringida).length)
    expect(visibles.some((v) => archivos.find((a) => a.ruta_archivo === v)?.restringida)).toBe(false)
    expect(await n(`select * from storage.objects where bucket_id = 'soportes-permisos'`)).toBe(0)
    await identidad(db, 'luis')
    expect(await n('select * from storage.objects')).toBe(archivos.length + 1)
    await identidad(db, 'valeria')
    expect(await n('select * from storage.objects')).toBe(archivos.length + 1)
    await identidad(db, 'martin')
    expect((await db.query('delete from storage.objects')).affectedRows).toBe(0)
    expect(await n('select * from storage.objects')).toBe(archivos.length + 1)
    })
  })
})

describe('Revisión previa a la ejecución remota', () => {
  test('00_revision_previa.sql: proyecto vacío sin alertas; con datos previos, avisa', async () => {
    const vacia = await crearBaseVacia()
    const estados = (await vacia.query<{ comprobacion: string; estado: string }>(leerSql('00_revision_previa.sql'))).rows
    expect(estados.filter((x) => x.estado.startsWith('REVISAR'))).toEqual([])
    // Si alguien ya ejecutó las tablas del stash, la revisión lo detecta.
    await vacia.exec(`create table public.perfiles (id uuid primary key)`)
    const despues = (await vacia.query<{ comprobacion: string; estado: string }>(leerSql('00_revision_previa.sql'))).rows
    expect(despues.filter((x) => x.estado.startsWith('REVISAR')).map((x) => x.comprobacion)).toEqual(['Tablas en public', 'Tablas con nombres de Portal360 (incluidas las del stash)'])
    await vacia.close()
  })
  test('09_verificacion.sql: todas las comprobaciones en OK', async () => {
    const r = (await db.query<{ comprobacion: string; obtenido: string; esperado: string; estado: string }>(leerSql('09_verificacion.sql'))).rows
    expect(r).toHaveLength(15)
    expect(r.filter((x) => x.estado !== 'OK')).toEqual([])
  })
  test('una cuenta sin correo confirmado no se vincula a ninguna ficha', async () => {
    await transaccion(db, async () => {
      await db.query(`insert into auth.users (email) values ('camila.torres@portal360.example')`)
      expect(await valor(db, 'select auth_user_id from public.empleados where id = $1', [E.camila])).toBeNull()
      await como2('camila.torres@portal360.example', async () => {
        expect(await n('select * from public.empleados')).toBe(0)
        await rechaza(db, `select public.crear_solicitud('Vacaciones', privado.hoy() + 30, privado.hoy() + 31, 'Prueba sin confirmar')`, [], /Sesión no válida/)
      })
      // La confirmación la registra el servidor de Supabase Auth, sin sesión de usuario.
      await db.exec(`reset role; select set_config('request.jwt.claims', '', true)`)
      await db.query(`update auth.users set email_confirmed_at = now() where email = 'camila.torres@portal360.example'`)
      expect(await valor(db, 'select auth_user_id is not null from public.empleados where id = $1', [E.camila])).toBe(true)
    })
  })
  test('el registro de auditoría no lo altera nadie', async () => {
    for (const quien of ['luis', 'jose', 'valeria'] as const) {
      await como(db, quien, async () => {
        await rechaza(db, `insert into public.auditoria (tabla, registro, operacion) values ('x', 'x', 'INSERT')`, [], DENEGADO)
        await rechaza(db, `update public.auditoria set tabla = 'x'`, [], DENEGADO)
        await rechaza(db, `delete from public.auditoria`, [], DENEGADO)
        await rechaza(db, `delete from public.historial_eventos`, [], DENEGADO)
      })
    }
    await como(db, 'luis', async () => { expect(await n('select * from public.auditoria')).toBe(0) })
    await transaccion(db, async () => {
      await rechaza(db, `update public.auditoria set tabla = 'x'`, [], /conserva el historial/)
      await rechaza(db, `delete from public.auditoria`, [], /conserva el historial/)
    })
  })
  test('permisos efectivos de escritura directa: solo catálogos y borradores de RR. HH.', async () => {
    const escritura = await filas<{ t: string }>(db, `select distinct table_name t from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
      union select distinct table_name from information_schema.column_privileges
      where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE') order by 1`)
    expect(escritura.map((x) => x.t)).toEqual(['cargos', 'categorias_desempeno', 'ciclos', 'config_permisos', 'configuracion', 'departamentos', 'empleados',
      'feriados', 'matrices', 'matriz_indicadores', 'objetivos', 'plan_condiciones', 'plan_tramos', 'plan_variables', 'planes_bono', 'plantilla_etapas',
      'plantilla_tareas', 'plantillas_induccion', 'umbrales_cobertura'])
    // Ninguna tabla con datos privados admite escritura directa (todo pasa por funciones que validan).
    for (const t of ['salarios_mensuales', 'compensacion_condiciones', 'bonos', 'ajustes_pago', 'soportes', 'solicitudes', 'evaluaciones', 'calificaciones', 'auditoria', 'historial_eventos'])
      expect(escritura.map((x) => x.t)).not.toContain(t)
  })
  test('las funciones internas con privilegios no se pueden invocar desde la aplicación', async () => {
    const internas = await filas<{ f: string }>(db, `select p.proname f from pg_proc p join pg_namespace s on s.oid = p.pronamespace
      where s.nspname = 'privado' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') order by 1`)
    // Solo consultas de lectura que usan las políticas (ninguna escribe).
    expect(internas.map((x) => x.f)).toEqual(['dueno_etapa', 'dueno_extension', 'dueno_ruta', 'dueno_tarea', 'es_rrhh', 'es_supervisor_de', 'propuso_con_documento',
      'supervisor_ve_evidencia_induccion', 've_detalle_tarea', 've_empleado', 've_evaluacion', 've_evento', 've_objetivo', 've_plan', 'yo'])
    for (const f of ['evento', 'otorgar_reconocimientos', 'auditar', 'vincular_usuario', 'exigir_rrhh'])
      expect(await valor(db, `select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'privado' and p.proname = $1`, [f])).toBe(false)
  })
  test('el supervisor no obtiene salarios ni períodos vacacionales por funciones', async () => {
    await como(db, 'jose', async () => {
      await rechaza(db, 'select * from public.periodos_vacacionales($1)', [E.luis], /Solo la persona titular o RR. HH./)
      expect(await n('select * from public.soportes')).toBe(0)
      expect(await n('select * from public.compensacion_condiciones where empleado_id <> $1', [E.jose])).toBe(0)
      expect(await n('select * from public.ajustes_pago')).toBe(0)
    })
  })
})

describe('Respaldo y restauración de las pruebas reales (supabase/remoto)', () => {
  // Huella de todas las tablas de la aplicación: cambia si cambia cualquier fila.
  const huella = async (base: PGlite) => {
    const tablas = await filas<{ t: string }>(base, `select relname t from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' order by 1`)
    const sql = tablas.map((x) => `select '${x.t}' t, coalesce(md5(string_agg(to_jsonb(r)::text, '|' order by to_jsonb(r)::text)), '') h from public.${x.t} r`).join(' union all ')
    return filas<{ t: string; h: string }>(base, `${sql} order by 1`)
  }
  const confirmar = async (base: PGlite, quien: Quien, sql: string, params: unknown[] = []) => {
    await base.exec('begin')
    try {
      await identidad(base, quien)
      await base.query(sql, params)
      await base.exec('commit')
    } catch (e) {
      await base.exec('rollback')
      throw e
    }
  }

  test('restaura exactamente los datos de demostración después de operaciones reales', async () => {
    const base = await crearBase()
    const antes = await huella(base)
    await base.exec(leerSql('remoto/1_respaldo.sql'))
    // El respaldo no es accesible desde la aplicación ni se sobrescribe.
    await base.exec('begin')
    await identidad(base, 'valeria')
    await expect(base.query('select * from respaldo_pruebas.empleados')).rejects.toThrow(DENEGADO)
    await base.exec('rollback')
    await expect(base.exec(leerSql('remoto/1_respaldo.sql'))).rejects.toThrow(/Ya existe un respaldo/)
    await base.exec('rollback')

    // Lo mismo que hace el script de pruebas: solicitud nueva, aprobación, bono aprobado y pagado, archivo.
    const lunes = await valor<string>(base, `select (d + (8 - extract(isodow from d))::int % 7)::text from (select (now() at time zone 'America/Caracas')::date + 70 d) x`)
    await confirmar(base, 'luis', `select public.crear_solicitud('Vacaciones', $1::date, $1::date, 'Prueba real de concurrencia (dato ficticio).')`, [lunes])
    const nueva = await valor<string>(base, `select id from public.solicitudes where empleado_id = $1 and desde = $2::date`, [E.luis, lunes])
    await confirmar(base, 'martin', 'select public.resolver_solicitud($1, true, $2)', [nueva, 'Prueba real B'])
    const bonoRevision = await valor<string>(base, `select id from public.bonos where estado = 'En revisión' limit 1`)
    const bonoAprobado = await valor<string>(base, `select id from public.bonos where estado = 'Aprobado' limit 1`)
    await confirmar(base, 'martin', `select public.avanzar_bono($1, 'aprobar')`, [bonoRevision])
    await confirmar(base, 'valeria', `select public.registrar_pago($1, 'REF-PRUEBA-1', (now() at time zone 'America/Caracas')::date)`, [bonoAprobado])
    await base.query(`insert into storage.objects (bucket_id, name) values ('soportes-permisos', $1)`, [`${E.luis}/prueba-real.pdf`])
    expect(await huella(base)).not.toEqual(antes)

    await base.exec(leerSql('remoto/2_restaurar.sql'))
    const r = await filas<{ tabla: string; estado: string }>(base, leerSql('remoto/2_restaurar.sql').split('commit;')[1])
    expect(r.filter((x) => !x.tabla.startsWith('Storage')).every((x) => x.estado === 'Igual al respaldo')).toBe(true)
    expect(r.filter((x) => x.tabla.startsWith('Storage')).map((x) => x.tabla)).toEqual([`Storage: soportes-permisos/${E.luis}/prueba-real.pdf`])
    expect(await huella(base)).toEqual(antes)

    // Las protecciones vuelven a estar activas: el historial sigue siendo de solo inserción.
    await expect(base.query('delete from public.historial_eventos')).rejects.toThrow()
    expect(await valor(base, `select count(*)::int from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace s on s.oid = c.relnamespace
      where s.nspname = 'public' and not t.tgisinternal and t.tgenabled = 'D'`)).toBe(0)

    await base.exec(leerSql('remoto/3_borrar_respaldo.sql'))
    expect(await valor(base, `select count(*)::int from pg_namespace where nspname = 'respaldo_pruebas'`)).toBe(0)
    expect(await huella(base)).toEqual(antes)
  }, 60_000)

  test('la restauración no hace nada si no existe el respaldo', async () => {
    await expect(db.exec(leerSql('remoto/2_restaurar.sql'))).rejects.toThrow(/No hay respaldo/)
    await db.exec('rollback')
    expect(await valor(db, `select count(*)::int from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace s on s.oid = c.relnamespace
      where s.nspname = 'public' and not t.tgisinternal and t.tgenabled = 'D'`)).toBe(0)
  })
})
