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
  /** Modo autenticado: ubicación del archivo en Supabase Storage (siempre en un bucket privado). */
  almacen?: { bucket: Bucket; ruta: string }
  /** Solo mientras se elige en el navegador, antes de subirlo. Nunca se guarda en la base. */
  contenido?: Blob
}

export type Bucket = 'soportes-permisos' | 'evidencias-induccion' | 'evidencias-desempeno' | 'documentos-reconocimientos'

/** Soporte documental. En la demostración solo se guardan los datos del archivo; en el modo autenticado, también el archivo. */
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
  vacaciones: ParametrosVacacionales
  bonos: {
    /**
     * Exige siempre que apruebe una persona distinta de quien calculó.
     * Si está desactivado, se exige solo cuando hay más de una persona activa en RR. HH.
     */
    separacionEstricta: boolean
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
  /** Planes de bonos: RR. HH. ve todos; cada persona, los que le aplican. */
  planes: PlanBono[]
  bonos: Bono[]
  tasas: Tasa[]
  verificaciones: Verificacion[]
  distinciones: Distincion[]
  /** Compensación: solo RR. HH. y la persona titular. */
  compensaciones: Compensacion[]
  postergaciones: Postergacion[]
  estimaciones: EstimacionVacacional[]
  incidencias: Incidencia[]
  soportes: Soporte[]
  ausencias: Ausencia[]
  /** Personal activo por departamento, solo de los departamentos al alcance. */
  plantilla: Partial<Record<Departamento, number>>
  configuracion: Configuracion
  /** Estado de la cuenta de acceso de cada ficha. Solo RR. HH. lo recibe. */
  accesos: Acceso[]
  /** Catálogo de cargos (para crear y editar fichas). */
  cargos: string[]
}

/* ---------- Cuentas y accesos (fase 4) ---------- */

export type EstadoAcceso = 'Sin cuenta' | 'Invitación pendiente' | 'Cuenta activa' | 'Acceso desactivado'
/** «sincronizar» vuelve a aplicar en Supabase Auth el bloqueo que indica la base (recuperación). */
export type AccionAcceso = 'invitar' | 'reenviar' | 'desactivar' | 'reactivar' | 'sincronizar'

export interface Acceso {
  empleadoId: string
  estado: EstadoAcceso
  /** false cuando RR. HH. desactivó el acceso (independiente de si la ficha está activa). */
  accesoActivo: boolean
  /** Fecha y hora ISO de la última invitación enviada, si existe. */
  invitacionEnviada: string | null
  invitacionVence: string | null
  /** Hubo una invitación que venció sin usarse (cuenta como «Sin cuenta»). */
  invitacionVencida: boolean
  ultimoAcceso: string | null
}

export type NuevoEmpleado = Pick<Empleado, 'nombre' | 'correo' | 'cargo' | 'departamento' | 'rol' | 'supervisorId' | 'ingreso' | 'diasVacaciones'>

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

/* ---------- Bonos y reconocimientos (fase 2F) ---------- */

export type CategoriaReconocimiento = 'Ordinario' | 'Inducción' | 'Objetivos' | 'Trabajo en equipo' | 'Calidad'
export type EstadoDistincion = 'Propuesto' | 'Validado' | 'Rechazado' | 'Anulado'

/** Reconocimiento propuesto por un supervisor o registrado por RR. HH. */
export interface Distincion {
  id: string
  empleadoId: string
  categoria: Exclude<CategoriaReconocimiento, 'Inducción'>
  titulo: string
  motivo: string
  /** Fecha del hecho reconocido. */
  fecha: string
  /** Período (AAAA-MM) al que corresponde. */
  periodo: string
  evidencia?: Archivo
  propuestoPor: string
  propuestoEn: string
  estado: EstadoDistincion
  revisadoPor?: string
  revisadoEn?: string
  justificacion?: string
  historial: Evento[]
}

export type TipoVariable = 'Desempeño' | 'Objetivos individuales' | 'Objetivos departamentales' | 'Reconocimientos ordinarios' | 'Reconocimientos de inducción' | 'Puntualidad'

export interface VariablePlan {
  id: string
  tipo: TipoVariable
  peso: number
  /** Reconocimientos: cantidad que equivale al 100 %. Puntualidad: retardos tolerados. */
  meta: number | null
  /** Solo Puntualidad: puntos de cumplimiento que resta cada retardo por encima de la tolerancia. */
  penalizacion: number | null
}

/** Período de cálculo de un bono, derivado de la periodicidad y la vigencia del plan. */
export interface PeriodoBono {
  desde: string
  hasta: string
  etiqueta: string
}

export type TipoAjuste = 'Corrección de datos del pago' | 'Pago complementario'

/** Ajuste posterior a un pago registrado. El registro original nunca se modifica. */
export interface AjustePago {
  fecha: string
  actorId: string
  tipo: TipoAjuste
  monto: number | null
  referencia: string
  motivo: string
}

export type TipoCondicion = 'Puntuación mínima' | 'Objetivos cumplidos (%)' | 'Reconocimientos mínimos' | 'Evaluación validada' | 'Evidencias presentadas' | 'Condición específica'

export interface CondicionPlan {
  id: string
  tipo: TipoCondicion
  valor: number | null
  descripcion: string
}

export type Modalidad = 'Proporcional' | 'Monto fijo' | 'Escala'
export interface Tramo { desde: number; porcentaje: number }
export type Moneda = 'USD' | 'Bs.'
export type Redondeo = 'Centavo' | 'Unidad' | 'Decena'
export type ModoRedondeo = 'Hacia abajo' | 'Al más cercano'

export interface PlanBono {
  id: string
  nombre: string
  descripcion: string
  alcance: AlcanceMatriz
  departamento: Departamento | null
  cargo: string | null
  empleadoId: string | null
  periodicidad: Periodicidad
  vigenciaDesde: string
  vigenciaHasta: string
  montoMaximo: number
  moneda: Moneda
  variables: VariablePlan[]
  condiciones: CondicionPlan[]
  modalidad: Modalidad
  /** Monto fijo: cumplimiento ponderado mínimo (%) para otorgar el monto máximo. */
  metaFija: number | null
  escala: Tramo[]
  redondeo: Redondeo
  modoRedondeo: ModoRedondeo
  revisor: 'Recursos Humanos'
  aprobador: 'Recursos Humanos (otra persona)'
  estado: EstadoMatriz
  version: number
  actualizada: string
}

export type CopiaPlan = Omit<PlanBono, 'estado' | 'actualizada'>

export interface Tasa {
  id: string
  /** Fecha desde la que rige. */
  fecha: string
  /** Bolívares por dólar, introducidos manualmente por RR. HH. */
  valor: number
  fuente: string
  registradaPor: string
  registradaEn: string
}

export type EstadoCondicion = 'Cumple' | 'No cumple' | 'Pendiente'

export interface ResultadoVariable {
  variableId: string
  tipo: TipoVariable
  peso: number
  cumplimiento: number | null
  aporte: number | null
  detalle: string
  elementos: string[]
  excluidos: string[]
}

export interface ResultadoCondicion {
  condicionId: string
  tipo: TipoCondicion
  descripcion: string
  estado: EstadoCondicion
  detalle: string
}

export type EstadoEstimacion = 'Pendiente de datos' | 'No elegible' | 'Elegible'

export interface Calculo {
  modo: 'Estimación' | 'Definitivo'
  provisional: boolean
  estado: EstadoEstimacion
  faltantes: string[]
  variables: ResultadoVariable[]
  condiciones: ResultadoCondicion[]
  cumplimiento: number | null
  /** Porcentaje del monto máximo según la modalidad. */
  porcentaje: number | null
  monto: number | null
  montoUsd: number | null
  montoBs: number | null
  /** Distingue ser elegible de alcanzar la meta monetaria: puede ser elegible con monto 0. */
  metaMonetaria: 'Con monto' | 'Meta no alcanzada' | null
  formula: string[]
}

export type EstadoBono = EstadoEstimacion | 'Calculado' | 'En revisión' | 'Aprobado' | 'Rechazado' | 'Anulado' | 'Pago registrado'

/** Cálculo definitivo: conserva una copia congelada del plan, la tasa y el desglose. */
export interface Bono {
  id: string
  planId: string
  periodo: PeriodoBono
  empleadoId: string
  plan: CopiaPlan
  calculo: Calculo
  tasa: Tasa | null
  estado: EstadoBono
  calculadoPor: string
  calculadoEn: string
  revisadoPor?: string
  revisadoEn?: string
  aprobadoPor?: string
  aprobadoEn?: string
  pago?: { fecha: string; referencia: string; actorId: string }
  anulado?: { fecha: string; actorId: string; motivo: string }
  reemplazaA?: string
  ajustes: AjustePago[]
  /** Objetivos y reconocimientos usados: no pueden alimentar otro bono del mismo período. */
  usos: string[]
  /** El supervisor ve el estado de su equipo, nunca los montos. */
  montosOcultos?: boolean
  historial: Evento[]
}

/** Verificación manual de una condición específica, hecha por RR. HH. */
export interface Verificacion {
  id: string
  planId: string
  condicionId: string
  empleadoId: string
  /** Inicio del período de cálculo verificado. */
  periodo: string
  cumple: boolean
  nota: string
  actorId: string
  fecha: string
}

export interface NuevaDistincion {
  empleadoId: string
  categoria: Distincion['categoria']
  titulo: string
  motivo: string
  fecha: string
  evidencia: Archivo | null
}

/* ---------- Vacaciones según la LOTTT (fase 2C) ---------- */

/**
 * Parámetros del cálculo vacacional. Los mínimos legales no se pueden reducir;
 * la empresa solo puede mejorarlos. Todo es referencial hasta una revisión laboral profesional.
 */
export interface ParametrosVacacionales {
  /** Art. 190: 15 días hábiles al cumplir el primer año. */
  diasBase: number
  /** Art. 190: un día adicional por cada año sucesivo. */
  incrementoAnual: number
  /** Art. 190: hasta 15 días adicionales (total 30). */
  maximoVacaciones: number
  /** Art. 192: mínimo 15 días de salario normal. */
  bonoBase: number
  bonoIncremento: number
  /** Art. 192: hasta un total de 30 días. */
  maximoBono: number
  /** Interpretación pendiente: cómo se cuenta «más un día por cada año» en el primer año. */
  criterioBonoPrimerAnio: 'Igual que vacaciones' | 'Literal'
  /** Salario diario = salario mensual ÷ divisor (interpretación habitual: 30). */
  divisorDiario: number
  /** Interpretación pendiente: pagar descansos y feriados comprendidos en el disfrute. */
  remunerarDescansos: boolean
  /** Art. 200: plazo máximo para el disfrute desde que nace el derecho. */
  plazoMeses: number
  /** Art. 199: acumulación hasta de dos períodos a solicitud del trabajador. */
  maximoAcumulados: number
  /** Beneficios contractuales de toda la empresa, por encima de la ley. */
  diasAdicionalesEmpresa: number
  bonoAdicionalEmpresa: number
  convenioEmpresa: string
}

export type ModalidadSalarial = 'Salario fijo mensual' | 'Comisión' | 'Unidad de obra' | 'Pieza' | 'Destajo'

/** Salario normal (art. 104) devengado en un mes. Las correcciones se agregan; no se borra el registro anterior. */
export interface SalarioMensual {
  mes: string
  monto: number
  registradoPor: string
  registradoEn: string
  nota: string
}

/** Condiciones de compensación con fecha de vigencia. */
export interface CondicionesCompensacion {
  vigenteDesde: string
  modalidad: ModalidadSalarial
  moneda: Moneda
  diasAdicionalesVacaciones: number
  diasAdicionalesBono: number
  convenio: string
  /** Art. 190 y ley especial: se mantiene en vacaciones; no forma parte del salario normal (art. 105). */
  alimentacionMensual: number | null
  /** Art. 193: comida o alojamiento como parte de la remuneración ordinaria. */
  comidaAlojamientoMensual: number | null
  registradoPor: string
  registradoEn: string
}

export interface AjusteSaldo {
  fecha: string
  actorId: string
  anterior: number
  nuevo: number
  motivo: string
}

export interface Compensacion {
  empleadoId: string
  condiciones: CondicionesCompensacion[]
  salarios: SalarioMensual[]
  ajustesSaldo: AjusteSaldo[]
}

export type MotivoPostergacion = 'Acumulación (art. 199)' | 'Vacaciones escolares (art. 199)'

export interface Postergacion {
  id: string
  empleadoId: string
  /** Año de servicio del período postergado. */
  periodo: number
  motivo: MotivoPostergacion
  justificacion: string
  solicitadaPorTrabajador: boolean
  fecha: string
  registradaPor: string
}

export interface ConceptoVacacional {
  concepto: string
  monto: number | null
  base: string
  /** Suma al costo adicional de la empresa (no sustituye salario que ya se paga). */
  costoAdicional: boolean
}

export interface CalculoVacacional {
  estado: 'Calculado' | 'Pendiente de información'
  faltantes: string[]
  pendientesValidacion: string[]
  advertencias: string[]
  antiguedad: { anios: number; meses: number; dias: number }
  periodo: { numero: number; desde: string; hasta: string; causadoEl: string } | null
  dias: { vacacionesLegales: number; vacacionesAdicionales: number; vacaciones: number; bonoLegal: number; bonoAdicional: number; bono: number }
  disfrute: { inicio: string; dias: number; fin: string; reintegro: string; descansos: number; feriados: number; remunerables: number } | null
  salario: { modalidad: ModalidadSalarial; metodo: string; meses: { mes: string; monto: number }[]; mensual: number; diario: number } | null
  moneda: Moneda
  conceptos: ConceptoVacacional[]
  total: number | null
  costoAdicional: number | null
  totalUsd: number | null
  totalBs: number | null
  alimentacion: string
  formula: string[]
}

export interface EntradaVacacional {
  empleadoId: string
  periodo: number
  inicio: string
  dias: number
  /** El bono vacacional se paga una sola vez por período, con la primera fracción del disfrute. */
  incluyeBono: boolean
}

/** Estimación revisada y congelada: conserva fórmula, salario, antigüedad, parámetros, calendario y tasa. */
export interface EstimacionVacacional {
  id: string
  entrada: EntradaVacacional
  calculo: CalculoVacacional
  parametros: ParametrosVacacionales
  calendario: { diasLaborables: number[]; feriados: Feriado[] }
  condiciones: CondicionesCompensacion | null
  tasa: Tasa | null
  creadaPor: string
  creadaEn: string
  estado: 'Revisada' | 'Anulada'
  anulada?: { fecha: string; actorId: string; motivo: string }
}
