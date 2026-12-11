// Datos completamente ficticios. Se reemplazarán por Supabase.
import { esLaborable } from '@/dominio/calendario'
import { crearConfiguracion } from '@/dominio/configuracion'
import { crearRuta, plantillasIniciales, reconocimientosNuevos } from '@/dominio/induccion'
import type {
  Acceso, Configuracion, Datos, Departamento, Empleado, EstadoSolicitud, EstadoTarea, PlantillaInduccion, Reconocimiento, Rol,
  RutaInduccion, Solicitud, Soporte, TipoSolicitud,
} from '@/tipos'
import { desdeHoy, sumarDias } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { bonosDemo, distincionesDemo, planesDemo } from './bonosDemo'
import { compensacionesDemo, postergacionesDemo } from './vacacionesDemo'
import { ciclosDemo, evaluacionesDemo, matricesDemo, objetivosDemo } from './desempenoDemo'

export const CUENTAS_DEMO = [
  { id: 'e2', rol: 'Trabajador', detalle: 'Luis Fernández, analista de soporte' },
  { id: 'e6', rol: 'Supervisor', detalle: 'José Paredes, líder de desarrollo' },
  { id: 'e1', rol: 'Recursos Humanos', detalle: 'Valeria Rojas, gerente de RR. HH.' },
  { id: 'e12', rol: 'Segunda cuenta de RR. HH.', detalle: 'Martín Salazar, analista de compensación' },
] as const

const emp = (
  id: string, nombre: string, usuario: string, cargo: string, departamento: Departamento,
  rol: Rol, supervisorId: string | null, antiguedad: number, diasVacaciones: number, activo = true,
): Empleado => ({
  id, nombre, correo: `${usuario}@portal360.example`, cargo, departamento, rol, supervisorId,
  ingreso: desdeHoy(-antiguedad), diasVacaciones, activo,
})

/**
 * Cuentas ficticias de la demostración: las cuatro cuentas de prueba están activas, Camila tiene una
 * invitación simulada pendiente y Sofía (ficha inactiva) aparece con el acceso desactivado.
 * En la demostración nunca se envían correos.
 */
export function accesosDemo(empleados: Empleado[]): Acceso[] {
  const conCuenta = new Set<string>(CUENTAS_DEMO.map((c) => c.id))
  return empleados.map((e): Acceso => {
    const base: Acceso = { empleadoId: e.id, estado: 'Sin cuenta', accesoActivo: true, invitacionEnviada: null, invitacionVence: null, invitacionVencida: false, ultimoAcceso: null }
    if (!e.activo) return { ...base, estado: 'Acceso desactivado' }
    if (conCuenta.has(e.id)) return { ...base, estado: 'Cuenta activa', ultimoAcceso: `${desdeHoy(-1)}T13:00:00.000Z` }
    if (e.id === 'e3') return { ...base, estado: 'Invitación pendiente', invitacionEnviada: `${desdeHoy(0)}T12:00:00.000Z`, invitacionVence: `${desdeHoy(1)}T12:00:00.000Z` }
    return base
  })
}

const enRuta =(r: RutaInduccion, dia: number, hora = 15) => `${sumarDias(r.inicio, dia - 1)}T${hora}:00:00.000Z`
const archivoPara = (evidencia: string) => ({ nombre: `${normalizar(evidencia).replace(/[^a-z0-9]+/g, '-')}.pdf`, tamano: 163_840, tipo: 'application/pdf' })

/** Aplica estados a las tareas de una etapa: entregadas el día indicado y validadas al día siguiente. */
function avanzar(r: RutaInduccion, etapaId: string, estados: EstadoTarea[], diaEntrega: number, validador = 'e1') {
  const etapa = r.etapas.find((e) => e.id === etapaId)!
  etapa.tareas.forEach((t, i) => {
    const estado = estados[i] ?? 'Pendiente'
    if (estado === 'Pendiente') return
    t.estado = estado
    t.entregadaEn = enRuta(r, diaEntrega)
    if (t.evidencia) t.archivo = archivoPara(t.evidencia)
    r.historial.push({ fecha: t.entregadaEn, actorId: r.empleadoId, accion: 'Tarea marcada como realizada', detalle: t.titulo })
    if (estado === 'Validada') {
      Object.assign(t, { validadaPor: validador, validadaEn: enRuta(r, diaEntrega + 1) })
      r.historial.push({ fecha: t.validadaEn!, actorId: validador, accion: 'Tarea validada', detalle: t.titulo })
    }
  })
}

function rutasDemo(plantillas: PlantillaInduccion[]): RutaInduccion[] {
  const p = (id: string) => plantillas.find((x) => x.id === id)!
  const todas = (r: RutaInduccion, dias: number[]) => r.etapas.forEach((e, i) => avanzar(r, e.id, e.tareas.map(() => 'Validada'), dias[i]))
  const cohorte = desdeHoy(-9).slice(0, 7)

  // Luis: día 10. Seguridad laboral con una tarea por validar y otra en corrección (vencida).
  const luis = { ...crearRuta('r-e2', p('p-tecnologia'), 'e2', desdeHoy(-9)), cohorte }
  avanzar(luis, 'bienvenida', ['Validada', 'Validada', 'Validada'], 1)
  avanzar(luis, 'documentacion', ['Validada', 'Validada', 'Validada'], 3)
  avanzar(luis, 'seguridad', ['Validada', 'Realizada', 'Realizada'], 6)
  const acta = luis.etapas[2].tareas[2]
  Object.assign(acta, { estado: 'Corrección', correcciones: 1, observacion: 'El acta no tiene la firma de quien entrega el equipo. Adjunta la versión firmada.' })
  luis.historial.push({ fecha: enRuta(luis, 7), actorId: 'e1', accion: 'Corrección solicitada', detalle: `${acta.titulo}: ${acta.observacion}` })
  luis.etapas[0].tareas[0].observaciones.push({ fecha: enRuta(luis, 1, 20), actorId: 'e6', texto: 'Participó con muy buena disposición y preguntas pertinentes.', conformidad: true })
  luis.historial.push({ fecha: enRuta(luis, 1, 20), actorId: 'e6', accion: 'Observación del supervisor', detalle: luis.etapas[0].tareas[0].titulo })

  // Camila: día 2. Bienvenida en curso.
  const camila = { ...crearRuta('r-e3', p('p-ventas'), 'e3', desdeHoy(-1)), cohorte }
  avanzar(camila, 'bienvenida', ['Validada', 'Realizada'], 1)

  // Daniela: día 19. Cuatro etapas completas; integración en curso.
  const daniela = { ...crearRuta('r-e7', p('p-general'), 'e7', desdeHoy(-18)), cohorte }
  for (const [id, dia] of [['bienvenida', 1], ['documentacion', 2], ['seguridad', 6], ['capacitacion', 13]] as const)
    avanzar(daniela, id, ['Validada', 'Validada', 'Validada'], dia)
  avanzar(daniela, 'integracion', ['Realizada'], 18)

  // Rutas ya cerradas de cohortes anteriores: Elena a tiempo; Mariana con documentación tardía.
  const elena = crearRuta('r-e11', p('p-tecnologia'), 'e11', desdeHoy(-600))
  todas(elena, [1, 3, 6, 13, 20, 28])
  const mariana = crearRuta('r-e5', p('p-general'), 'e5', desdeHoy(-720))
  todas(mariana, [1, 9, 7, 14, 20, 29])

  return [luis, camila, daniela, elena, mariana]
}

/** Los reconocimientos iniciales salen de las mismas reglas que se aplican en la aplicación. */
function reconocimientosDemo(rutas: RutaInduccion[]): Reconocimiento[] {
  return reconocimientosNuevos(rutas, []).map((n, i) => {
    const r = rutas.find((x) => x.id === n.rutaId)!
    const fecha = r.etapas.flatMap((e) => e.tareas).reduce((m, t) => (t.validadaEn! > m ? t.validadaEn! : m), '')
    r.historial.push({ fecha, actorId: 'sistema', accion: 'Reconocimiento otorgado', detalle: n.tipo })
    return { ...n, id: `rc${i + 1}`, fecha, bono: 'Pendiente de la fase 2F' }
  })
}

/** Mueve una fecha al siguiente día laborable para que los ejemplos tengan sentido. */
const laborable = (dias: number, config: Configuracion) => {
  let f = desdeHoy(dias)
  while (!esLaborable(f, config)) f = sumarDias(f, 1)
  return f
}

const momento = (dias: number) => `${desdeHoy(dias)}T13:00:00.000Z`

// Una función, no una constante: cada demostración empieza con datos limpios.
export function crearDatosDemo(): Datos {
  const configuracion = crearConfiguracion()
  const sol = (
    id: string, empleadoId: string, tipo: TipoSolicitud, ini: number, duracion: number, motivo: string,
    estado: EstadoSolicitud, comentario?: string, urgente = false,
  ): Solicitud => {
    const desde = laborable(ini, configuracion)
    const creada = desdeHoy(Math.min(-1, ini - 5))
    const historial = [{ fecha: momento(Math.min(-1, ini - 5)), actorId: empleadoId, accion: 'Solicitud enviada' }]
    if (estado !== 'Pendiente') historial.push({ fecha: momento(Math.min(-1, ini - 4)), actorId: 'e1', accion: `Solicitud ${estado.toLowerCase()}`, ...(comentario ? { detalle: comentario } : {}) })
    return {
      id, empleadoId, tipo, desde, hasta: sumarDias(desde, duracion), motivo, estado, creada, urgente, historial,
      ...(estado !== 'Pendiente' ? { resueltaPor: 'e1' } : {}), ...(comentario ? { comentario } : {}),
    }
  }

  const solicitudes = [
    sol('s1', 'e2', 'Permiso por estudios', 9, 2, 'Presentación de exámenes finales.', 'Pendiente'),
    sol('s2', 'e5', 'Vacaciones', 20, 6, 'Viaje familiar programado.', 'Pendiente'),
    sol('s3', 'e6', 'Permiso personal', 4, 1, 'Trámite de documentos personales.', 'Pendiente'),
    sol('s4', 'e4', 'Vacaciones', 30, 7, 'Descanso anual correspondiente.', 'Aprobada', 'Aprobada. Coordina la entrega de pendientes.'),
    sol('s5', 'e8', 'Permiso personal', -5, 2, 'Asunto familiar.', 'Rechazada', 'Coincide con el inventario general.'),
    sol('s6', 'e2', 'Permiso médico', -6, 2, 'Consulta médica de control.', 'Aprobada', 'Aprobada.', true),
    sol('s7', 'e11', 'Vacaciones', 2, 6, 'Descanso programado con la familia.', 'Aprobada', 'Aprobada.'),
    sol('s8', 'e3', 'Permiso por estudios', -12, 1, 'Evaluación final del diplomado.', 'Aprobada', 'Aprobada.'),
    sol('s9', 'e7', 'Permiso médico', -3, 1, 'Control médico programado.', 'Aprobada', 'Aprobada.'),
    sol('s10', 'e5', 'Permiso por estudios', -15, 1, 'Examen de certificación logística.', 'Aprobada', 'Aprobada.'),
    sol('s11', 'e10', 'Vacaciones', 12, 4, 'Descanso de fin de año.', 'Pendiente'),
  ]

  const plantillas = plantillasIniciales(desdeHoy(-30))
  const inducciones = rutasDemo(plantillas)
  const reconocimientos = reconocimientosDemo(inducciones)
  const matrices = matricesDemo()
  const ciclos = ciclosDemo()

  const soporte = (id: string, s: Solicitud, version: number, nombre: string, estado: Soporte['estado'], dias: number, observacion?: string): Soporte => ({
    id, solicitudId: s.id, empleadoId: s.empleadoId, version, estado, fueraDePlazo: false,
    archivo: { nombre, tamano: 184_320, tipo: 'application/pdf' }, cargadoEn: momento(dias),
    ...(estado === 'Validado' || estado === 'Rechazado' ? { revisadoPor: 'e1', revisadoEn: momento(dias + 1) } : {}),
    ...(observacion ? { observacion } : {}),
  })
  const porId = (id: string) => solicitudes.find((s) => s.id === id)!
  const soportes = [
    soporte('d1', porId('s6'), 1, 'constancia-medica.pdf', 'Rechazado', -3, 'El documento es ilegible. Presenta una copia más clara.'),
    soporte('d2', porId('s9'), 1, 'recipe-control.pdf', 'Cargado', -1),
    soporte('d3', porId('s10'), 1, 'constancia-examen.pdf', 'Validado', -12),
  ]
  for (const d of soportes) {
    const s = porId(d.solicitudId)
    s.historial.push({ fecha: d.cargadoEn, actorId: s.empleadoId, accion: `Soporte cargado (versión ${d.version})`, detalle: d.archivo.nombre })
    if (d.revisadoEn) s.historial.push({ fecha: d.revisadoEn, actorId: 'e1', accion: `Soporte ${d.estado.toLowerCase()}`, ...(d.observacion ? { detalle: d.observacion } : {}) })
  }

  const datos: Datos = {
    empleados: [
      emp('e1', 'Valeria Rojas', 'valeria.rojas', 'Gerente de RR. HH.', 'Recursos Humanos', 'admin', null, 1600, 18),
      { ...emp('e2', 'Luis Fernández', 'luis.fernandez', 'Analista de soporte', 'Tecnología', 'trabajador', 'e6', 9, 15), avatar: { color: 0, estilo: 1 } },
      emp('e3', 'Camila Torres', 'camila.torres', 'Ejecutiva comercial', 'Ventas', 'trabajador', 'e10', 8, 15),
      emp('e4', 'Andrés Medina', 'andres.medina', 'Contador', 'Finanzas', 'trabajador', 'e1', 900, 12),
      emp('e5', 'Mariana Silva', 'mariana.silva', 'Coordinadora logística', 'Operaciones', 'trabajador', 'e8', 720, 9),
      emp('e6', 'José Paredes', 'jose.paredes', 'Líder de desarrollo', 'Tecnología', 'supervisor', 'e1', 480, 14),
      emp('e7', 'Daniela Núñez', 'daniela.nunez', 'Analista de selección', 'Recursos Humanos', 'trabajador', 'e1', 18, 15),
      emp('e8', 'Ricardo Blanco', 'ricardo.blanco', 'Supervisor de almacén', 'Operaciones', 'supervisor', 'e1', 1300, 6),
      emp('e9', 'Sofía Herrera', 'sofia.herrera', 'Asesora de ventas', 'Ventas', 'trabajador', 'e10', 1000, 4, false),
      emp('e10', 'Gabriel Ortega', 'gabriel.ortega', 'Gerente de ventas', 'Ventas', 'supervisor', 'e1', 2100, 20),
      emp('e11', 'Elena Castro', 'elena.castro', 'Desarrolladora web', 'Tecnología', 'trabajador', 'e6', 600, 13),
      // Segunda cuenta de RR. HH.: permite probar la separación de funciones.
      emp('e12', 'Martín Salazar', 'martin.salazar', 'Analista de compensación', 'Recursos Humanos', 'admin', 'e1', 400, 15),
    ],
    solicitudes,
    inducciones,
    plantillas,
    reconocimientos,
    matrices,
    objetivos: objetivosDemo(ciclos),
    ciclos,
    evaluaciones: evaluacionesDemo(matrices, ciclos, configuracion.desempeno.categorias),
    planes: planesDemo(ciclos.find((c) => c.id === 'c-trimestre')!.inicio, ciclos.find((c) => c.id === 'c-mes')!.inicio),
    bonos: [],
    tasas: [], // sin tasas inventadas: RR. HH. registra la tasa BCV con su fuente
    verificaciones: [],
    compensaciones: [],
    postergaciones: postergacionesDemo(),
    estimaciones: [],
    distinciones: distincionesDemo(ciclos.find((c) => c.id === 'c-trimestre')!),
    incidencias: [
      { id: 'i1', empleadoId: 'e2', tipo: 'Reconocimiento', fecha: desdeHoy(-2), descripcion: 'Excelente disposición durante su primera semana.' },
      { id: 'i2', empleadoId: 'e11', tipo: 'Retardo', fecha: desdeHoy(-3), descripcion: 'Llegada 25 minutos después de la hora establecida.' },
      { id: 'i3', empleadoId: 'e5', tipo: 'Reconocimiento', fecha: desdeHoy(-8), descripcion: 'Mejora del proceso de despacho.' },
      { id: 'i4', empleadoId: 'e2', tipo: 'Retardo', fecha: desdeHoy(-10), descripcion: 'Llegada 15 minutos tarde por fallas de transporte.' },
      { id: 'i5', empleadoId: 'e8', tipo: 'Reposo', fecha: desdeHoy(-15), descripcion: 'Reposo de dos días, soporte consignado.' },
      { id: 'i6', empleadoId: 'e4', tipo: 'Reposo', fecha: desdeHoy(-40), descripcion: 'Reposo de un día, soporte consignado.' },
    ],
    soportes,
    ausencias: [], // se calculan según quién mira
    plantilla: {},
    configuracion,
    accesos: [],
    cargos: [],
  }
  datos.accesos = accesosDemo(datos.empleados)
  datos.cargos = [...new Set(datos.empleados.map((e) => e.cargo))].sort((a, b) => a.localeCompare(b, 'es'))
  datos.bonos = bonosDemo(datos)
  datos.compensaciones = compensacionesDemo(datos.empleados)
  return datos
}

