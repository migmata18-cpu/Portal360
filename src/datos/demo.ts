// Datos completamente ficticios. Se reemplazarán por Supabase.
import { esLaborable } from '@/dominio/calendario'
import { crearConfiguracion } from '@/dominio/configuracion'
import type { Configuracion, Datos, Departamento, Empleado, EstadoSolicitud, Rol, Solicitud, Soporte, Tarea, TipoSolicitud } from '@/tipos'
import { desdeHoy, sumarDias } from '@/utilidades/fechas'

export const CUENTAS_DEMO = [
  { id: 'e2', rol: 'Trabajador', detalle: 'Luis Fernández, analista de soporte' },
  { id: 'e6', rol: 'Supervisor', detalle: 'José Paredes, líder de desarrollo' },
  { id: 'e1', rol: 'Recursos Humanos', detalle: 'Valeria Rojas, gerente de RR. HH.' },
] as const

const emp = (
  id: string, nombre: string, usuario: string, cargo: string, departamento: Departamento,
  rol: Rol, supervisorId: string | null, antiguedad: number, diasVacaciones: number, activo = true,
): Empleado => ({
  id, nombre, correo: `${usuario}@portal360.example`, cargo, departamento, rol, supervisorId,
  ingreso: desdeHoy(-antiguedad), diasVacaciones, activo,
})

const PLAN: [string, string][] = [
  ['Completar datos personales', 'Revisa y confirma los datos de tu ficha.'],
  ['Leer el manual de convivencia', 'Conoce las normas y los valores de la empresa.'],
  ['Conocer al equipo', 'Reunión de bienvenida con tu departamento.'],
  ['Curso de seguridad laboral', 'Completa la formación introductoria.'],
  ['Definir objetivos iniciales', 'Acuerda con tu supervisor las metas del primer mes.'],
]

const plan = (empleadoId: string, completadas: number, inicio: number): Tarea[] =>
  PLAN.map(([titulo, descripcion], i) => ({
    id: `${empleadoId}-t${i}`, empleadoId, titulo, descripcion,
    limite: desdeHoy(inicio + i * 4), completada: i < completadas,
  }))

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

  return {
    empleados: [
      emp('e1', 'Valeria Rojas', 'valeria.rojas', 'Gerente de RR. HH.', 'Recursos Humanos', 'admin', null, 1600, 18),
      emp('e2', 'Luis Fernández', 'luis.fernandez', 'Analista de soporte', 'Tecnología', 'trabajador', 'e6', 14, 15),
      emp('e3', 'Camila Torres', 'camila.torres', 'Ejecutiva comercial', 'Ventas', 'trabajador', 'e10', 8, 15),
      emp('e4', 'Andrés Medina', 'andres.medina', 'Contador', 'Finanzas', 'trabajador', 'e1', 900, 12),
      emp('e5', 'Mariana Silva', 'mariana.silva', 'Coordinadora logística', 'Operaciones', 'trabajador', 'e8', 720, 9),
      emp('e6', 'José Paredes', 'jose.paredes', 'Líder de desarrollo', 'Tecnología', 'supervisor', 'e1', 480, 14),
      emp('e7', 'Daniela Núñez', 'daniela.nunez', 'Analista de selección', 'Recursos Humanos', 'trabajador', 'e1', 21, 15),
      emp('e8', 'Ricardo Blanco', 'ricardo.blanco', 'Supervisor de almacén', 'Operaciones', 'supervisor', 'e1', 1300, 6),
      emp('e9', 'Sofía Herrera', 'sofia.herrera', 'Asesora de ventas', 'Ventas', 'trabajador', 'e10', 1000, 4, false),
      emp('e10', 'Gabriel Ortega', 'gabriel.ortega', 'Gerente de ventas', 'Ventas', 'supervisor', 'e1', 2100, 20),
      emp('e11', 'Elena Castro', 'elena.castro', 'Desarrolladora web', 'Tecnología', 'trabajador', 'e6', 600, 13),
    ],
    solicitudes,
    tareas: [...plan('e2', 2, -9), ...plan('e3', 1, -1), ...plan('e7', 5, -18)],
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
  }
}

