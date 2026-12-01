import { describe, expect, it } from 'vitest'
import type { Empleado, Reconocimiento, RutaInduccion } from '@/tipos'
import { sumarDias } from '@/utilidades/fechas'
import {
  completoATiempo, crearRuta, cumpleCalidad, diasSolapados, estadoEtapa, faltaConformidad, finRuta, indicadoresInduccion,
  limiteEtapa, plantillasIniciales, plantillaSugerida, posicionHoy, posicionPersonaje, reconocimientosNuevos, resumenRuta,
  transicionTarea, validarPlantilla,
} from './induccion'

const INICIO = '2026-03-02'
const [general] = plantillasIniciales(INICIO)
const nueva = (id = 'r1', empleadoId = 'e2', inicio = INICIO) => crearRuta(id, general, empleadoId, inicio)
const momento = (r: RutaInduccion, dia: number) => `${sumarDias(r.inicio, dia - 1)}T12:00:00`

/** Entrega y valida todas las tareas. `retraso` suma días a la entrega de cada etapa respecto de su plazo. */
function completar(r: RutaInduccion, { retraso = 0, correcciones = 0, adelanto = 0 } = {}) {
  r.etapas.forEach((e) => e.tareas.forEach((t) => {
    Object.assign(t, { estado: 'Validada', entregadaEn: momento(r, e.dia + retraso - adelanto), validadaEn: momento(r, e.dia + 5), validadaPor: 'e1' })
  }))
  r.etapas[0].tareas[0].correcciones = correcciones
  return r
}
const rec = (n: ReturnType<typeof reconocimientosNuevos>[number], i: number): Reconocimiento => ({ ...n, id: `x${i}`, fecha: '2026-04-01T00:00:00Z', bono: 'Pendiente de la fase 2F' })

describe('plantillas de inducción', () => {
  it('trae las seis etapas pedidas con toda su información', () => {
    expect(general.etapas.map((e) => [e.dia, e.nombre])).toEqual([
      [1, 'Bienvenida'], [3, 'Documentación'], [7, 'Seguridad laboral'],
      [15, 'Capacitación para el cargo'], [21, 'Integración con el equipo'], [30, 'Evaluación final'],
    ])
    for (const e of general.etapas) {
      expect(e.objetivo && e.explicacion && e.instrucciones && e.revisor).toBeTruthy()
      expect(e.criterios.length).toBeGreaterThan(0)
      expect(e.tareas.length).toBeGreaterThan(0)
    }
    expect(general.etapas[1].tareas.every((t) => t.restringida && t.evidencia)).toBe(true)
    for (const p of plantillasIniciales(INICIO)) expect(validarPlantilla(p)).toEqual([])
  })

  it('rechaza días fuera de orden o de rango, y etapas incompletas', () => {
    const p = structuredClone(general)
    p.etapas[2].dia = 3
    p.etapas[5].dia = 31
    p.etapas[0].criterios = ['  ']
    p.etapas[1].tareas = []
    const errores = validarPlantilla(p).join(' ')
    expect(errores).toMatch(/Etapa 3: el día debe ser posterior/)
    expect(errores).toMatch(/Etapa 6: el día debe estar entre 1 y 30/)
    expect(errores).toMatch(/Etapa 1: agrega al menos un criterio/)
    expect(errores).toMatch(/Etapa 2: agrega al menos una tarea/)
    expect(validarPlantilla({ ...general, etapas: [] })).toContain('La plantilla debe tener entre 1 y 10 etapas.')
  })

  it('sugiere la plantilla más específica para la persona', () => {
    const todas = plantillasIniciales(INICIO)
    expect(plantillaSugerida({ departamento: 'Tecnología', cargo: 'Analista' }, todas)?.id).toBe('p-tecnologia')
    expect(plantillaSugerida({ departamento: 'Finanzas', cargo: 'Contador' }, todas)?.id).toBe('p-general')
    const conCargo = [...todas, { ...todas[1], id: 'p-dev', cargo: 'Desarrolladora web' }]
    expect(plantillaSugerida({ departamento: 'Tecnología', cargo: 'desarrolladora web' }, conCargo)?.id).toBe('p-dev')
  })
})

describe('rutas y plazos', () => {
  it('copia la plantilla: cambiarla después no altera la ruta en curso', () => {
    const p = structuredClone(general)
    const r = crearRuta('r', p, 'e2', INICIO)
    p.etapas[0].nombre = 'Otro nombre'
    p.etapas[0].tareas[0].titulo = 'Otra tarea'
    expect(r.etapas[0].nombre).toBe('Bienvenida')
    expect(r.etapas[0].tareas[0].titulo).toBe('Asistir a la sesión de bienvenida')
    expect(r.cohorte).toBe('2026-03')
  })

  it('calcula las fechas límite por día y las desplaza con las extensiones', () => {
    const r = nueva()
    expect(limiteEtapa(r, r.etapas[0])).toBe(INICIO)
    expect(limiteEtapa(r, r.etapas[2])).toBe('2026-03-08')
    expect(finRuta(r)).toBe('2026-03-31')
    r.extensiones.push({ fecha: '', actorId: 'e1', dias: 4, atribuible: 'Recursos Humanos', motivo: 'Demora de RR. HH.' })
    expect(limiteEtapa(r, r.etapas[2])).toBe('2026-03-12')
    expect(finRuta(r)).toBe('2026-04-04')
  })

  it('informa día, tiempo restante, pendientes y vencidas', () => {
    const r = nueva()
    const s = resumenRuta(r, '2026-03-11')
    expect(s).toMatchObject({ dia: 10, diasRestantes: 20, fin: '2026-03-31', estado: 'En curso', progreso: 0 })
    expect(s.vencidas).toBe(r.etapas.slice(0, 3).reduce((n, e) => n + e.tareas.length, 0))
    expect(resumenRuta(r, '2026-03-01').estado).toBe('Por iniciar')
    expect(resumenRuta(r, '2026-04-05').estado).toBe('Vencida')
  })
})

describe('doble validación', () => {
  it('sigue el ciclo Pendiente → Realizada → Validada o Corrección → Realizada', () => {
    expect(transicionTarea('Pendiente', 'entregar')).toBe('Realizada')
    expect(transicionTarea('Realizada', 'validar')).toBe('Validada')
    expect(transicionTarea('Realizada', 'rechazar')).toBe('Corrección')
    expect(transicionTarea('Corrección', 'entregar')).toBe('Realizada')
    expect(transicionTarea('Pendiente', 'validar')).toBeNull()
    expect(transicionTarea('Validada', 'entregar')).toBeNull()
    expect(transicionTarea('Validada', 'rechazar')).toBeNull()
  })

  it('el progreso solo aumenta cuando RR. HH. valida, no cuando el trabajador marca', () => {
    const r = nueva()
    const t = r.etapas[0].tareas[0]
    Object.assign(t, { estado: 'Realizada', entregadaEn: momento(r, 1) })
    expect(resumenRuta(r, INICIO)).toMatchObject({ progreso: 0, porValidar: 1 })
    t.estado = 'Validada'
    const total = r.etapas.reduce((n, e) => n + e.tareas.length, 0)
    expect(resumenRuta(r, INICIO)).toMatchObject({ progreso: Math.round(100 / total), validadas: 1, porValidar: 0 })
  })

  it('distingue los estados de cada etapa', () => {
    const r = nueva()
    const [a, b, c] = r.etapas[0].tareas
    expect(estadoEtapa(r, r.etapas[0], INICIO)).toBe('Pendiente')
    Object.assign(a, { estado: 'Realizada', entregadaEn: momento(r, 1) })
    expect(estadoEtapa(r, r.etapas[0], INICIO)).toBe('En curso')
    Object.assign(b, { estado: 'Corrección' })
    expect(estadoEtapa(r, r.etapas[0], INICIO)).toBe('Corrección')
    expect(estadoEtapa(r, r.etapas[0], '2026-03-03')).toBe('Vencida')
    Object.assign(b, { estado: 'Realizada' }); Object.assign(c, { estado: 'Realizada' })
    expect(estadoEtapa(r, r.etapas[0], '2026-03-05')).toBe('Por validar')
    for (const t of r.etapas[0].tareas) t.estado = 'Validada'
    expect(estadoEtapa(r, r.etapas[0], '2026-03-05')).toBe('Completada')
  })

  it('exige la conformidad del supervisor solo en las etapas que la piden', () => {
    const r = nueva()
    const sup = { id: 'e6', activo: true } as Empleado
    const seguridad = r.etapas[2]
    const t = seguridad.tareas[1]
    expect(faltaConformidad(r.etapas[0], r.etapas[0].tareas[0], sup, 'e1')).toBe(false)
    expect(faltaConformidad(seguridad, t, sup, 'e1')).toBe(true)
    expect(faltaConformidad(seguridad, t, { ...sup, activo: false }, 'e1')).toBe(false)
    expect(faltaConformidad(seguridad, t, sup, 'e6')).toBe(false)
    t.observaciones.push({ fecha: '', actorId: 'e6', texto: 'Sin conformidad', conformidad: false })
    expect(faltaConformidad(seguridad, t, sup, 'e1')).toBe(true)
    t.observaciones.push({ fecha: '', actorId: 'e6', texto: 'Cumplida', conformidad: true })
    expect(faltaConformidad(seguridad, t, sup, 'e1')).toBe(false)
  })
})

describe('plazos justos', () => {
  it('juzga la entrega del trabajador, no la demora de RR. HH. al validar', () => {
    const r = completar(nueva())
    r.etapas.forEach((e) => e.tareas.forEach((t) => { t.validadaEn = momento(r, 40) }))
    expect(completoATiempo(r)).toBe(true)
  })

  it('una entrega tardía deja de serlo con una extensión justificada', () => {
    const r = completar(nueva(), { retraso: 2 })
    expect(completoATiempo(r)).toBe(false)
    r.extensiones.push({ fecha: '', actorId: 'e1', dias: 2, atribuible: 'Ausencia protegida', motivo: 'Ausencia protegida aprobada.' })
    expect(completoATiempo(r)).toBe(true)
  })

  it('calcula los días de una ausencia que caen dentro del recorrido', () => {
    const r = nueva()
    expect(diasSolapados(r, '2026-03-10', '2026-03-12')).toBe(3)
    expect(diasSolapados(r, '2026-02-25', '2026-03-03')).toBe(2)
    expect(diasSolapados(r, '2026-04-02', '2026-04-05')).toBe(0)
  })
})

describe('reconocimientos', () => {
  it('otorga los tres a la primera persona que completa a tiempo y sin correcciones', () => {
    const tipos = reconocimientosNuevos([completar(nueva())], []).map((x) => x.tipo).sort()
    expect(tipos).toEqual(['Campeón de inducción', 'Inducción completada', 'Onboarding Estrella'])
  })

  it('no duplica: lo ya registrado, incluso anulado, no se vuelve a otorgar', () => {
    const rutas = [completar(nueva())]
    const primeros = reconocimientosNuevos(rutas, []).map(rec)
    expect(reconocimientosNuevos(rutas, primeros)).toEqual([])
    const anulados = primeros.map((x) => ({ ...x, anulado: { fecha: '', actorId: 'e1', motivo: 'Prueba de anulación' } }))
    expect(reconocimientosNuevos(rutas, anulados)).toEqual([])
  })

  it('solo hay un Campeón por cohorte', () => {
    const primero = completar(nueva('r1', 'e2'), { adelanto: 0 })
    const segundo = completar(nueva('r2', 'e3'))
    segundo.etapas.forEach((e) => e.tareas.forEach((t) => { t.entregadaEn = `${t.entregadaEn!.slice(0, 10)}T18:00:00` }))
    const n = reconocimientosNuevos([primero, segundo], [])
    expect(n.filter((x) => x.tipo === 'Campeón de inducción').map((x) => x.rutaId)).toEqual(['r1'])
    expect(n.filter((x) => x.tipo === 'Onboarding Estrella')).toHaveLength(2)
    // Quien termina después, en la misma cohorte, ya no recibe el título aunque lo haga a tiempo.
    const despues = reconocimientosNuevos([primero, segundo], n.map(rec))
    expect(despues).toEqual([])
    const tardio = completar(nueva('r4', 'e8'))
    expect(reconocimientosNuevos([tardio], n.map(rec)).map((x) => x.tipo)).not.toContain('Campeón de inducción')
    const otraCohorte = completar(nueva('r3', 'e7', '2026-04-06'))
    expect(reconocimientosNuevos([otraCohorte], n.map(rec)).map((x) => x.tipo)).toContain('Campeón de inducción')
  })

  it('el Campeón espera a quien entregó todo antes y aún no está validado', () => {
    const validada = completar(nueva('r1', 'e2'))
    const antes = completar(nueva('r2', 'e3'), { adelanto: 0 })
    antes.etapas.forEach((e) => e.tareas.forEach((t) => { t.entregadaEn = `${t.entregadaEn!.slice(0, 10)}T08:00:00` }))
    antes.etapas[5].tareas[0].estado = 'Realizada'
    expect(reconocimientosNuevos([validada, antes], []).some((x) => x.tipo === 'Campeón de inducción')).toBe(false)
    antes.etapas[5].tareas[0].estado = 'Validada'
    const campeon = reconocimientosNuevos([validada, antes], []).find((x) => x.tipo === 'Campeón de inducción')
    expect(campeon?.rutaId).toBe('r2')
  })

  it('si termina tarde o con más de una corrección, solo registra la inducción completada', () => {
    expect(reconocimientosNuevos([completar(nueva(), { retraso: 1 })], []).map((x) => x.tipo)).toEqual(['Inducción completada'])
    const conCorrecciones = completar(nueva(), { correcciones: 2 })
    expect(cumpleCalidad(conCorrecciones)).toBe(false)
    expect(reconocimientosNuevos([conCorrecciones], []).map((x) => x.tipo)).toEqual(['Inducción completada', 'Campeón de inducción'])
    expect(cumpleCalidad(completar(nueva(), { correcciones: 1 }))).toBe(true)
  })

  it('el máximo de correcciones de Onboarding Estrella es configurable', () => {
    const una = completar(nueva(), { correcciones: 1 })
    expect(reconocimientosNuevos([una], [], 0).map((x) => x.tipo)).not.toContain('Onboarding Estrella')
    expect(reconocimientosNuevos([una], [], 1).map((x) => x.tipo)).toContain('Onboarding Estrella')
    const tres = completar(nueva(), { correcciones: 3 })
    expect(cumpleCalidad(tres, 3)).toBe(true)
    expect(reconocimientosNuevos([tres], [], 3).find((x) => x.tipo === 'Onboarding Estrella')?.detalle).toMatch(/3 correcciones \(máximo permitido: 3\)/)
  })

  it('una ruta incompleta no recibe reconocimientos', () => {
    const r = completar(nueva())
    r.etapas[5].tareas[2].estado = 'Realizada'
    expect(reconocimientosNuevos([r], [])).toEqual([])
  })
})

describe('pista e indicadores', () => {
  it('el personaje avanza solo al completar una etapa; la carrera muestra el avance parcial', () => {
    const r = nueva()
    expect(posicionPersonaje(r)).toBe(0)
    r.etapas[0].tareas[0].estado = 'Validada'
    expect(posicionPersonaje(r)).toBe(0)
    expect(posicionPersonaje(r, true)).toBeCloseTo(100 / 6 / 3)
    for (const t of r.etapas[0].tareas) t.estado = 'Validada'
    expect(posicionPersonaje(r)).toBeCloseTo(100 / 6)
    for (const t of r.etapas[2].tareas) t.estado = 'Validada'
    expect(posicionPersonaje(r)).toBeCloseTo(100 / 6)
    expect(posicionPersonaje(completar(nueva()))).toBe(100)
  })

  it('sitúa el día de hoy entre las estaciones', () => {
    const r = nueva()
    expect(posicionHoy(r, 0)).toBe(0)
    expect(posicionHoy(r, 1)).toBeCloseTo(100 / 6)
    expect(posicionHoy(r, 2)).toBeCloseTo((1.5 / 6) * 100)
    expect(posicionHoy(r, 30)).toBe(100)
  })

  it('mide el cumplimiento de plazos sobre las entregas', () => {
    const atrasada = completar(nueva('r1'), { retraso: 1 })
    const ind = indicadoresInduccion([completar(nueva('r2')), atrasada], '2026-04-15')
    expect(ind).toMatchObject({ completadas: 2, enCurso: 0, cumplimiento: 50, porValidar: 0, vencidas: 0 })
  })
})
