// Fase 5 (SIMULADA, sin red): el repositorio REAL del modo autenticado y el motor REAL del servidor
// contra PostgreSQL local (PGlite) con las migraciones 01–10 y 12, las políticas RLS y los datos ficticios.
// Cada persona usa su propio cliente: RLS decide qué ve y qué puede hacer.
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { crearRepositorioSupabase, enlaceArchivo } from '@/autenticacion/repositorioSupabase'
import { leerDatos } from '@/datos/supabase/lectura'
import type { Repositorio } from '@/datos/repositorio'
import { atenderMotor, hoyCaracas } from '@/servidor/motor'
import { calcularBono, contextoDe, copiaPlan, periodosDe, planAplica } from '@/dominio/bonos'
import { calcularVacaciones, calendarioDe } from '@/dominio/vacaciones'
import { sumarDias } from '@/utilidades/fechas'
import type { Archivo } from '@/tipos'
import { CUENTAS, crearBase, filas, leerSql, valor } from './base'
import { clientePglite, type Registro } from './clientePglite'

let db: PGlite
const ID: Record<keyof typeof CUENTAS, string> = { luis: '', jose: '', valeria: '', martin: '' }
const registro: Registro[] = []

function invocadorMotor(quien: keyof typeof CUENTAS) {
  return async (nombre: string, cuerpo: unknown) => {
    if (nombre !== 'motor-calculo') return { data: null, error: new Error('Edge Function no simulada') }
    const servidor = clientePglite(db, 'servidor')
    const r = await atenderMotor({ metodo: 'POST', autorizacion: 'Bearer ficticio', cuerpo }, {
      usuarioDelToken: async () => valor<string>(db, 'select id::text from auth.users where email = $1', [CUENTAS[quien]]),
      fichaRRHH: async (authId) => (await filas<{ id: string }>(db, `select id::text from public.empleados where auth_user_id = $1 and activo and acceso_activo and rol = 'admin'`, [authId]))[0]?.id ?? null,
      leerDatos: () => leerDatos(servidor, { servidor: true }),
      rpc: async (f, args) => {
        const x = await servidor.rpc(f, args)
        return { data: x.data, error: x.error ? { message: x.error.message, code: x.error.code } : null }
      },
      hoy: () => hoyCaracas(),
    })
    return r.estado === 200 ? { data: r.cuerpo, error: null } : { data: null, error: { context: new Response(JSON.stringify(r.cuerpo), { status: r.estado }) } }
  }
}

const cliente = (quien: keyof typeof CUENTAS) => clientePglite(db, quien, { registro, invocar: invocadorMotor(quien) })
/** Un repositorio nuevo equivale a abrir la aplicación de nuevo (otra pestaña o después de recargar). */
const abrir = async (quien: keyof typeof CUENTAS): Promise<{ r: Repositorio; d: Awaited<ReturnType<Repositorio['cargar']>> }> => {
  const r = crearRepositorioSupabase(cliente(quien))
  return { r, d: await r.cargar(ID[quien]) }
}

beforeAll(async () => {
  db = await crearBase()
  await db.exec(leerSql('10_fase4_acceso.sql'))
  await db.exec(leerSql('12_fase5_integracion.sql'))
  for (const k of Object.keys(ID) as (keyof typeof CUENTAS)[]) ID[k] = await valor<string>(db, 'select id::text from public.empleados where correo = $1', [CUENTAS[k]])
})

const pdf = (nombre: string): Archivo => ({ nombre, tamano: 1024, tipo: 'application/pdf', contenido: new Blob(['%PDF-1.4 ficticio'], { type: 'application/pdf' }) })
const hoy = () => hoyCaracas()

describe('1. Empleados y lectura según el rol (RLS)', () => {
  test('RR. HH. ve a todas las personas y el estado de las cuentas; el trabajador solo se ve a sí mismo', async () => {
    const rrhh = (await abrir('valeria')).d
    const sup = (await abrir('jose')).d
    const trab = (await abrir('luis')).d
    expect(rrhh.empleados.length).toBeGreaterThan(10)
    expect(rrhh.accesos.length).toBe(rrhh.empleados.length)
    expect(trab.empleados.map((e) => e.id)).toEqual([ID.luis])
    expect(trab.accesos).toEqual([])
    expect(sup.empleados.every((e) => e.id === ID.jose || e.supervisorId === ID.jose)).toBe(true)
    // Información salarial: cada persona solo recibe la suya.
    expect(trab.compensaciones.map((c) => c.empleadoId)).toEqual([ID.luis])
    // Plantillas, matrices y verificaciones son de RR. HH.
    for (const d of [sup, trab]) { expect(d.plantillas).toEqual([]); expect(d.matrices).toEqual([]); expect(d.verificaciones).toEqual([]) }
  })

  test('RR. HH. edita una ficha y el cambio persiste al volver a abrir la aplicación', async () => {
    const { r } = await abrir('valeria')
    const luis = (await abrir('valeria')).d.empleados.find((e) => e.id === ID.luis)!
    await r.guardarEmpleado(ID.valeria, ID.luis, { nombre: luis.nombre, cargo: luis.cargo, departamento: luis.departamento, supervisorId: luis.supervisorId, diasVacaciones: 21, activo: true })
    expect((await abrir('luis')).d.empleados[0].diasVacaciones).toBe(21)
  })

  test('un trabajador no puede modificar fichas ni roles', async () => {
    const { r } = await abrir('luis')
    await expect(r.cambiarRol(ID.luis, ID.jose, 'trabajador')).rejects.toThrow(/Recursos Humanos/)
  })
})

describe('2-3. Permisos, soportes, vacaciones y calendario', () => {
  test('permiso médico: solicitud → aprobación → soporte en Storage → validación → enlace firmado', async () => {
    const luis = await abrir('luis')
    await luis.r.crearSolicitud(ID.luis, { tipo: 'Permiso médico', desde: hoy(), hasta: hoy(), motivo: 'Consulta médica ficticia', urgente: true })
    const s = (await abrir('luis')).d.solicitudes.find((x) => x.tipo === 'Permiso médico' && x.desde === hoy())!
    expect(s.estado).toBe('Pendiente')
    // La misma solicitud no se puede duplicar: mensaje claro.
    await expect(luis.r.crearSolicitud(ID.luis, { tipo: 'Permiso médico', desde: hoy(), hasta: hoy(), motivo: 'Consulta médica repetida', urgente: false })).rejects.toThrow('Ya tienes una solicitud en esas fechas.')

    const val = await abrir('valeria')
    // Un supervisor o RR. HH. ve la solicitud; el trabajador no puede resolver la suya.
    await expect(luis.r.resolverSolicitud(ID.luis, s.id, true, '')).rejects.toThrow()
    await val.r.resolverSolicitud(ID.valeria, s.id, true, '')

    await (await abrir('luis')).r.cargarSoporte(ID.luis, s.id, pdf('constancia-ficticia.pdf'))
    expect(registro.some((x) => x.tipo === 'storage' && x.nombre === 'subir:soportes-permisos' && String(x.args).startsWith(`${ID.luis}/`))).toBe(true)
    const soporte = (await abrir('valeria')).d.soportes.find((x) => x.solicitudId === s.id)!
    expect(soporte.archivo.almacen?.bucket).toBe('soportes-permisos')

    await (await abrir('valeria')).r.revisarSoporte(ID.valeria, soporte.id, 'validar', '')
    expect((await abrir('luis')).d.soportes.find((x) => x.id === soporte.id)?.estado).toBe('Validado')
    // Ver el archivo: la persona titular y RR. HH. obtienen un enlace temporal; otra persona no.
    expect(await enlaceArchivo(cliente('luis'), soporte.archivo)).toMatch(/expira=60/)
    expect(await enlaceArchivo(cliente('valeria'), soporte.archivo)).toMatch(/soportes-permisos/)
    await expect(enlaceArchivo(cliente('jose'), soporte.archivo)).rejects.toThrow(/No tienes acceso/)
  })

  test('el soporte debe ser PDF, JPG o PNG de hasta 5 MB (no se sube nada)', async () => {
    const { r, d } = await abrir('luis')
    const antes = registro.length
    await expect(r.cargarSoporte(ID.luis, d.solicitudes[0].id, { nombre: 'x.exe', tamano: 10, tipo: 'application/x-msdownload', contenido: new Blob(['x']) })).rejects.toThrow(/PDF/)
    expect(registro.slice(antes).some((x) => x.tipo === 'storage')).toBe(false)
  })

  test('vacaciones: planificación y calendario de ausencias', async () => {
    const { r } = await abrir('luis')
    const desde = sumarDias(hoy(), 60)
    await r.planificarVacaciones(ID.luis, [{ desde, hasta: sumarDias(desde, 2) }], 'Descanso ficticio')
    const d = (await abrir('luis')).d
    expect(d.solicitudes.some((x) => x.tipo === 'Vacaciones' && x.desde === desde && x.estado === 'Pendiente')).toBe(true)
    // El calendario muestra ausencias sin el motivo de otras personas.
    expect(d.ausencias.every((a) => !('motivo' in a))).toBe(true)
  })
})

describe('4. Configuración', () => {
  test('RR. HH. guarda la configuración y persiste; un trabajador no puede', async () => {
    const val = await abrir('valeria')
    const config = { ...val.d.configuracion, feriados: [...val.d.configuracion.feriados, { fecha: `${hoy().slice(0, 4)}-12-30`, nombre: 'Feriado ficticio de prueba', origen: 'Empresa' as const }] }
    await val.r.guardarConfiguracion(ID.valeria, config)
    const nueva = (await abrir('valeria')).d.configuracion
    expect(nueva.feriados.some((f) => f.nombre === 'Feriado ficticio de prueba')).toBe(true)
    await expect((await abrir('luis')).r.guardarConfiguracion(ID.luis, config)).rejects.toThrow(/Recursos Humanos/)
  })
})

describe('5-6. Inducción gamificada con evidencias', () => {
  test('plantilla nueva, asignación, entrega con archivo y validación', async () => {
    const val = await abrir('valeria')
    const base = val.d.plantillas[0]
    const nueva = { ...structuredClone(base), id: 'plantilla-ficticia', nombre: 'Inducción ficticia fase 5', version: 1 }
    await val.r.guardarPlantilla(ID.valeria, nueva)
    const guardada = (await abrir('valeria')).d.plantillas.find((p) => p.nombre === 'Inducción ficticia fase 5')!
    expect(guardada).toBeTruthy()
    // Editar una plantilla existente crea una versión nueva.
    await (await abrir('valeria')).r.guardarPlantilla(ID.valeria, { ...guardada, descripcion: 'Descripción ficticia editada' })
    expect((await abrir('valeria')).d.plantillas.find((p) => p.id === guardada.id)?.descripcion).toBe('Descripción ficticia editada')

    // La ruta de inducción de Luis (datos ficticios) recibe una entrega con evidencia.
    const luis = await abrir('luis')
    const ruta = luis.d.inducciones[0]
    const tarea = ruta.etapas.flatMap((e) => e.tareas).find((t) => t.estado === 'Pendiente' && t.evidencia)
    expect(tarea).toBeTruthy()
    await luis.r.entregarTarea(ID.luis, ruta.id, tarea!.id, { nota: 'Entrega ficticia', archivo: pdf('evidencia-ficticia.pdf') })
    const t = (await abrir('luis')).d.inducciones[0].etapas.flatMap((e) => e.tareas).find((x) => x.id === tarea!.id)!
    expect(t.archivo?.almacen?.bucket).toBe('evidencias-induccion')
    expect(t.archivo?.almacen?.ruta.startsWith(`${ID.luis}/`)).toBe(true)
    // El supervisor da su conformidad con un archivo, que se guarda en la carpeta de Luis.
    await (await abrir('jose')).r.observarTarea(ID.jose, ruta.id, tarea!.id, { texto: 'Conformidad ficticia del supervisor', conformidad: true, archivo: pdf('conformidad-ficticia.pdf') })
    expect(registro.some((x) => x.nombre === 'subir:evidencias-induccion' && String(x.args).startsWith(`${ID.luis}/`) && x !== registro.find((y) => y.nombre === 'subir:evidencias-induccion'))).toBe(true)
    // RR. HH. la valida y queda guardado al volver a abrir.
    await (await abrir('valeria')).r.revisarTarea(ID.valeria, ruta.id, tarea!.id, true, '')
    expect((await abrir('luis')).d.inducciones[0].etapas.flatMap((e) => e.tareas).find((x) => x.id === tarea!.id)?.estado).toBe('Validada')
  })
})

describe('7. Evaluaciones de desempeño', () => {
  test('matriz: una activa no se edita; en borrador sí, y luego se activa con revisión', async () => {
    const val = await abrir('valeria')
    const activa = val.d.matrices.find((m) => m.estado === 'Activa')!
    await expect(val.r.guardarMatriz(ID.valeria, { ...activa, descripcion: 'Cambio ficticio' })).rejects.toThrow(/borrador/)
    const copia = { ...structuredClone(activa), id: 'matriz-ficticia', nombre: 'Matriz ficticia fase 5', estado: 'Borrador' as const }
    await val.r.guardarMatriz(ID.valeria, copia)
    const m = (await abrir('valeria')).d.matrices.find((x) => x.nombre === 'Matriz ficticia fase 5')!
    expect(m.estado).toBe('Borrador')
    await expect(val.r.cambiarEstadoMatriz(ID.valeria, m.id, 'Activa')).rejects.toThrow(/Confirma/)
    // Pasar la activa a borrador permite editarla; al reactivarla (con revisión) sube la versión.
    await val.r.cambiarEstadoMatriz(ID.valeria, activa.id, 'Borrador')
    await (await abrir('valeria')).r.guardarMatriz(ID.valeria, { ...activa, estado: 'Borrador', descripcion: 'Descripción ficticia editada' })
    expect((await abrir('valeria')).d.matrices.find((x) => x.id === activa.id)).toMatchObject({ estado: 'Borrador', descripcion: 'Descripción ficticia editada' })
    await (await abrir('valeria')).r.cambiarEstadoMatriz(ID.valeria, activa.id, 'Activa', true)
    expect((await abrir('valeria')).d.matrices.find((x) => x.id === activa.id)).toMatchObject({ estado: 'Activa', version: activa.version + 1 })
    // Un supervisor no puede cambiar el estado de una matriz (RLS: no se modifica ninguna fila).
    await expect((await abrir('jose')).r.cambiarEstadoMatriz(ID.jose, activa.id, 'Archivada')).rejects.toThrow(/No tienes permiso/)
  })

  test('objetivo con avance y evidencia; nadie define sus propios objetivos', async () => {
    const jose = await abrir('jose')
    await expect(jose.r.guardarObjetivo(ID.jose, { id: 'nuevo', titulo: 'Propio', descripcion: '', alcance: 'Empleado', empleadoId: ID.jose, cargo: null, departamento: null, unidad: '%', meta: 10, sentido: 'Mayor es mejor', limite: sumarDias(hoy(), 30), alcanzado: 0, avances: [], evidencias: [], creadoPor: ID.jose } as never)).rejects.toThrow(/tus propios objetivos/)
    await jose.r.guardarObjetivo(ID.jose, { id: 'nuevo', titulo: 'Objetivo ficticio fase 5', descripcion: 'Meta de prueba', alcance: 'Empleado', empleadoId: ID.luis, cargo: null, departamento: null, unidad: 'tickets', meta: 20, sentido: 'Mayor es mejor', limite: sumarDias(hoy(), 30), alcanzado: 0, avances: [], evidencias: [], creadoPor: ID.jose } as never)
    const o = (await abrir('luis')).d.objetivos.find((x) => x.titulo === 'Objetivo ficticio fase 5')!
    expect(o).toBeTruthy()
    await (await abrir('luis')).r.presentarEvidencia(ID.luis, o.id, pdf('avance-ficticio.pdf'), 'Evidencia ficticia')
    const conEvidencia = (await abrir('jose')).d.objetivos.find((x) => x.id === o.id)!
    expect(conEvidencia.evidencias.at(-1)?.archivo.almacen?.bucket).toBe('evidencias-desempeno')
  })

  test('evaluación: el evaluador guarda un borrador con evidencia y persiste', async () => {
    const jose = await abrir('jose')
    const ev = jose.d.evaluaciones.find((e) => e.evaluadorId === ID.jose && ['Pendiente', 'En progreso'].includes(e.estado) && e.matriz.indicadores.length)
    expect(ev).toBeTruthy()
    if (!ev) return
    const calificaciones = ev.matriz.indicadores.map((i, n) => ({ indicadorId: i.id, nota: 3, alcanzado: null, comentario: '', ...(n === 0 ? { archivo: pdf('evaluacion-ficticia.pdf') } : {}) }))
    await jose.r.guardarEvaluacion(ID.jose, ev.id, { calificaciones, fortalezas: 'Fortaleza ficticia', mejoras: '', observaciones: '' })
    const guardada = (await abrir('jose')).d.evaluaciones.find((e) => e.id === ev.id)!
    expect(guardada.fortalezas).toBe('Fortaleza ficticia')
    expect(guardada.calificaciones[0].archivo?.almacen?.ruta.startsWith(`${ev.empleadoId}/`)).toBe(true)
  })
})

describe('8. Bonos, reconocimientos y tasa BCV', () => {
  test('la tasa la registra RR. HH. con fuente; el monto definitivo lo calcula el servidor', async () => {
    const val = await abrir('valeria')
    await val.r.registrarTasa(ID.valeria, { fecha: hoy(), valor: 100, fuente: 'Valor ficticio de prueba' })
    const d = (await abrir('valeria')).d
    expect(d.tasas.some((t) => t.fecha === hoy())).toBe(true)

    // Busca un caso calculable con las mismas reglas del motor (datos ficticios).
    let caso: { planId: string; periodo: string; empleadoId: string } | null = null
    for (const plan of d.planes.filter((p) => p.estado === 'Activa')) {
      for (const per of periodosDe(plan).filter((x) => x.hasta < hoy())) {
        for (const e of d.empleados.filter((x) => x.id !== ID.valeria && planAplica(plan, x, per))) {
          if (d.bonos.some((b) => b.planId === plan.id && b.periodo.desde === per.desde && b.empleadoId === e.id && b.estado !== 'Anulado')) continue
          if (calcularBono(copiaPlan(plan), contextoDe(d, e, per, plan.id, hoy()), 'Definitivo').estado !== 'Pendiente de datos') { caso = { planId: plan.id, periodo: per.desde, empleadoId: e.id }; break }
        }
        if (caso) break
      }
      if (caso) break
    }
    expect(caso).not.toBeNull()
    const antes = d.bonos.length
    await val.r.calcularBonos(ID.valeria, caso!.planId, caso!.periodo, [caso!.empleadoId])
    expect(registro.at(-1)).toMatchObject({ tipo: 'funcion', nombre: 'motor-calculo', args: { accion: 'bonos' } })
    expect((await abrir('valeria')).d.bonos.length).toBe(antes + 1)
    // Repetir el cálculo se rechaza con un mensaje claro.
    await expect(val.r.calcularBonos(ID.valeria, caso!.planId, caso!.periodo, [caso!.empleadoId])).rejects.toThrow(/ya tiene un cálculo definitivo/)
    // Nadie calcula su propio bono, y un trabajador no puede usar el motor.
    await expect((await abrir('luis')).r.calcularBonos(ID.luis, caso!.planId, caso!.periodo, [caso!.empleadoId])).rejects.toThrow(/Recursos Humanos/)
  })

  test('reconocimiento con documento propuesto por el supervisor y aprobado por RR. HH.', async () => {
    const jose = await abrir('jose')
    const categoria = (await abrir('valeria')).d.configuracion.categoriasReconocimiento?.[0] ?? 'Trabajo en equipo'
    await jose.r.proponerReconocimiento(ID.jose, { empleadoId: ID.luis, categoria, titulo: 'Reconocimiento ficticio', motivo: 'Motivo ficticio suficientemente descriptivo', fecha: hoy(), evidencia: pdf('reconocimiento-ficticio.pdf') } as never)
    const x = (await abrir('valeria')).d.distinciones.find((y) => y.titulo === 'Reconocimiento ficticio')!
    expect(x.evidencia?.almacen?.bucket).toBe('documentos-reconocimientos')
    await (await abrir('valeria')).r.revisarReconocimiento(ID.valeria, x.id, true, '')
    expect((await abrir('luis')).d.distinciones.find((y) => y.id === x.id)?.estado).toBe('Validado')
  })
})

describe('9-11. Incidencias, compensación, historial y auditoría', () => {
  test('incidencia registrada por RR. HH.: la ve la persona afectada', async () => {
    const val = await abrir('valeria')
    await val.r.registrarIncidencia(ID.valeria, { empleadoId: ID.luis, tipo: 'Retardo', fecha: hoy(), descripcion: 'Incidencia ficticia de prueba' })
    const i = (await abrir('luis')).d.incidencias.find((x) => x.descripcion === 'Incidencia ficticia de prueba')
    expect(i).toBeTruthy()
  })

  test('salario del mes y estimación vacacional revisada: la calcula y congela el servidor', async () => {
    // Sin el salario del mes en curso no hay cálculo definitivo: RR. HH. lo registra (monto ficticio).
    const val = await abrir('valeria')
    for (const c of val.d.compensaciones.filter((x) => x.empleadoId !== ID.valeria && x.salarios.length))
      await val.r.registrarSalario(ID.valeria, c.empleadoId, hoy().slice(0, 7), 10_000, 'Dato ficticio de prueba')
    const d = (await abrir('valeria')).d
    expect(d.compensaciones.some((c) => c.salarios.some((x) => x.mes === hoy().slice(0, 7)))).toBe(true)
    const inicio = sumarDias(hoy(), 30)
    let entrada = null
    for (const e of d.empleados.filter((x) => x.id !== ID.valeria && x.activo)) {
      for (const periodo of [1, 2, 3]) {
        const prueba = { empleadoId: e.id, periodo, inicio, dias: 5, incluyeBono: true }
        const c = calcularVacaciones(prueba, { empleado: e, compensacion: d.compensaciones.find((x) => x.empleadoId === e.id), parametros: d.configuracion.vacaciones, calendario: calendarioDe(d.configuracion), tasas: d.tasas, hoy: hoy(), bonoYaIncluido: false })
        if (c.estado === 'Calculado') { entrada = prueba; break }
      }
      if (entrada) break
    }
    expect(entrada).not.toBeNull()
    if (!entrada) return
    await (await abrir('valeria')).r.guardarEstimacion(ID.valeria, entrada)
    expect((await abrir('valeria')).d.estimaciones.some((x) => x.entrada.empleadoId === entrada.empleadoId && x.estado === 'Revisada')).toBe(true)
  })

  test('sin sesión no se lee ni se escribe nada', async () => {
    const anon = crearRepositorioSupabase(clientePglite(db, 'anon'))
    await expect(anon.cargar(ID.luis)).rejects.toThrow()
    await expect(anon.registrarIncidencia(ID.valeria, { empleadoId: ID.luis, tipo: 'Retardo', fecha: hoy(), descripcion: 'No debe guardarse' })).rejects.toThrow()
  })

  test('todas las llamadas a funciones usan nombres y parámetros que existen en la base', () => {
    // El cliente simulado rechaza parámetros desconocidos (PGRST202), igual que PostgREST.
    expect(registro.filter((x) => x.tipo === 'rpc').length).toBeGreaterThan(20)
  })
})
