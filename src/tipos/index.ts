export type Rol = 'trabajador' | 'supervisor' | 'admin'
export type Departamento = 'Recursos Humanos' | 'Tecnología' | 'Ventas' | 'Finanzas' | 'Operaciones'
export type EstadoSolicitud = 'Pendiente' | 'Aprobada' | 'Rechazada'
export type TipoPermiso = 'Permiso personal' | 'Permiso médico' | 'Permiso por estudios' | 'Permiso por duelo'
export type TipoSolicitud = 'Vacaciones' | TipoPermiso
export type Categoria = 'Vacaciones' | 'Permiso'
export type TipoIncidencia = 'Retardo' | 'Reposo' | 'Reconocimiento'

/** personal: lo propio de quien inicia sesión. gestion: la vista de Recursos Humanos. */
export type Modo = 'personal' | 'gestion'

export interface Empleado {
  id: string
  nombre: string
  correo: string
  cargo: string
  departamento: Departamento
  rol: Rol
  supervisorId: string | null
  ingreso: string
  diasVacaciones: number
  activo: boolean
  /** Personaje elegido por la persona para su ruta de inducción. */
  avatar?: Avatar
}

export interface Avatar {
  color: number // índice de la paleta de personajes
  estilo: number // 0 a 3: peinado o accesorio
}

/** Una acción registrada en la línea de tiempo de una solicitud. */
export interface Evento {
  fecha: string // fecha y hora ISO
  actorId: string
  accion: string
  detalle?: string
}

export interface Solicitud {
  id: string
  empleadoId: string
  tipo: TipoSolicitud
  desde: string
  hasta: string
  motivo: string
  estado: EstadoSolicitud
  creada: string
  urgente: boolean
  /** Agrupa los períodos de unas vacaciones fraccionadas. */
  planId?: string
  resueltaPor?: string
  comentario?: string
  historial: Evento[]
}

export type EstadoSoporte = 'Cargado' | 'En revisión' | 'Validado' | 'Rechazado'
export type EstadoDocumental = 'No requerido' | 'Pendiente' | 'Cargado' | 'En revisión' | 'Validado' | 'Rechazado' | 'Vencido'

export interface Archivo {
  nombre: string
  tamano: number
  tipo: string
}

/** Soporte documental. En esta fase solo se guardan los datos del archivo, no su contenido. */
export interface Soporte {
  id: string
  solicitudId: string
  empleadoId: string
  version: number
  archivo: Archivo
  cargadoEn: string
  fueraDePlazo: boolean
  estado: EstadoSoporte
  observacion?: string
  revisadoPor?: string
  revisadoEn?: string
}

export interface ConfigPermiso {
  tipo: TipoPermiso
  requiereSoporte: boolean
  documento: string
  /** Días naturales, después del fin del permiso, para presentar el soporte. */
  plazoDias: number
  /** Protegido: la cobertura nunca lo bloquea y admite fechas pasadas. */
  protegido: boolean
  retroactivoDias: number
}

export interface Feriado {
  fecha: string
  nombre: string
  origen: 'Nacional' | 'Empresa'
}

/** Porcentajes mínimos de personal disponible. */
export interface Umbral {
  atencion: number
  critica: number
}

export interface CategoriaDesempeno {
  nombre: string
  /** Puntuación mínima (0 a 100) para pertenecer a la categoría. */
  minimo: number
}

export interface Configuracion {
  /** 0 = domingo … 6 = sábado. */
  diasLaborables: number[]
  feriados: Feriado[]
  permisos: ConfigPermiso[]
  umbrales: Record<Departamento, Umbral>
  desempeno: {
    categorias: CategoriaDesempeno[]
    /** Requisito preliminar de puntuación para bonos (fase 2F). No es una aprobación. */
    umbralBono: number
  }
  induccion: {
    /** Correcciones máximas para obtener Onboarding Estrella. */
    maxCorrecciones: number
  }
}

/**
 * Ausencia visible en calendarios y cálculos de cobertura.
 * Nunca incluye el motivo ni el tipo de permiso; los identificadores
 * se omiten cuando la persona no debe saber de quién se trata.
 */
export interface Ausencia {
  id: string
  solicitudId: string | null
  empleadoId: string | null
  departamento: Departamento
  categoria: Categoria
  estado: 'Pendiente' | 'Aprobada'
  desde: string
  hasta: string
}

/** Lo que una persona puede ver después de aplicar las reglas de acceso. */
export interface Datos {
  empleados: Empleado[]
  solicitudes: Solicitud[]
  inducciones: RutaInduccion[]
  /** Solo RR. HH. recibe las plantillas. */
  plantillas: PlantillaInduccion[]
  reconocimientos: Reconocimiento[]
  /** Solo RR. HH. recibe las matrices; los demás ven la copia guardada en cada evaluación. */
  matrices: Matriz[]
  objetivos: Objetivo[]
  ciclos: Ciclo[]
  evaluaciones: Evaluacion[]
  incidencias: Incidencia[]
  soportes: Soporte[]
  ausencias: Ausencia[]
  /** Personal activo por departamento, solo de los departamentos al alcance. */
  plantilla: Partial<Record<Departamento, number>>
  configuracion: Configuracion
}

/* ---------- Inducción (fase 2D) ---------- */

export type Revisor = 'Recursos Humanos' | 'Supervisor y RR. HH.'

export interface TareaPlantilla {
  id: string
  titulo: string
  descripcion: string
  /** Qué evidencia se exige. Vacío: no requiere evidencia. */
  evidencia: string
  /** Documento personal: el supervisor no ve la evidencia. */
  restringida: boolean
}

export interface EtapaPlantilla {
  id: string
  /** Día de la ruta (1 a 30) en que vence la etapa. */
  dia: number
  nombre: string
  objetivo: string
  explicacion: string
  instrucciones: string
  criterios: string[]
  revisor: Revisor
  tareas: TareaPlantilla[]
}

export interface PlantillaInduccion {
  id: string
  nombre: string
  descripcion: string
  /** null: aplica a todos. */
  departamento: Departamento | null
  cargo: string | null
  etapas: EtapaPlantilla[]
  actualizada: string
}

/**
 * Pendiente → Realizada (la marca el trabajador) → Validada (RR. HH.).
 * Si RR. HH. la rechaza pasa a Corrección y el trabajador vuelve a entregarla.
 */
export type EstadoTarea = 'Pendiente' | 'Realizada' | 'Validada' | 'Corrección'

export interface ObservacionTarea {
  fecha: string
  actorId: string
  texto: string
  /** El supervisor confirma que la tarea se cumplió. */
  conformidad: boolean
  archivo?: Archivo
}

export interface TareaRuta extends TareaPlantilla {
  estado: EstadoTarea
  entregadaEn?: string
  nota?: string
  archivo?: Archivo
  validadaPor?: string
  validadaEn?: string
  /** Última observación de RR. HH. al validar o rechazar. */
  observacion?: string
  correcciones: number
  observaciones: ObservacionTarea[]
}

export interface EtapaRuta extends Omit<EtapaPlantilla, 'tareas'> {
  tareas: TareaRuta[]
}

export type Atribuible = 'Recursos Humanos' | 'Supervisor' | 'Ausencia protegida' | 'Otro'

export interface Extension {
  fecha: string
  actorId: string
  dias: number
  atribuible: Atribuible
  motivo: string
}

/** Copia de la plantilla asignada: si la plantilla cambia, la ruta en curso no se altera. */
export interface RutaInduccion {
  id: string
  empleadoId: string
  plantillaId: string
  plantillaNombre: string
  inicio: string
  /** Grupo de incorporación comparable, por ejemplo 2026-11. */
  cohorte: string
  etapas: EtapaRuta[]
  extensiones: Extension[]
  historial: Evento[]
}

export type TipoReconocimiento = 'Campeón de inducción' | 'Onboarding Estrella' | 'Inducción completada'

export interface Reconocimiento {
  id: string
  empleadoId: string
  tipo: TipoReconocimiento
  rutaId: string
  cohorte: string
  fecha: string
  detalle: string
  /** Preparado para el módulo de bonos (fase 2F). No se calcula ningún pago. */
  bono: 'Pendiente de la fase 2F'
  anulado?: { fecha: string; actorId: string; motivo: string }
}

export interface Incidencia {
  id: string
  empleadoId: string
  tipo: TipoIncidencia
  fecha: string
  descripcion: string
}

export interface Periodo {
  desde: string
  hasta: string
}

export type CambiosEmpleado = Pick<Empleado, 'nombre' | 'cargo' | 'departamento' | 'supervisorId' | 'diasVacaciones' | 'activo'>
export interface NuevaRuta { empleadoId: string; plantillaId: string; inicio: string }
export type NuevaIncidencia = Omit<Incidencia, 'id'>
export type AccionRevision = 'iniciar' | 'validar' | 'rechazar'

/* ---------- Desempeño (fase 2E) ---------- */

export type TipoIndicador = 'Cuantitativo' | 'Cualitativo'
export type Sentido = 'Mayor es mejor' | 'Menor es mejor'
export type Responsable = 'Supervisor directo' | 'Recursos Humanos'

export interface Indicador {
  id: string
  nombre: string
  descripcion: string
  objetivo: string
  tipo: TipoIndicador
  unidad: string
  /** Solo cuantitativos: valor objetivo y sentido de la medición. */
  meta: number | null
  sentido: Sentido
  /** Ponderación en porcentaje. La matriz debe sumar 100. */
  peso: number
  criterio: string
  evidencia: string
  responsable: Responsable
}

export type AlcanceMatriz = 'General' | 'Departamento' | 'Cargo' | 'Empleado'
export type EstadoMatriz = 'Borrador' | 'Activa' | 'Archivada'

export interface Matriz {
  id: string
  nombre: string
  descripcion: string
  alcance: AlcanceMatriz
  departamento: Departamento | null
  cargo: string | null
  empleadoId: string | null
  estado: EstadoMatriz
  version: number
  actualizada: string
  indicadores: Indicador[]
}

/** Copia congelada de la matriz dentro de cada evaluación. */
export type CopiaMatriz = Pick<Matriz, 'id' | 'nombre' | 'version' | 'indicadores'>

export type AlcanceObjetivo = 'Empleado' | 'Cargo' | 'Departamento'
export type EstadoObjetivo = 'Pendiente' | 'En progreso' | 'Cumplido' | 'Vencido'

export interface AvanceObjetivo {
  fecha: string
  actorId: string
  valor: number
  observacion: string
}

export interface EvidenciaObjetivo {
  fecha: string
  actorId: string
  archivo: Archivo
  nota: string
}

export interface Objetivo {
  id: string
  titulo: string
  descripcion: string
  alcance: AlcanceObjetivo
  empleadoId: string | null
  cargo: string | null
  departamento: Departamento | null
  unidad: string
  meta: number
  sentido: Sentido
  alcanzado: number
  limite: string
  creadoPor: string
  avances: AvanceObjetivo[]
  evidencias: EvidenciaObjetivo[]
}

export type Periodicidad = 'Mensual' | 'Trimestral' | 'Semestral' | 'Anual'

export interface Ciclo {
  id: string
  nombre: string
  periodicidad: Periodicidad
  inicio: string
  cierre: string
  estado: 'Abierto' | 'Cerrado'
  /** Quién evalúa y quién valida en este ciclo. */
  evaluador: 'Supervisor directo'
  validador: 'Recursos Humanos'
}

export type EstadoEvaluacion = 'Pendiente' | 'En progreso' | 'Enviada' | 'Devuelta' | 'Validada' | 'Cerrada'

export interface Calificacion {
  indicadorId: string
  /** Cualitativo: nivel de 1 a 5. */
  nota: number | null
  /** Cuantitativo: resultado alcanzado. */
  alcanzado: number | null
  comentario: string
  archivo?: Archivo
}

export interface ResultadoIndicador {
  indicadorId: string
  /** Puntos de 0 a 100 del indicador. */
  puntos: number
  /** Aporte ponderado al total. */
  aporte: number
  regla: string
}

export interface Resultado {
  puntuacion: number
  categoria: string
  detalle: ResultadoIndicador[]
}

export interface Envio {
  fecha: string
  actorId: string
  calificaciones: Calificacion[]
  resultado: Resultado
}

export interface ObservacionTrabajador {
  fecha: string
  texto: string
  respuesta?: { fecha: string; actorId: string; texto: string }
}

export interface Evaluacion {
  id: string
  cicloId: string
  empleadoId: string
  evaluadorId: string
  matriz: CopiaMatriz
  estado: EstadoEvaluacion
  calificaciones: Calificacion[]
  fortalezas: string
  mejoras: string
  observaciones: string
  /** Resultado del último envío. RR. HH. no puede modificarlo: solo validar o devolver. */
  resultado: Resultado | null
  envios: Envio[]
  validadaPor?: string
  validadaEn?: string
  cerradaPor?: string
  cerradaEn?: string
  observacionesTrabajador: ObservacionTrabajador[]
  historial: Evento[]
}

export interface Borrador {
  calificaciones: Calificacion[]
  fortalezas: string
  mejoras: string
  observaciones: string
}
