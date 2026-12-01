// Desempeño de demostración: matrices, objetivos, ciclos y evaluaciones ficticias.
import { calcular, cierreSugerido, copiaDe } from '@/dominio/desempeno'
import type {
  Calificacion, CategoriaDesempeno, Ciclo, Departamento, EstadoEvaluacion, Evaluacion, Evento, Indicador, Matriz, Objetivo,
  Responsable, Sentido, TipoIndicador,
} from '@/tipos'
import { desdeHoy, sumarDias } from '@/utilidades/fechas'

const momento = (fecha: string, hora = 13) => `${fecha}T${String(hora).padStart(2, '0')}:00:00.000Z`

// [nombre, tipo, peso, unidad, meta, sentido, objetivo, criterio, evidencia, responsable]
type Fila = [string, TipoIndicador, number, string, number | null, Sentido, string, string, string, Responsable?]

function matriz(id: string, nombre: string, descripcion: string, departamento: Departamento | null, filas: Fila[], extra: Partial<Matriz> = {}): Matriz {
  const indicadores: Indicador[] = filas.map(([n, tipo, peso, unidad, meta, sentido, objetivo, criterio, evidencia, responsable = 'Supervisor directo'], i) => ({
    id: `${id}-i${i + 1}`, nombre: n, descripcion: objetivo, objetivo, tipo, unidad, meta, sentido, peso, criterio, evidencia, responsable,
  }))
  return {
    id, nombre, descripcion, alcance: departamento ? 'Departamento' : 'General', departamento, cargo: null, empleadoId: null,
    estado: 'Activa', version: 1, actualizada: desdeHoy(-60), indicadores, ...extra,
  }
}

const M = 'Mayor es mejor'
const m = 'Menor es mejor'
const C = 'Cualitativo'
const Q = 'Cuantitativo'

export function matricesDemo(): Matriz[] {
  return [
    matriz('m-general', 'Matriz general', 'Competencias comunes para cualquier cargo.', null, [
      ['Calidad del trabajo', C, 30, 'nivel', null, M, 'Entregar trabajo correcto y completo.', 'Las entregas cumplen los estándares sin retrabajos importantes.', 'Ejemplos de entregas revisadas'],
      ['Cumplimiento de objetivos', Q, 30, '%', 100, M, 'Alcanzar los objetivos acordados del período.', 'Porcentaje promedio de cumplimiento de los objetivos individuales.', 'Reporte de objetivos'],
      ['Trabajo en equipo', C, 20, 'nivel', null, M, 'Colaborar y compartir información.', 'Colabora con otras áreas y apoya a sus compañeros.', 'Observaciones del supervisor'],
      ['Iniciativa y mejora continua', C, 20, 'nivel', null, M, 'Proponer y aplicar mejoras.', 'Propone mejoras concretas y las lleva a la práctica.', 'Propuestas presentadas'],
    ]),
    matriz('m-admin', 'Administración y Finanzas', 'Indicadores del área administrativa y contable.', 'Finanzas', [
      ['Cierres contables en fecha', Q, 30, '%', 100, M, 'Cerrar cada período contable en la fecha acordada.', 'Porcentaje de cierres entregados en la fecha del calendario contable.', 'Calendario de cierres'],
      ['Errores en registros', Q, 25, 'errores', 2, m, 'Mantener los registros contables sin errores.', 'Errores detectados por auditoría interna en el período.', 'Informe de auditoría interna', 'Recursos Humanos'],
      ['Cumplimiento normativo', C, 25, 'nivel', null, M, 'Cumplir las obligaciones fiscales y los procedimientos internos.', 'Declaraciones y reportes presentados correctamente y a tiempo.', 'Constancias de presentación'],
      ['Atención a solicitudes internas', C, 20, 'nivel', null, M, 'Responder a tiempo a las áreas internas.', 'Responde las solicitudes internas con claridad y dentro del plazo.', 'Registro de solicitudes'],
    ]),
    matriz('m-tec', 'Tecnología', 'Soporte, desarrollo y calidad técnica.', 'Tecnología', [
      ['Tickets resueltos', Q, 30, 'tickets', 40, M, 'Resolver los tickets asignados.', 'Tickets cerrados y confirmados por el usuario en el período.', 'Reporte de la mesa de ayuda'],
      ['Tiempo medio de respuesta', Q, 20, 'horas', 4, m, 'Dar la primera respuesta en menos de 4 horas.', 'Promedio de horas hasta la primera respuesta.', 'Reporte de la mesa de ayuda'],
      ['Calidad de las entregas', C, 25, 'nivel', null, M, 'Entregar soluciones estables.', 'Las entregas no generan incidentes ni retrabajos.', 'Revisiones de código o de soluciones'],
      ['Colaboración técnica', C, 15, 'nivel', null, M, 'Compartir conocimiento con el equipo.', 'Apoya a compañeros y participa en revisiones.', 'Observaciones del supervisor'],
      ['Documentación', C, 10, 'nivel', null, M, 'Documentar soluciones y procedimientos.', 'Mantiene actualizada la base de conocimiento.', 'Artículos publicados'],
    ]),
    matriz('m-ops', 'Operaciones', 'Logística, inventario y despacho.', 'Operaciones', [
      ['Despachos a tiempo', Q, 35, '%', 95, M, 'Despachar los pedidos en la fecha comprometida.', 'Porcentaje de pedidos despachados en la fecha comprometida.', 'Reporte de despachos'],
      ['Exactitud de inventario', Q, 25, '%', 98, M, 'Mantener el inventario exacto.', 'Coincidencia entre el inventario físico y el del sistema.', 'Acta de conteo cíclico'],
      ['Seguridad en el almacén', C, 20, 'nivel', null, M, 'Aplicar las normas de seguridad del almacén.', 'Usa el equipo de protección y mantiene el orden del área.', 'Inspecciones de seguridad'],
      ['Coordinación con proveedores', C, 20, 'nivel', null, M, 'Coordinar entregas con proveedores.', 'Las entregas se reciben según lo planificado.', 'Registro de recepciones'],
    ]),
    matriz('m-com', 'Comercial', 'Ventas, clientes y portafolio.', 'Ventas', [
      ['Clientes nuevos', Q, 35, 'clientes', 10, M, 'Captar clientes nuevos.', 'Clientes con primera compra registrada en el período.', 'Reporte del sistema comercial'],
      ['Cumplimiento de cuota', Q, 25, '%', 100, M, 'Alcanzar la cuota de ventas asignada.', 'Porcentaje de la cuota del período alcanzado.', 'Reporte de ventas', 'Recursos Humanos'],
      ['Atención al cliente', C, 20, 'nivel', null, M, 'Brindar una atención cordial y oportuna.', 'Resuelve las consultas y mantiene buenas relaciones.', 'Encuestas de satisfacción'],
      ['Conocimiento del portafolio', C, 20, 'nivel', null, M, 'Dominar los productos y sus condiciones.', 'Explica con precisión productos, precios y condiciones.', 'Evaluación de producto'],
    ]),
    matriz('m-tec-2025', 'Tecnología (versión 2025)', 'Versión anterior, conservada para el historial.', 'Tecnología', [
      ['Tickets resueltos', Q, 50, 'tickets', 35, M, 'Resolver los tickets asignados.', 'Tickets cerrados y confirmados por el usuario.', 'Reporte de la mesa de ayuda'],
      ['Calidad de las entregas', C, 50, 'nivel', null, M, 'Entregar soluciones estables.', 'Las entregas no generan incidentes.', 'Revisiones'],
    ], { estado: 'Archivada', actualizada: desdeHoy(-400) }),
    matriz('m-lider', 'Liderazgo de equipos', 'Borrador para cargos de supervisión: aún no suma 100 %.', null, [
      ['Desarrollo del equipo', C, 40, 'nivel', null, M, 'Acompañar el crecimiento de cada persona.', 'Realiza seguimientos y planes de desarrollo.', 'Planes de desarrollo'],
      ['Cumplimiento del área', Q, 50, '%', 100, M, 'Lograr los objetivos del área.', 'Porcentaje de objetivos del área cumplidos.', 'Reporte de objetivos'],
    ], { estado: 'Borrador', alcance: 'Cargo', cargo: 'Líder de desarrollo', actualizada: desdeHoy(-5) }),
  ]
}

function objetivo(id: string, titulo: string, descripcion: string, ambito: Pick<Objetivo, 'alcance' | 'empleadoId' | 'cargo' | 'departamento'>,
  unidad: string, meta: number, sentido: Sentido, alcanzado: number, limite: string, creadoPor: string, avance?: [number, string, string, number]): Objetivo {
  return {
    id, titulo, descripcion, ...ambito, unidad, meta, sentido, alcanzado, limite, creadoPor, evidencias: [],
    avances: avance ? [{ fecha: momento(desdeHoy(avance[3])), actorId: avance[2], valor: avance[0], observacion: avance[1] }] : [],
  }
}
const individual = (empleadoId: string) => ({ alcance: 'Empleado' as const, empleadoId, cargo: null, departamento: null })

export function ciclosDemo(): Ciclo[] {
  const inicioAnterior = desdeHoy(-112)
  const inicioActual = desdeHoy(-12)
  const base = { evaluador: 'Supervisor directo', validador: 'Recursos Humanos' } as const
  return [
    { id: 'c-trimestre', nombre: 'Evaluación trimestral anterior', periodicidad: 'Trimestral', inicio: inicioAnterior, cierre: cierreSugerido(inicioAnterior, 'Trimestral'), estado: 'Abierto', ...base },
    { id: 'c-mes', nombre: 'Evaluación mensual en curso', periodicidad: 'Mensual', inicio: inicioActual, cierre: cierreSugerido(inicioActual, 'Mensual'), estado: 'Abierto', ...base },
  ]
}

export function objetivosDemo(ciclos: Ciclo[]): Objetivo[] {
  const cierre = ciclos.find((c) => c.id === 'c-mes')!.cierre
  const trimestre = ciclos.find((c) => c.id === 'c-trimestre')!.cierre
  return [
    objetivo('o1', 'Resolver tickets de soporte', 'Tickets cerrados y confirmados por el usuario durante el ciclo.', individual('e2'), 'tickets', 40, M, 18, cierre, 'e6', [18, 'Buen ritmo para su primera semana.', 'e6', -2]),
    objetivo('o2', 'Obtener la certificación ITIL Foundation', 'Certificación en gestión de servicios de TI.', individual('e2'), 'certificación', 1, M, 0, desdeHoy(60), 'e1'),
    objetivo('o3', 'Tiempo medio de primera respuesta', 'Promedio de horas hasta la primera respuesta a un ticket.', { alcance: 'Cargo', empleadoId: null, cargo: 'Analista de soporte', departamento: null }, 'horas', 4, m, 5, desdeHoy(20), 'e1', [5, 'Aún por encima de la meta; mejorará con la base de conocimiento.', 'e1', -3]),
    objetivo('o4', 'Disponibilidad de los sistemas', 'Tiempo de servicio de los sistemas internos.', { alcance: 'Departamento', empleadoId: null, cargo: null, departamento: 'Tecnología' }, '%', 99.5, M, 99.7, sumarDias(trimestre, -5), 'e1', [99.7, 'Sin caídas relevantes en el período.', 'e1', -25]),
    objetivo('o5', 'Publicar los módulos del portal de clientes', 'Módulos en producción y aprobados por el área comercial.', individual('e11'), 'módulos', 4, M, 4, cierre, 'e6', [4, 'Los cuatro módulos están en producción.', 'e6', -4]),
    objetivo('o6', 'Captar clientes nuevos', 'Clientes con primera compra en el ciclo.', individual('e3'), 'clientes', 10, M, 4, cierre, 'e10', [4, 'Avance adecuado para el inicio del ciclo.', 'e10', -2]),
    objetivo('o7', 'Despachos a tiempo', 'Pedidos despachados en la fecha comprometida.', individual('e5'), '%', 95, M, 91, desdeHoy(-5), 'e8', [91, 'Retrasos por falta de transporte de un proveedor.', 'e8', -6]),
    objetivo('o8', 'Satisfacción de clientes', 'Promedio de la encuesta de satisfacción (1 a 5).', { alcance: 'Departamento', empleadoId: null, cargo: null, departamento: 'Ventas' }, 'puntos', 4.5, M, 4.2, desdeHoy(40), 'e1', [4.2, 'Encuesta del primer mes.', 'e1', -7]),
    objetivo('o9', 'Reducir incidentes críticos en producción', 'Incidentes críticos atribuibles a despliegues.', individual('e6'), 'incidentes', 2, m, 1, cierre, 'e1', [1, 'Un incidente menor, resuelto en menos de una hora.', 'e1', -3]),
  ]
}

export function evaluacionesDemo(matrices: Matriz[], ciclos: Ciclo[], categorias: CategoriaDesempeno[]): Evaluacion[] {
  const mat = (id: string) => copiaDe(matrices.find((x) => x.id === id)!)
  const ciclo = (id: string) => ciclos.find((c) => c.id === id)!

  /** valores: nivel (cualitativos) o alcanzado (cuantitativos), en el orden de los indicadores. */
  function ev(id: string, cicloId: string, empleadoId: string, evaluadorId: string, matrizId: string, estado: EstadoEvaluacion,
    valores: number[] = [], textos: { fortalezas?: string; mejoras?: string; devolucion?: string } = {}): Evaluacion {
    const copia = mat(matrizId)
    const c = ciclo(cicloId)
    const calificaciones: Calificacion[] = valores.map((v, i) => {
      const ind = copia.indicadores[i]
      return { indicadorId: ind.id, nota: ind.tipo === 'Cualitativo' ? v : null, alcanzado: ind.tipo === 'Cuantitativo' ? v : null, comentario: v === 5 && ind.tipo === 'Cualitativo' ? 'Resultado sobresaliente y sostenido durante el período.' : '' }
    })
    const base = estado === 'Validada' || estado === 'Cerrada' || estado === 'Enviada' || estado === 'Devuelta'
    const dia = (n: number) => momento(cicloId === 'c-mes' ? desdeHoy(n) : sumarDias(c.cierre, n))
    const historial: Evento[] = [{ fecha: dia(cicloId === 'c-mes' ? -11 : -20), actorId: 'e1', accion: 'Evaluación asignada', detalle: `${copia.nombre} (versión ${copia.version})` }]
    const e: Evaluacion = {
      id, cicloId, empleadoId, evaluadorId, matriz: copia, estado, calificaciones,
      fortalezas: textos.fortalezas ?? (base ? 'Compromiso con los resultados y buena comunicación con el equipo.' : ''),
      mejoras: textos.mejoras ?? (base ? 'Planificar mejor las tareas de mayor prioridad.' : ''),
      observaciones: '', resultado: null, envios: [], observacionesTrabajador: [], historial,
    }
    if (estado === 'En progreso') historial.push({ fecha: dia(-1), actorId: evaluadorId, accion: 'Borrador guardado' })
    if (base) {
      const { resultado } = calcular(copia, calificaciones, categorias)
      e.resultado = resultado
      e.envios.push({ fecha: dia(-3), actorId: evaluadorId, calificaciones: structuredClone(calificaciones), resultado: resultado! })
      historial.push({ fecha: dia(-3), actorId: evaluadorId, accion: 'Evaluación enviada a RR. HH.', detalle: `${resultado!.puntuacion.toLocaleString('es-VE')} puntos` })
    }
    if (estado === 'Devuelta') historial.push({ fecha: dia(-2), actorId: 'e1', accion: 'Evaluación devuelta', detalle: textos.devolucion })
    if (estado === 'Validada' || estado === 'Cerrada') {
      Object.assign(e, { validadaPor: 'e1', validadaEn: dia(-2) })
      historial.push({ fecha: dia(-2), actorId: 'e1', accion: 'Evaluación validada' })
    }
    if (estado === 'Cerrada') {
      Object.assign(e, { cerradaPor: 'e1', cerradaEn: dia(-1) })
      historial.push({ fecha: dia(-1), actorId: 'e1', accion: 'Evaluación cerrada y congelada' })
    }
    return e
  }

  return [
    // Ciclo trimestral anterior: resultados definitivos.
    ev('ev-t-e11', 'c-trimestre', 'e11', 'e6', 'm-tec', 'Cerrada', [42, 3, 5, 4, 4], { fortalezas: 'Entregas estables y excelente colaboración técnica.', mejoras: 'Documentar con más detalle las soluciones.' }),
    ev('ev-t-e5', 'c-trimestre', 'e5', 'e8', 'm-ops', 'Cerrada', [88, 97, 4, 3]),
    ev('ev-t-e4', 'c-trimestre', 'e4', 'e1', 'm-admin', 'Validada', [100, 3, 4, 3]),
    ev('ev-t-e6', 'c-trimestre', 'e6', 'e1', 'm-tec', 'Validada', [44, 3.5, 5, 5, 4], { fortalezas: 'Lidera con el ejemplo y eleva la calidad del equipo.', mejoras: 'Delegar más tareas operativas.' }),
    // Ciclo mensual en curso: todos los estados.
    ev('ev-m-e2', 'c-mes', 'e2', 'e6', 'm-tec', 'Pendiente'),
    ev('ev-m-e11', 'c-mes', 'e11', 'e6', 'm-tec', 'En progreso', [20, 3]),
    ev('ev-m-e3', 'c-mes', 'e3', 'e10', 'm-com', 'Enviada', [6, 85, 4, 3]),
    ev('ev-m-e5', 'c-mes', 'e5', 'e8', 'm-ops', 'Devuelta', [91, 96, 2, 3], { devolucion: 'El nivel 2 en seguridad necesita una justificación y evidencia de la inspección.' }),
    ev('ev-m-e7', 'c-mes', 'e7', 'e1', 'm-general', 'Pendiente'),
    ev('ev-m-e4', 'c-mes', 'e4', 'e1', 'm-admin', 'Pendiente'),
    ev('ev-m-e6', 'c-mes', 'e6', 'e1', 'm-general', 'Pendiente'),
  ]
}
