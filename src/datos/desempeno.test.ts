import { describe, expect, it } from 'vitest'
import { configSinFeriados } from '@/pruebas'
import type { Borrador, Datos, Evaluacion, Objetivo } from '@/tipos'
import { desdeHoy } from '@/utilidades/fechas'
import { crearDatosDemo } from './demo'
import type { Repositorio } from './repositorio'
import { crearRepositorioDemo } from './repositorioDemo'

const repo = (cambiar?: (d: Datos) => void) => {
  const d = { ...crearDatosDemo(), configuracion: configSinFeriados() }
  cambiar?.(d)
  return crearRepositorioDemo(d)
}
const ev = async (r: Repositorio, usuario: string, id: string) => (await r.cargar(usuario)).evaluaciones.find((e) => e.id === id)
const texto = 'Texto suficientemente largo para la prueba.'

/** Borrador completo para la matriz de una evaluación: nivel 4 o el valor objetivo. */
const completo = (e: Evaluacion): Borrador => ({
  calificaciones: e.matriz.indicadores.map((i) => ({ indicadorId: i.id, nota: i.tipo === 'Cualitativo' ? 4 : null, alcanzado: i.tipo === 'Cuantitativo' ? i.meta : null, comentario: '' })),
  fortalezas: texto, mejoras: texto, observaciones: '',
})

describe('evaluaciones: responsabilidad del evaluador', () => {
  it('solo el supervisor directo asignado evalúa; nadie se evalúa a sí mismo', async () => {
    const r = repo()
    const e = (await ev(r, 'e1', 'ev-m-e2'))!
    await r.guardarEvaluacion('e6', 'ev-m-e2', completo(e))
    expect((await ev(r, 'e6', 'ev-m-e2'))!.estado).toBe('En progreso')
    await expect(r.guardarEvaluacion('e10', 'ev-m-e2', completo(e))).rejects.toThrow(/supervisor directo asignado/)
    await expect(r.guardarEvaluacion('e1', 'ev-m-e2', completo(e))).rejects.toThrow(/supervisor directo asignado/)
    await expect(r.guardarEvaluacion('e2', 'ev-m-e2', completo(e))).rejects.toThrow(/sí mismo/)
    const camila = (await ev(r, 'e1', 'ev-m-e3'))!
    await expect(r.enviarEvaluacion('e6', 'ev-m-e3', completo(camila))).rejects.toThrow(/supervisor directo asignado/)
  })

  it('si cambia el supervisor, el anterior deja de evaluar hasta que RR. HH. reasigna', async () => {
    const r = repo()
    const luis = (await r.cargar('e1')).empleados.find((e) => e.id === 'e2')!
    await r.guardarEmpleado('e1', 'e2', { ...luis, supervisorId: 'e10' })
    const e = (await ev(r, 'e1', 'ev-m-e2'))!
    await expect(r.guardarEvaluacion('e6', 'ev-m-e2', completo(e))).rejects.toThrow(/supervisor directo asignado/)
    await expect(r.reasignarEvaluador('e6', 'ev-m-e2')).rejects.toThrow(/Recursos Humanos/)
    await r.reasignarEvaluador('e1', 'ev-m-e2')
    await r.guardarEvaluacion('e10', 'ev-m-e2', completo(e))
    expect((await ev(r, 'e1', 'ev-m-e2'))!.historial.map((h) => h.accion)).toContain('Evaluador reasignado')
  })
})

describe('evaluaciones: envío y cálculo', () => {
  it('no envía evaluaciones incompletas', async () => {
    const r = repo()
    const e = (await ev(r, 'e1', 'ev-m-e2'))!
    const incompleto = completo(e)
    incompleto.calificaciones[1].alcanzado = null
    await expect(r.enviarEvaluacion('e6', 'ev-m-e2', incompleto)).rejects.toThrow(/Completa: Tiempo medio de respuesta/)
    await expect(r.enviarEvaluacion('e6', 'ev-m-e2', { ...completo(e), fortalezas: '' })).rejects.toThrow(/fortalezas/)
    await expect(r.guardarEvaluacion('e6', 'ev-m-e2', { ...completo(e), calificaciones: [{ ...completo(e).calificaciones[2], nota: 9 }] })).rejects.toThrow(/1 a 5/)
  })

  it('el resultado lo calcula el sistema: no se puede enviar un resultado manipulado', async () => {
    const r = repo()
    const e = (await ev(r, 'e1', 'ev-m-e2'))!
    const trampa = { ...completo(e), resultado: { puntuacion: 100, categoria: 'Sobresaliente', detalle: [] } } as Borrador
    await r.enviarEvaluacion('e6', 'ev-m-e2', trampa)
    const enviada = (await ev(r, 'e1', 'ev-m-e2'))!
    // Metas cumplidas (100) en los cuantitativos y nivel 4 (80) en los cualitativos: 30 + 20 + 20 + 12 + 8.
    expect(enviada.resultado).toMatchObject({ puntuacion: 90, categoria: 'Sobresaliente' })
    expect(enviada.estado).toBe('Enviada')
    await expect(r.guardarEvaluacion('e6', 'ev-m-e2', completo(e))).rejects.toThrow(/ya fue enviada/)
  })
})

describe('evaluaciones: validación de RR. HH.', () => {
  it('solo RR. HH. valida; devolver exige observación y conserva el envío original', async () => {
    const r = repo()
    await expect(r.revisarEvaluacion('e10', 'ev-m-e3', true, '')).rejects.toThrow(/Recursos Humanos/)
    await expect(r.revisarEvaluacion('e1', 'ev-m-e3', false, 'corta')).rejects.toThrow(/al menos 10/)
    await r.revisarEvaluacion('e1', 'ev-m-e3', false, 'Falta evidencia de los clientes nuevos.')
    const devuelta = (await ev(r, 'e10', 'ev-m-e3'))!
    expect(devuelta.estado).toBe('Devuelta')
    const original = structuredClone(devuelta.envios[0])
    const corregido = completo(devuelta)
    await r.enviarEvaluacion('e10', 'ev-m-e3', corregido)
    await r.revisarEvaluacion('e1', 'ev-m-e3', true, '')
    const final = (await ev(r, 'e1', 'ev-m-e3'))!
    expect(final).toMatchObject({ estado: 'Validada', validadaPor: 'e1', evaluadorId: 'e10' })
    expect(final.envios).toHaveLength(2)
    expect(final.envios[0]).toEqual(original)
    expect(final.historial.map((h) => h.accion).slice(-3)).toEqual(['Evaluación devuelta', 'Evaluación reenviada a RR. HH.', 'Evaluación validada'])
  })

  it('nadie valida ni cierra su propia evaluación', async () => {
    const r = repo((d) => {
      const base = d.evaluaciones.find((e) => e.id === 'ev-m-e3')!
      d.evaluaciones.push({ ...structuredClone(base), id: 'ev-e1', empleadoId: 'e1', evaluadorId: 'e6' })
    })
    await expect(r.revisarEvaluacion('e1', 'ev-e1', true, '')).rejects.toThrow(/propia evaluación/)
    await expect(r.cerrarEvaluacion('e1', 'ev-e1')).rejects.toThrow(/propia evaluación/)
  })

  it('registra cuando la misma persona evalúa y valida', async () => {
    const r = repo()
    const e = (await ev(r, 'e1', 'ev-m-e7'))!
    await r.enviarEvaluacion('e1', 'ev-m-e7', completo(e))
    await r.revisarEvaluacion('e1', 'ev-m-e7', true, '')
    expect((await ev(r, 'e1', 'ev-m-e7'))!.historial.at(-1)).toMatchObject({ accion: 'Evaluación validada', detalle: 'La misma persona evaluó y validó.' })
  })

  it('cierra y congela; el ciclo solo se cierra sin evaluaciones pendientes', async () => {
    const r = repo()
    await expect(r.cerrarEvaluacion('e1', 'ev-m-e3')).rejects.toThrow(/validadas/)
    await r.cerrarEvaluacion('e1', 'ev-t-e4')
    expect((await ev(r, 'e1', 'ev-t-e4'))!.estado).toBe('Cerrada')
    await expect(r.cerrarCiclo('e1', 'c-mes')).rejects.toThrow(/sin validar/)
    await r.cerrarCiclo('e1', 'c-trimestre')
    const d = await r.cargar('e1')
    expect(d.ciclos.find((c) => c.id === 'c-trimestre')!.estado).toBe('Cerrado')
    expect(d.evaluaciones.filter((e) => e.cicloId === 'c-trimestre').every((e) => e.estado === 'Cerrada')).toBe(true)
    await expect(r.revisarEvaluacion('e1', 'ev-t-e6', false, 'Intento de devolver tras el cierre')).rejects.toThrow(/ciclo está cerrado/)
  })
})

describe('evaluaciones: asignación y matrices', () => {
  it('asigna sin duplicados, de forma completa o nada, con la matriz sugerida', async () => {
    const r = repo()
    await r.guardarCiclo('e1', { nombre: 'Primer semestre', periodicidad: 'Semestral', inicio: '2027-01-01', cierre: '2027-06-30' })
    const ciclo = (await r.cargar('e1')).ciclos.find((c) => c.nombre === 'Primer semestre')!
    await expect(r.asignarEvaluaciones('e6', ciclo.id, ['e2'], null)).rejects.toThrow(/Recursos Humanos/)
    await expect(r.asignarEvaluaciones('e1', ciclo.id, ['e2', 'e1'], null)).rejects.toThrow(/ti misma/)
    expect((await r.cargar('e1')).evaluaciones.filter((e) => e.cicloId === ciclo.id)).toHaveLength(0)
    await expect(r.asignarEvaluaciones('e1', ciclo.id, ['e2'], 'm-tec-2025')).rejects.toThrow(/activas/)
    await r.asignarEvaluaciones('e1', ciclo.id, ['e2', 'e3', 'e2'], null)
    const nuevas = (await r.cargar('e1')).evaluaciones.filter((e) => e.cicloId === ciclo.id)
    expect(nuevas.map((e) => [e.empleadoId, e.matriz.id, e.evaluadorId])).toEqual([['e2', 'm-tec', 'e6'], ['e3', 'm-com', 'e10']])
    await expect(r.asignarEvaluaciones('e1', ciclo.id, ['e2'], null)).rejects.toThrow(/ya tiene una evaluación en este ciclo/)
  })

  it('las evaluaciones conservan su copia aunque la matriz cambie', async () => {
    const r = repo()
    const m = (await r.cargar('e1')).matrices.find((x) => x.id === 'm-tec')!
    await r.guardarMatriz('e1', { ...m, indicadores: m.indicadores.map((i, k) => (k === 0 ? { ...i, nombre: 'Tickets cerrados', peso: 20 } : k === 1 ? { ...i, peso: 30 } : i)) })
    const d = await r.cargar('e1')
    expect(d.matrices.find((x) => x.id === 'm-tec')).toMatchObject({ version: 2 })
    expect(d.evaluaciones.find((e) => e.id === 'ev-t-e11')!.matriz.indicadores[0]).toMatchObject({ nombre: 'Tickets resueltos', peso: 30 })
  })

  it('solo RR. HH. gestiona matrices; activar exige 100 % y lo archivado no se edita', async () => {
    const r = repo()
    const d = await r.cargar('e1')
    const lider = d.matrices.find((x) => x.id === 'm-lider')!
    await expect(r.guardarMatriz('e6', lider)).rejects.toThrow(/Recursos Humanos/)
    await expect(r.cambiarEstadoMatriz('e1', 'm-lider', 'Activa')).rejects.toThrow(/Confirma que revisaste/)
    await expect(r.cambiarEstadoMatriz('e1', 'm-lider', 'Activa', true)).rejects.toThrow(/No se puede activar: Las ponderaciones/)
    await r.guardarMatriz('e1', { ...lider, indicadores: lider.indicadores.map((i, k) => (k === 0 ? { ...i, peso: 50 } : i)) })
    await r.cambiarEstadoMatriz('e1', 'm-lider', 'Activa', true)
    await r.cambiarEstadoMatriz('e1', 'm-lider', 'Archivada')
    await expect(r.guardarMatriz('e1', { ...lider, estado: 'Archivada' })).rejects.toThrow(/archivada no se edita/)
    await r.guardarMatriz('e1', { ...lider, id: '', nombre: 'Liderazgo (copia)', estado: 'Borrador' })
    expect((await r.cargar('e1')).matrices.filter((x) => x.nombre === 'Liderazgo (copia)')).toHaveLength(1)
  })

  it('no admite ciclos inválidos ni solapados de la misma periodicidad', async () => {
    const r = repo()
    const mes = (await r.cargar('e1')).ciclos.find((c) => c.id === 'c-mes')!
    await expect(r.guardarCiclo('e1', { nombre: 'Otro mensual', periodicidad: 'Mensual', inicio: mes.inicio, cierre: mes.cierre })).rejects.toThrow(/Se solapa/)
    await expect(r.guardarCiclo('e1', { nombre: 'Anual', periodicidad: 'Anual', inicio: '2027-01-01', cierre: '2027-02-01' })).rejects.toThrow(/anual/)
  })
})

describe('objetivos', () => {
  const nuevo = (o: Partial<Objetivo>): Objetivo => ({
    id: '', titulo: 'Documentar 10 soluciones', descripcion: '', alcance: 'Empleado', empleadoId: 'e2', cargo: null, departamento: null,
    unidad: 'artículos', meta: 10, sentido: 'Mayor es mejor', alcanzado: 0, limite: desdeHoy(30), creadoPor: '', avances: [], evidencias: [], ...o,
  })

  it('el supervisor define y mide objetivos solo de su equipo; el alcanzado inicial es 0', async () => {
    const r = repo()
    await r.guardarObjetivo('e6', nuevo({ alcanzado: 50 }))
    const creado = (await r.cargar('e2')).objetivos.find((o) => o.titulo === 'Documentar 10 soluciones')!
    expect(creado).toMatchObject({ alcanzado: 0, creadoPor: 'e6' })
    await expect(r.guardarObjetivo('e6', nuevo({ empleadoId: 'e3' }))).rejects.toThrow(/supervisor directo/)
    await expect(r.guardarObjetivo('e6', nuevo({ alcance: 'Departamento', empleadoId: null, departamento: 'Tecnología' }))).rejects.toThrow(/supervisor directo/)
    await expect(r.guardarObjetivo('e6', nuevo({ empleadoId: 'e6' }))).rejects.toThrow(/supervisor directo|propios/)
    await r.registrarAvance('e6', creado.id, 4, 'Cuatro artículos publicados.')
    await r.guardarObjetivo('e6', { ...creado, titulo: 'Documentar 10 soluciones técnicas', alcanzado: 10 })
    const editado = (await r.cargar('e2')).objetivos.find((o) => o.id === creado.id)!
    expect(editado).toMatchObject({ titulo: 'Documentar 10 soluciones técnicas', alcanzado: 4 })
    expect(editado.avances).toHaveLength(1)
  })

  it('ni siquiera RR. HH. registra avances de sus propios objetivos', async () => {
    const r = repo((d) => { d.objetivos.push({ ...d.objetivos[0], id: 'o-propio', empleadoId: 'e1' }) })
    await expect(r.registrarAvance('e1', 'o-propio', 40, 'Mi propio avance')).rejects.toThrow(/supervisor directo o RR. HH./)
    await expect(r.guardarObjetivo('e1', { ...nuevo({}), empleadoId: 'e1' })).rejects.toThrow(/propios/)
  })

  it('el trabajador no puede cambiar su resultado, pero sí presentar evidencia', async () => {
    const r = repo()
    await expect(r.registrarAvance('e2', 'o1', 40, 'Ya terminé todo')).rejects.toThrow(/supervisor directo o RR. HH./)
    await expect(r.registrarAvance('e10', 'o1', 40, 'Avance ajeno')).rejects.toThrow(/supervisor directo o RR. HH./)
    await expect(r.registrarAvance('e6', 'o4', 99, 'Objetivo del departamento')).rejects.toThrow(/supervisor directo o RR. HH./)
    await r.registrarAvance('e1', 'o4', 99.8, 'Medición mensual de disponibilidad.')
    await expect(r.presentarEvidencia('e2', 'o4', { nombre: 'x.pdf', tamano: 10, tipo: 'application/pdf' }, '')).rejects.toThrow(/individuales/)
    await expect(r.presentarEvidencia('e3', 'o1', { nombre: 'x.pdf', tamano: 10, tipo: 'application/pdf' }, '')).rejects.toThrow(/individuales/)
    await expect(r.presentarEvidencia('e2', 'o1', { nombre: 'x.exe', tamano: 10, tipo: 'application/x-msdownload' }, '')).rejects.toThrow(/Formato/)
    await r.presentarEvidencia('e2', 'o1', { nombre: 'reporte.pdf', tamano: 2048, tipo: 'application/pdf' }, 'Reporte semanal')
    const o1 = (await r.cargar('e2')).objetivos.find((o) => o.id === 'o1')!
    expect(o1.alcanzado).toBe(18)
    expect(o1.evidencias[0]).toMatchObject({ actorId: 'e2', nota: 'Reporte semanal' })
  })
})

describe('desempeño: privacidad', () => {
  it('el trabajador solo ve sus objetivos y el estado de su evaluación', async () => {
    const d = await repo().cargar('e2')
    expect(d.objetivos.map((o) => o.id).sort()).toEqual(['o1', 'o2', 'o3', 'o4'])
    expect(d.evaluaciones.map((e) => e.id)).toEqual(['ev-m-e2'])
    expect(d.matrices).toEqual([])
  })

  it('la persona evaluada no ve borradores ni devoluciones hasta la validación', async () => {
    const r = repo()
    const jose = await r.cargar('e6')
    const propia = jose.evaluaciones.find((e) => e.id === 'ev-m-e6')!
    expect(propia).toMatchObject({ estado: 'Pendiente', calificaciones: [], resultado: null })
    expect(jose.evaluaciones.find((e) => e.id === 'ev-t-e6')!.resultado).not.toBeNull()
    const mariana = await r.cargar('e5')
    const devuelta = mariana.evaluaciones.find((e) => e.id === 'ev-m-e5')!
    expect(devuelta.calificaciones).toEqual([])
    expect(JSON.stringify(devuelta)).not.toMatch(/justificación/)
  })

  it('el supervisor ve las evaluaciones de su equipo directo y nada más', async () => {
    const d = await repo().cargar('e6')
    expect(d.evaluaciones.map((e) => e.empleadoId).sort()).toEqual(['e11', 'e11', 'e2', 'e6', 'e6'])
    expect(d.evaluaciones.find((e) => e.id === 'ev-m-e11')!.calificaciones.length).toBeGreaterThan(0)
    expect(d.objetivos.some((o) => o.empleadoId === 'e3')).toBe(false)
    expect(d.matrices).toEqual([])
  })

  it('la persona evaluada presenta observaciones y RR. HH. responde una vez', async () => {
    const r = repo()
    await expect(r.observarEvaluacion('e6', 'ev-m-e6', 'Aún no está validada mi evaluación')).rejects.toThrow(/cuando RR. HH. valide/)
    await expect(r.observarEvaluacion('e2', 'ev-t-e6', 'No es mi evaluación, no debería poder')).rejects.toThrow(/persona evaluada/)
    await r.observarEvaluacion('e6', 'ev-t-e6', 'Solicito revisar el indicador de documentación.')
    await expect(r.responderObservacion('e6', 'ev-t-e6', 0, 'Respuesta')).rejects.toThrow(/Recursos Humanos/)
    await r.responderObservacion('e1', 'ev-t-e6', 0, 'Revisado con tu supervisor; se mantiene.')
    await expect(r.responderObservacion('e1', 'ev-t-e6', 0, 'Otra respuesta')).rejects.toThrow(/ya fue respondida/)
    expect((await ev(r, 'e6', 'ev-t-e6'))!.observacionesTrabajador[0].respuesta?.texto).toMatch(/se mantiene/)
  })
})

describe('configuración de desempeño e inducción', () => {
  it('valida categorías, umbral de bonos y correcciones de Onboarding Estrella', async () => {
    const r = repo()
    const c = (await r.cargar('e1')).configuracion
    await expect(r.guardarConfiguracion('e1', { ...c, desempeno: { ...c.desempeno, umbralBono: 120 } })).rejects.toThrow(/bonos/)
    await expect(r.guardarConfiguracion('e1', { ...c, desempeno: { ...c.desempeno, categorias: [{ nombre: 'Alto', minimo: 50 }, { nombre: 'Medio', minimo: 20 }] } })).rejects.toThrow(/empezar en 0/)
    await expect(r.guardarConfiguracion('e1', { ...c, induccion: { maxCorrecciones: -1 } })).rejects.toThrow(/Onboarding Estrella/)
    await r.guardarConfiguracion('e1', { ...c, desempeno: { categorias: [{ nombre: 'Alto', minimo: 70 }, { nombre: 'Bajo', minimo: 0 }], umbralBono: 80 }, induccion: { maxCorrecciones: 0 } })
    expect((await r.cargar('e2')).configuracion).toMatchObject({ desempeno: { umbralBono: 80 }, induccion: { maxCorrecciones: 0 } })
  })
})
