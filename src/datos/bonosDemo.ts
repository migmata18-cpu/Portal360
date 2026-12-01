// Bonos de demostración. No incluye tasas BCV: RR. HH. las introduce a mano con su fuente.
import { calcularBono, contextoDe, copiaPlan, periodoRelativo, usosDe } from '@/dominio/bonos'
import type { Bono, CondicionPlan, Datos, Distincion, EstadoBono, PlanBono, VariablePlan } from '@/tipos'
import { desdeHoy, hoy, sumarDias } from '@/utilidades/fechas'

const momento = (fecha: string, hora = 13) => `${fecha}T${String(hora).padStart(2, '0')}:00:00.000Z`

function plan(id: string, nombre: string, descripcion: string, datos: Partial<PlanBono>, variables: [VariablePlan['tipo'], number, number?][], condiciones: [CondicionPlan['tipo'], number | null, string?][], inicio: string): PlanBono {
  return {
    id, nombre, descripcion, alcance: 'General', departamento: null, cargo: null, empleadoId: null, periodicidad: 'Trimestral',
    vigenciaDesde: inicio, vigenciaHasta: desdeHoy(400), montoMaximo: 100, moneda: 'USD', modalidad: 'Proporcional', metaFija: null, escala: [],
    redondeo: 'Unidad', modoRedondeo: 'Hacia abajo', revisor: 'Recursos Humanos', aprobador: 'Recursos Humanos (otra persona)',
    estado: 'Activa', version: 1, actualizada: desdeHoy(-30), ...datos,
    variables: variables.map(([tipo, peso, meta], i) => ({ id: `${id}-v${i + 1}`, tipo, peso, meta: meta ?? null, penalizacion: tipo === 'Puntualidad' ? 25 : null })),
    condiciones: condiciones.map(([tipo, valor, descripcion], i) => ({ id: `${id}-c${i + 1}`, tipo, valor, descripcion: descripcion ?? tipo })),
  }
}

/** Los planes empiezan con el ciclo trimestral de evaluación, para que sus períodos coincidan. */
export function planesDemo(inicio: string, inicioMensual = inicio): PlanBono[] {
  const P = (...a: Parameters<typeof plan> extends [...infer X, string] ? X : never) => plan(...a, inicio)
  return [
    P('pb-desempeno', 'Bono por desempeño individual', 'Premia la evaluación de desempeño validada del ciclo.',
      { montoMaximo: 300, modalidad: 'Escala', escala: [{ desde: 90, porcentaje: 100 }, { desde: 75, porcentaje: 70 }, { desde: 60, porcentaje: 40 }] },
      [['Desempeño', 100]], [['Evaluación validada', null], ['Puntuación mínima', 75, 'Puntuación mínima de 75']]),
    P('pb-objetivos', 'Bono por objetivos individuales', 'Proporcional al cumplimiento de los objetivos individuales del período.',
      // Mensual: empieza con el ciclo mensual de evaluación para que sus períodos coincidan.
      { periodicidad: 'Mensual', montoMaximo: 150, redondeo: 'Centavo', vigenciaDesde: inicioMensual },
      [['Objetivos individuales', 100]], [['Objetivos cumplidos (%)', 50, 'Al menos la mitad de los objetivos cumplidos'], ['Evidencias presentadas', null, 'Evidencias de los objetivos cumplidos']]),
    P('pb-tecnologia', 'Bono departamental de Tecnología', 'Combina los objetivos del departamento con el desempeño individual.',
      { alcance: 'Departamento', departamento: 'Tecnología', montoMaximo: 200 },
      [['Objetivos departamentales', 60], ['Desempeño', 40]], [['Evaluación validada', null]]),
    P('pb-reconocimientos', 'Incentivo por reconocimientos', 'Monto fijo al reunir tres reconocimientos validados en el período.',
      { periodicidad: 'Anual', montoMaximo: 100, modalidad: 'Monto fijo', metaFija: 100 },
      [['Reconocimientos ordinarios', 100, 3]], [['Reconocimientos mínimos', 1, 'Al menos un reconocimiento validado']]),
    P('pb-induccion', 'Incentivo de inducción', 'Reconoce las insignias obtenidas al completar la inducción.',
      { periodicidad: 'Anual', montoMaximo: 80, modalidad: 'Escala', escala: [{ desde: 100, porcentaje: 100 }, { desde: 50, porcentaje: 50 }] },
      [['Reconocimientos de inducción', 100, 2]], [['Condición específica', null, 'Superó el período de prueba con evaluación favorable']]),
    P('pb-combinado', 'Bono combinado trimestral', 'Desempeño, objetivos, reconocimientos y puntualidad en un solo plan.',
      { montoMaximo: 400 },
      [['Desempeño', 40], ['Objetivos individuales', 30], ['Reconocimientos ordinarios', 15, 2], ['Puntualidad', 15, 2]],
      [['Puntuación mínima', 70, 'Puntuación mínima de 70'], ['Evaluación validada', null], ['Condición específica', null, 'Entregó el informe de gestión del período']]),
    P('pb-2025', 'Bono trimestral 2025', 'Plan anterior, conservado para el historial.',
      { estado: 'Archivada', montoMaximo: 250, vigenciaDesde: desdeHoy(-600), vigenciaHasta: desdeHoy(-240) },
      [['Desempeño', 100]], [['Evaluación validada', null]]),
  ]
}

export function distincionesDemo(trimestre: { cierre: string }): Distincion[] {
  const d = (id: string, empleadoId: string, categoria: Distincion['categoria'], titulo: string, motivo: string, fecha: string, propuestoPor: string, estado: Distincion['estado'], justificacion?: string): Distincion => {
    const historial: Distincion['historial'] = [{ fecha: momento(fecha, 15), actorId: propuestoPor, accion: propuestoPor === 'e1' ? 'Reconocimiento registrado por RR. HH.' : 'Reconocimiento propuesto' }]
    if (estado !== 'Propuesto') historial.push({ fecha: momento(sumarDias(fecha, 1)), actorId: 'e1', accion: `Reconocimiento ${estado.toLowerCase()}`, ...(justificacion ? { detalle: justificacion } : {}) })
    return {
      id, empleadoId, categoria, titulo, motivo, fecha, periodo: fecha.slice(0, 7), propuestoPor, propuestoEn: momento(fecha, 15), estado, historial,
      ...(estado !== 'Propuesto' ? { revisadoPor: 'e1', revisadoEn: momento(sumarDias(fecha, 1)) } : {}), ...(justificacion ? { justificacion } : {}),
      evidencia: { nombre: `${id}-evidencia.pdf`, tamano: 120_000, tipo: 'application/pdf' },
    }
  }
  return [
    d('dz1', 'e2', 'Trabajo en equipo', 'Apoyo en la migración de equipos', 'Ayudó a migrar los equipos del área comercial fuera de horario pico.', desdeHoy(-3), 'e6', 'Propuesto'),
    d('dz2', 'e11', 'Calidad', 'Cero incidentes en el portal de clientes', 'Las cuatro entregas del mes no generaron incidentes.', desdeHoy(-6), 'e6', 'Validado'),
    d('dz3', 'e3', 'Objetivos', 'Primeros clientes del mes', 'Captó tres clientes en su primera semana.', desdeHoy(-4), 'e10', 'Rechazado', 'La evidencia corresponde a clientes registrados por otra asesora.'),
    d('dz4', 'e5', 'Ordinario', 'Mejora del proceso de despacho', 'Rediseñó la ruta de despacho.', desdeHoy(-8), 'e8', 'Anulado', 'Duplicaba el reconocimiento ya registrado en el historial de incidencias.'),
    d('dz5', 'e6', 'Calidad', 'Revisiones de código ejemplares', 'Estableció la guía de revisiones del equipo.', sumarDias(trimestre.cierre, -10), 'e1', 'Validado'),
  ]
}

/** Historial: bonos definitivos del trimestre anterior, calculados con el mismo motor de la aplicación. */
export function bonosDemo(d: Datos): Bono[] {
  const ciclo = d.ciclos.find((c) => c.id === 'c-trimestre')!
  const p = d.planes.find((x) => x.id === 'pb-desempeno')!
  const periodo = periodoRelativo(p, ciclo.cierre, 0)!
  const casos: [string, EstadoBono][] = [['e11', 'Pago registrado'], ['e5', 'Aprobado'], ['e4', 'En revisión'], ['e6', 'Calculado']]
  return casos.map(([empleadoId, estado], i) => {
    const empleado = d.empleados.find((e) => e.id === empleadoId)!
    const calculo = calcularBono(copiaPlan(p), contextoDe(d, empleado, periodo, p.id, hoy()), 'Definitivo')
    const dia = (n: number) => momento(sumarDias(ciclo.cierre, n))
    const historial: Bono['historial'] = [{ fecha: dia(3), actorId: 'e1', accion: 'Cálculo definitivo', detalle: `${calculo.monto} USD` }]
    const b: Bono = {
      id: `bn${i + 1}`, planId: p.id, periodo, empleadoId, ajustes: [], plan: copiaPlan(p), calculo, tasa: null, estado: calculo.estado === 'Elegible' ? estado : 'No elegible',
      calculadoPor: 'e1', calculadoEn: dia(3), usos: usosDe(calculo), historial,
    }
    if (['En revisión', 'Aprobado', 'Pago registrado'].includes(estado)) { Object.assign(b, { revisadoPor: 'e1', revisadoEn: dia(4) }); historial.push({ fecha: dia(4), actorId: 'e1', accion: 'Enviado a aprobación' }) }
    if (['Aprobado', 'Pago registrado'].includes(estado)) {
      // Aprueba una segunda persona de RR. HH.: separación de funciones.
      Object.assign(b, { aprobadoPor: 'e12', aprobadoEn: dia(5) })
      historial.push({ fecha: dia(5), actorId: 'e12', accion: 'Bono aprobado' })
    }
    if (estado === 'Pago registrado') { b.pago = { fecha: sumarDias(ciclo.cierre, 7), referencia: 'NOM-2026-Q-0142', actorId: 'e1' }; historial.push({ fecha: dia(7), actorId: 'e1', accion: 'Pago registrado', detalle: 'Referencia NOM-2026-Q-0142 (pago realizado fuera de Portal360)' }) }
    return b
  })
}
