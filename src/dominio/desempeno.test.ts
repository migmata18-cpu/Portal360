import { describe, expect, it } from 'vitest'
import { crearDatosDemo } from '@/datos/demo'
import { ciclosDemo, matricesDemo } from '@/datos/desempenoDemo'
import type { Borrador, Calificacion, CopiaMatriz, Matriz, Objetivo } from '@/tipos'
import { CATEGORIAS_PREDETERMINADAS, crearConfiguracion } from './configuracion'
import {
  aplicaA, calcular, categoriaDe, cierreSugerido, copiaDe, cumplimiento, distribucion, estadoObjetivo, insumosBono, matrizSugerida,
  puntosIndicador, sumaPesos, transicionEvaluacion, validarCiclo, validarEnvio, validarMatriz, validarObjetivo, validarValores,
} from './desempeno'

const matrices = matricesDemo()
const porId = (id: string) => matrices.find((m) => m.id === id)!
const tec = copiaDe(porId('m-tec'))
const cal = (m: CopiaMatriz, valores: (number | null)[]): Calificacion[] => m.indicadores.map((i, k) => ({
  indicadorId: i.id, nota: i.tipo === 'Cualitativo' ? valores[k] : null, alcanzado: i.tipo === 'Cuantitativo' ? valores[k] : null, comentario: 'Comentario suficiente.',
}))

describe('matrices', () => {
  it('las matrices activas de ejemplo suman 100 % y son válidas', () => {
    const activas = matrices.filter((m) => m.estado === 'Activa')
    expect(activas.map((m) => m.nombre)).toEqual(['Matriz general', 'Administración y Finanzas', 'Tecnología', 'Operaciones', 'Comercial'])
    for (const m of activas) expect(validarMatriz(m)).toEqual([])
    expect(activas.every((m) => m.indicadores.some((i) => i.tipo === 'Cuantitativo') && m.indicadores.some((i) => i.tipo === 'Cualitativo'))).toBe(true)
  })

  it('exige que las ponderaciones sumen exactamente 100 % para activar', () => {
    const borrador = porId('m-lider')
    expect(validarMatriz(borrador)).toEqual([])
    expect(validarMatriz(borrador, true)).toContain('Las ponderaciones deben sumar exactamente 100 % (ahora suman 90 %).')
    const casi: Matriz = { ...porId('m-tec'), indicadores: porId('m-tec').indicadores.map((i, k) => (k === 0 ? { ...i, peso: 30.5 } : i)) }
    expect(validarMatriz(casi).join(' ')).toMatch(/100,5 %/)
    expect(sumaPesos([{ peso: 33.3 }, { peso: 33.3 }, { peso: 33.4 }])).toBe(100)
  })

  it('rechaza indicadores repetidos, metas inválidas e información sensible', () => {
    const base = porId('m-general')
    const [a, b, c, d] = base.indicadores
    const errores = validarMatriz({ ...base, indicadores: [a, { ...b, meta: 0 }, { ...c, nombre: a.nombre }, { ...d, nombre: 'Días de reposo médico' }] }).join(' ')
    expect(errores).toMatch(/Indicador 2: el valor objetivo debe ser mayor que 0/)
    expect(errores).toMatch(/Indicador 3: «Calidad del trabajo» está repetido/)
    expect(errores).toMatch(/Indicador 4: no se pueden evaluar permisos médicos/)
    for (const texto of ['Licencia de maternidad', 'Ausencias protegidas del período', 'Días de duelo']) {
      expect(validarMatriz({ ...base, indicadores: [{ ...a, criterio: texto, peso: 100 }] }).join(' ')).toMatch(/información sensible/)
    }
  })

  it('exige el ámbito según el alcance', () => {
    const base = porId('m-general')
    expect(validarMatriz({ ...base, alcance: 'Departamento', departamento: null })).toContain('Selecciona el departamento de la matriz.')
    expect(validarMatriz({ ...base, alcance: 'Empleado', empleadoId: null })).toContain('Selecciona el empleado de la matriz.')
  })

  it('sugiere la matriz activa más específica e ignora las archivadas', () => {
    const luis = { id: 'e2', departamento: 'Tecnología' as const, cargo: 'Analista de soporte' }
    expect(matrizSugerida(luis, matrices)?.id).toBe('m-tec')
    expect(matrizSugerida({ ...luis, departamento: 'Recursos Humanos' }, matrices)?.id).toBe('m-general')
    const propia: Matriz = { ...porId('m-general'), id: 'm-luis', alcance: 'Empleado', empleadoId: 'e2' }
    const porCargo: Matriz = { ...porId('m-general'), id: 'm-cargo', alcance: 'Cargo', cargo: 'analista de soporte' }
    expect(matrizSugerida(luis, [...matrices, porCargo])?.id).toBe('m-cargo')
    expect(matrizSugerida(luis, [...matrices, porCargo, propia])?.id).toBe('m-luis')
    expect(matrizSugerida(luis, matrices.map((m) => (m.id === 'm-tec' ? { ...m, estado: 'Archivada' as const } : m)))?.id).toBe('m-general')
    expect(matrizSugerida({ ...luis, cargo: 'Líder de desarrollo' }, matrices)?.id).toBe('m-tec')
  })

  it('la copia de la matriz no cambia si la matriz cambia después', () => {
    const m = structuredClone(porId('m-tec'))
    const copia = copiaDe(m)
    m.indicadores[0].peso = 99
    m.indicadores[0].nombre = 'Otro'
    expect(copia.indicadores[0]).toMatchObject({ peso: 30, nombre: 'Tickets resueltos' })
  })
})

describe('cálculo de desempeño', () => {
  it('aplica reglas explícitas a los indicadores cuantitativos', () => {
    expect(cumplimiento(40, 30, 'Mayor es mejor')).toEqual({ porcentaje: 75, regla: '30 ÷ 40 × 100 = 75 %' })
    expect(cumplimiento(40, 60, 'Mayor es mejor')).toEqual({ porcentaje: 100, regla: '60 ÷ 40 × 100 = 150 % (tope 100 %)' })
    expect(cumplimiento(4, 3, 'Menor es mejor').porcentaje).toBe(100)
    expect(cumplimiento(4, 5, 'Menor es mejor')).toEqual({ porcentaje: 80, regla: '4 ÷ 5 × 100 = 80 %' })
    expect(cumplimiento(4, 0, 'Menor es mejor').porcentaje).toBe(100)
  })

  it('convierte los niveles de 1 a 5 en 20 a 100 puntos', () => {
    const calidad = tec.indicadores[2]
    expect(puntosIndicador(calidad, { indicadorId: calidad.id, nota: 4, alcanzado: null, comentario: '' })).toEqual({ puntos: 80, regla: 'Nivel 4 (Supera lo esperado) × 20 = 80 puntos' })
    expect(puntosIndicador(calidad, { indicadorId: calidad.id, nota: 6, alcanzado: null, comentario: '' })).toBeNull()
    expect(puntosIndicador(calidad, undefined)).toBeNull()
  })

  it('pondera cada indicador y explica el aporte', () => {
    const { resultado } = calcular(tec, cal(tec, [42, 3, 5, 4, 4]), CATEGORIAS_PREDETERMINADAS)
    expect(resultado).toMatchObject({ puntuacion: 95, categoria: 'Sobresaliente' })
    expect(resultado!.detalle.map((d) => d.aporte)).toEqual([30, 20, 25, 12, 8])
    expect(resultado!.detalle[0].regla).toMatch(/tope 100 %/)
    const medio = calcular(tec, cal(tec, [20, 8, 3, 3, 3]), CATEGORIAS_PREDETERMINADAS).resultado!
    // 50 % × 30 + 50 % × 20 + 60 × 25 % + 60 × 15 % + 60 × 10 % = 15 + 10 + 15 + 9 + 6
    expect(medio.puntuacion).toBe(55)
    expect(medio.categoria).toBe('En desarrollo')
  })

  it('no da un resultado si falta algún dato', () => {
    const { resultado, faltantes } = calcular(tec, cal(tec, [42, null, 5, 4, null]), CATEGORIAS_PREDETERMINADAS)
    expect(resultado).toBeNull()
    expect(faltantes).toEqual(['Tiempo medio de respuesta', 'Documentación'])
    const mala = { ...tec, indicadores: tec.indicadores.map((i, k) => (k === 0 ? { ...i, peso: 10 } : i)) }
    expect(calcular(mala, cal(mala, [42, 3, 5, 4, 4]), CATEGORIAS_PREDETERMINADAS).resultado).toBeNull()
  })

  it('asigna categorías según los mínimos configurados', () => {
    expect(categoriaDe(90, CATEGORIAS_PREDETERMINADAS)).toBe('Sobresaliente')
    expect(categoriaDe(89.9, CATEGORIAS_PREDETERMINADAS)).toBe('Destacado')
    expect(categoriaDe(0, CATEGORIAS_PREDETERMINADAS)).toBe('Insuficiente')
    expect(categoriaDe(50, [{ nombre: 'Alto', minimo: 50 }, { nombre: 'Bajo', minimo: 0 }])).toBe('Alto')
  })

  it('exige justificar los extremos, fortalezas y mejoras antes de enviar', () => {
    const b: Borrador = { calificaciones: cal(tec, [42, 3, 5, 4, 1]).map((c) => ({ ...c, comentario: '' })), fortalezas: '', mejoras: 'Corto', observaciones: '' }
    const errores = validarEnvio(tec, b, CATEGORIAS_PREDETERMINADAS).join(' ')
    expect(errores).toMatch(/Calidad de las entregas: justifica el nivel 5/)
    expect(errores).toMatch(/Documentación: justifica el nivel 1/)
    expect(errores).toMatch(/fortalezas/)
    expect(errores).toMatch(/oportunidades de mejora/)
  })

  it('rechaza valores fuera de rango o indicadores ajenos', () => {
    const buenas = cal(tec, [42, 3, 5, 4, 4])
    expect(validarValores(tec, buenas)).toBeUndefined()
    expect(validarValores(tec, [...buenas, { ...buenas[0], indicadorId: 'otro' }])).toMatch(/no pertenecen/)
    expect(validarValores(tec, [buenas[0], buenas[0]])).toMatch(/una vez/)
    expect(validarValores(tec, [{ ...buenas[2], nota: 7 }])).toMatch(/1 a 5/)
    expect(validarValores(tec, [{ ...buenas[2], nota: 3.5 }])).toMatch(/1 a 5/)
    expect(validarValores(tec, [{ ...buenas[0], alcanzado: -1 }])).toMatch(/positivo/)
  })
})

describe('estados de la evaluación', () => {
  it('sigue Pendiente → En progreso → Enviada → Validada → Cerrada, con devolución', () => {
    expect(transicionEvaluacion('Pendiente', 'guardar')).toBe('En progreso')
    expect(transicionEvaluacion('En progreso', 'enviar')).toBe('Enviada')
    expect(transicionEvaluacion('Enviada', 'devolver')).toBe('Devuelta')
    expect(transicionEvaluacion('Devuelta', 'enviar')).toBe('Enviada')
    expect(transicionEvaluacion('Enviada', 'validar')).toBe('Validada')
    expect(transicionEvaluacion('Validada', 'cerrar')).toBe('Cerrada')
    for (const [estado, accion] of [['Enviada', 'guardar'], ['Validada', 'devolver'], ['Cerrada', 'guardar'], ['Pendiente', 'validar'], ['Enviada', 'cerrar']] as const)
      expect(transicionEvaluacion(estado, accion)).toBeNull()
  })
})

describe('objetivos', () => {
  const base: Objetivo = {
    id: 'o', titulo: 'Tickets', descripcion: '', alcance: 'Empleado', empleadoId: 'e2', cargo: null, departamento: null,
    unidad: 'tickets', meta: 40, sentido: 'Mayor es mejor', alcanzado: 0, limite: '2026-12-31', creadoPor: 'e6', avances: [], evidencias: [],
  }
  const avance = { fecha: '', actorId: 'e6', valor: 1, observacion: 'Avance' }

  it('distingue pendientes, en progreso, cumplidos y vencidos', () => {
    expect(estadoObjetivo(base, '2026-12-01')).toBe('Pendiente')
    expect(estadoObjetivo({ ...base, alcanzado: 10, avances: [avance] }, '2026-12-01')).toBe('En progreso')
    expect(estadoObjetivo({ ...base, alcanzado: 40, avances: [avance] }, '2027-01-15')).toBe('Cumplido')
    expect(estadoObjetivo({ ...base, alcanzado: 39, avances: [avance] }, '2027-01-01')).toBe('Vencido')
    // «Menor es mejor» sin mediciones no cuenta como cumplido.
    expect(estadoObjetivo({ ...base, sentido: 'Menor es mejor' }, '2026-12-01')).toBe('Pendiente')
    expect(estadoObjetivo({ ...base, sentido: 'Menor es mejor', meta: 4, alcanzado: 3, avances: [avance] }, '2026-12-01')).toBe('Cumplido')
  })

  it('aplica a la persona, a su cargo y a su departamento', () => {
    const luis = { id: 'e2', cargo: 'Analista de soporte', departamento: 'Tecnología' as const }
    expect(aplicaA(base, luis)).toBe(true)
    expect(aplicaA({ ...base, empleadoId: 'e3' }, luis)).toBe(false)
    expect(aplicaA({ ...base, alcance: 'Cargo', empleadoId: null, cargo: 'analista de soporte' }, luis)).toBe(true)
    expect(aplicaA({ ...base, alcance: 'Departamento', empleadoId: null, departamento: 'Ventas' }, luis)).toBe(false)
  })

  it('valida metas, ámbito y temas sensibles', () => {
    const errores = validarObjetivo({ ...base, meta: 0, alcance: 'Cargo', cargo: '', titulo: 'Sin reposo médico' }).join(' ')
    expect(errores).toMatch(/mayor que 0/)
    expect(errores).toMatch(/Indica el cargo/)
    expect(errores).toMatch(/información sensible/)
  })
})

describe('ciclos', () => {
  it('sugiere el cierre según la periodicidad', () => {
    expect(cierreSugerido('2026-01-01', 'Mensual')).toBe('2026-01-31')
    expect(cierreSugerido('2026-01-01', 'Trimestral')).toBe('2026-03-31')
    expect(cierreSugerido('2026-07-01', 'Semestral')).toBe('2026-12-31')
    expect(cierreSugerido('2026-01-01', 'Anual')).toBe('2026-12-31')
    expect(cierreSugerido('2026-03-15', 'Mensual')).toBe('2026-04-14')
  })

  it('valida fechas y duración', () => {
    const c = { nombre: 'Enero 2026', periodicidad: 'Mensual' as const, inicio: '2026-01-01', cierre: '2026-01-31' }
    expect(validarCiclo(c)).toEqual([])
    expect(validarCiclo({ ...c, cierre: '2025-12-31' })).toContain('El cierre debe ser posterior al inicio.')
    expect(validarCiclo({ ...c, cierre: '2026-03-31' }).join(' ')).toMatch(/mensual dura unos 31 días/)
    expect(validarCiclo({ ...c, cierre: '2026-02-04' })).toEqual([])
    for (const ciclo of ciclosDemo()) expect(validarCiclo(ciclo)).toEqual([])
  })
})

describe('resultados y preparación para bonos', () => {
  const datos = crearDatosDemo()
  const config = crearConfiguracion()

  it('cuenta la distribución por categoría', () => {
    const d = distribucion(datos.evaluaciones.filter((e) => e.resultado), config.desempeno.categorias)
    expect(d.map((x) => x.categoria)).toEqual(['Sobresaliente', 'Destacado', 'Satisfactorio', 'En desarrollo', 'Insuficiente'])
    expect(d.reduce((s, x) => s + x.cantidad, 0)).toBe(datos.evaluaciones.filter((e) => e.resultado).length)
  })

  it('separa la puntuación de las condiciones adicionales y no calcula montos', () => {
    const jose = datos.empleados.find((e) => e.id === 'e6')!
    const i = insumosBono(jose, datos, config, '2026-12-01')
    expect(i.estado).toBe('Cumple la puntuación mínima')
    expect(i.evaluaciones.every((x) => x.cumpleUmbral === x.puntuacion >= 75)).toBe(true)
    expect(JSON.stringify(i)).not.toMatch(/monto|Bs\.|USD|\$/i)
    const alto = insumosBono(jose, datos, { ...config, desempeno: { ...config.desempeno, umbralBono: 99 } }, '2026-12-01')
    expect(alto.estado).toBe('No alcanza la puntuación mínima')
    const luis = datos.empleados.find((e) => e.id === 'e2')!
    expect(insumosBono(luis, datos, config, '2026-12-01').estado).toBe('Sin evaluación validada')
  })

  it('solo usa evaluaciones validadas o cerradas', () => {
    const camila = datos.empleados.find((e) => e.id === 'e3')!
    expect(insumosBono(camila, datos, config, '2026-12-01').evaluaciones).toEqual([])
  })

  it('cuenta cada reconocimiento una sola vez y omite los anulados', () => {
    const elena = datos.empleados.find((e) => e.id === 'e11')!
    const duplicado = { ...datos, reconocimientos: [...datos.reconocimientos, ...datos.reconocimientos.filter((r) => r.empleadoId === 'e11')] }
    const r = insumosBono(elena, duplicado, config, '2026-12-01').reconocimientos
    expect(r.filter((x) => x.origen === 'Inducción')).toHaveLength(3)
    expect(new Set(r.map((x) => x.clave)).size).toBe(r.length)
    const anulado = { ...datos, reconocimientos: datos.reconocimientos.map((x) => ({ ...x, anulado: { fecha: '', actorId: 'e1', motivo: 'Prueba' } })) }
    expect(insumosBono(elena, anulado, config, '2026-12-01').reconocimientos.filter((x) => x.origen === 'Inducción')).toHaveLength(0)
    const luis = datos.empleados.find((e) => e.id === 'e2')!
    expect(insumosBono(luis, datos, config, '2026-12-01').reconocimientos.map((x) => x.origen)).toEqual(['Ordinario'])
  })
})
