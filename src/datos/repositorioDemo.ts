// Implementación en memoria. Aplica las mismas reglas que tendrá la base de datos.
import { crearDatosDemo } from '@/datos/demo'
import { diasHabiles } from '@/dominio/calendario'
import { esProtegido, validarConfiguracion } from '@/dominio/configuracion'
import { fechaLimite, puedeCargar, transicion, validarArchivo, versiones } from '@/dominio/documentos'
import {
  crearRuta, diasSolapados, faltaConformidad, reconocimientosNuevos, rutaCompleta, transicionTarea, validarPlantilla,
} from '@/dominio/induccion'
import {
  calcular, copiaDe, definitiva, matrizSugerida, transicionEvaluacion, validarCiclo, validarEnvio, validarMatriz, validarObjetivo, validarValores,
} from '@/dominio/desempeno'
import { calcularBono, contextoDe, copiaPlan, errorSeparacion, periodosDe, planAplica, tasaVigente, transicionBono, usosDe, validarPlanBono, validarTasa } from '@/dominio/bonos'
import { errorAccionAcceso, errorCambioRol, estadoAcceso, HORAS_INVITACION, validarNuevoEmpleado, type Invitacion } from '@/dominio/accesos'
import { datosVisibles, esGestor, validarSupervisor } from '@/dominio/permisos'
import { calcularVacaciones, calendarioDe, condicionesEn, saldosVacacionales } from '@/dominio/vacaciones'
import { validarPlan, validarSolicitud } from '@/dominio/solicitudes'
import type { Acceso, Bono, Borrador, Compensacion, Datos, Distincion, Empleado, Evaluacion, Evento, RutaInduccion, Solicitud } from '@/tipos'
import { ahora, desdeHoy, hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { AccesoDenegado, ErrorPortal, type Repositorio } from './repositorio'

export function crearRepositorioDemo(inicial: Datos = crearDatosDemo()): Repositorio {
  const datos = structuredClone(inicial)

  // Cuentas simuladas (fase 4). Nunca se envían correos: solo se registra el estado.
  interface Cuenta { vinculada: boolean; accesoActivo: boolean; invitacion: Invitacion | null; ultimoAcceso: string | null }
  const cuentas = new Map<string, Cuenta>((inicial.accesos ?? []).map((a) => [a.empleadoId, {
    vinculada: a.estado === 'Cuenta activa' || (a.estado === 'Acceso desactivado' && !!a.ultimoAcceso),
    accesoActivo: a.accesoActivo,
    invitacion: a.invitacionEnviada && a.invitacionVence ? { enviada: a.invitacionEnviada, vence: a.invitacionVence, abierta: a.estado === 'Invitación pendiente' } : null,
    ultimoAcceso: a.ultimoAcceso,
  }]))
  const cuenta = (id: string): Cuenta => {
    let c = cuentas.get(id)
    if (!c) { c = { vinculada: false, accesoActivo: true, invitacion: null, ultimoAcceso: null }; cuentas.set(id, c) }
    return c
  }
  const accesoDe = (e: Empleado): Acceso => {
    const c = cuenta(e.id)
    const ahoraFecha = new Date()
    const inv = c.invitacion
    return {
      empleadoId: e.id, estado: estadoAcceso(e.activo, c.accesoActivo, c.vinculada, inv, ahoraFecha), accesoActivo: c.accesoActivo,
      invitacionEnviada: inv?.enviada ?? null, invitacionVence: inv?.vence ?? null,
      invitacionVencida: !!inv?.abierta && new Date(inv.vence) <= ahoraFecha, ultimoAcceso: c.ultimoAcceso,
    }
  }

  const actor = (id: string): Empleado => {
    const usuario = datos.empleados.find((e) => e.id === id)
    if (!usuario?.activo) throw new ErrorPortal('Tu cuenta no está activa.')
    if (!cuenta(id).accesoActivo) throw new AccesoDenegado('Tu acceso a Portal360 está desactivado.')
    return usuario
  }
  const gestor = (id: string) => {
    const usuario = actor(id)
    if (!esGestor(usuario)) throw new ErrorPortal('Esta acción es exclusiva de Recursos Humanos.')
    return usuario
  }
  const empleadoActivo = (id: string) => {
    const empleado = datos.empleados.find((e) => e.id === id)
    if (!empleado?.activo) throw new ErrorPortal('El empleado no existe o está inactivo.')
    return empleado
  }
  const registrar = (s: Solicitud, actorId: string, accion: string, detalle?: string) => {
    const evento: Evento = { fecha: ahora(), actorId, accion, ...(detalle ? { detalle } : {}) }
    s.historial = [...s.historial, evento]
  }
  const nueva = (yo: Empleado, campos: Pick<Solicitud, 'tipo' | 'desde' | 'hasta' | 'motivo' | 'urgente'> & { planId?: string }): Solicitud => {
    const s: Solicitud = { ...campos, motivo: campos.motivo.trim(), id: crypto.randomUUID(), empleadoId: yo.id, estado: 'Pendiente', creada: hoy(), historial: [] }
    registrar(s, yo.id, 'Solicitud enviada', campos.urgente ? 'Marcada como urgente' : undefined)
    return s
  }
  const propiasDe = (id: string) => datos.solicitudes.filter((s) => s.empleadoId === id)

  const anotar = (r: RutaInduccion, actorId: string, accion: string, detalle?: string) => {
    r.historial = [...r.historial, { fecha: ahora(), actorId, accion, ...(detalle ? { detalle } : {}) }]
  }
  const rutaYTarea = (rutaId: string, tareaId: string) => {
    const ruta = datos.inducciones.find((r) => r.id === rutaId)
    const etapa = ruta?.etapas.find((e) => e.tareas.some((t) => t.id === tareaId))
    const tarea = etapa?.tareas.find((t) => t.id === tareaId)
    if (!ruta || !etapa || !tarea) throw new ErrorPortal('La tarea no existe.')
    return { ruta, etapa, tarea }
  }
  // Cada reconocimiento se registra una sola vez, aunque luego se anule.
  const otorgarReconocimientos = () => {
    for (const n of reconocimientosNuevos(datos.inducciones, datos.reconocimientos, datos.configuracion.induccion.maxCorrecciones)) {
      datos.reconocimientos = [...datos.reconocimientos, { ...n, id: crypto.randomUUID(), fecha: ahora(), bono: 'Pendiente de la fase 2F' }]
      anotar(datos.inducciones.find((r) => r.id === n.rutaId)!, 'sistema', 'Reconocimiento otorgado', n.tipo)
    }
  }
  const evaluacion = (id: string) => {
    const e = datos.evaluaciones.find((x) => x.id === id)
    if (!e) throw new ErrorPortal('La evaluación no existe.')
    return e
  }
  const cicloAbierto = (e: Evaluacion) => {
    if (datos.ciclos.find((c) => c.id === e.cicloId)?.estado !== 'Abierto') throw new ErrorPortal('El ciclo está cerrado: la evaluación ya no admite cambios.')
  }
  const anotarEv = (e: Evaluacion, actorId: string, accion: string, detalle?: string) => {
    e.historial = [...e.historial, { fecha: ahora(), actorId, accion, ...(detalle ? { detalle } : {}) }]
  }
  /** Solo evalúa el supervisor asignado, y solo mientras siga siendo el supervisor directo. */
  const comoEvaluador = (usuarioId: string, e: Evaluacion) => {
    const yo = actor(usuarioId)
    if (e.empleadoId === yo.id) throw new ErrorPortal('Nadie puede evaluarse a sí mismo.')
    const empleado = datos.empleados.find((x) => x.id === e.empleadoId)
    if (e.evaluadorId !== yo.id || empleado?.supervisorId !== yo.id) throw new ErrorPortal('Solo el supervisor directo asignado puede evaluar a esta persona.')
    cicloAbierto(e)
    return yo
  }
  const aplicarBorrador = (e: Evaluacion, b: Borrador) => {
    const error = validarValores(e.matriz, b.calificaciones)
    if (error) throw new ErrorPortal(error)
    if ([b.fortalezas, b.mejoras, b.observaciones].some((t) => t.length > 1000)) throw new ErrorPortal('Cada texto admite hasta 1000 caracteres.')
    e.calificaciones = structuredClone(b.calificaciones).map((c) => ({ ...c, comentario: c.comentario.trim(), ...(c.archivo ? { archivo: validarAdjunto(c.archivo) } : {}) }))
    Object.assign(e, { fortalezas: b.fortalezas.trim(), mejoras: b.mejoras.trim(), observaciones: b.observaciones.trim() })
  }
  const puedeGestionarObjetivo = (yo: Empleado, empleadoId: string | null) =>
    esGestor(yo) || (!!empleadoId && datos.empleados.find((e) => e.id === empleadoId)?.supervisorId === yo.id)

  const bono = (id: string) => {
    const b = datos.bonos.find((x) => x.id === id)
    if (!b) throw new ErrorPortal('El bono no existe.')
    return b
  }
  const anotarBono = (b: Bono, actorId: string, accion: string, detalle?: string) => {
    b.historial = [...b.historial, { fecha: ahora(), actorId, accion, ...(detalle ? { detalle } : {}) }]
  }
  const anotarDistincion = (x: Distincion, actorId: string, accion: string, detalle?: string) => {
    x.historial = [...x.historial, { fecha: ahora(), actorId, accion, ...(detalle ? { detalle } : {}) }]
  }
  const personasRRHH = () => datos.empleados.filter((e) => esGestor(e)).length

  const compensacionDe = (empleadoId: string): Compensacion => {
    let c = datos.compensaciones.find((x) => x.empleadoId === empleadoId)
    if (!c) { c = { empleadoId, condiciones: [], salarios: [], ajustesSaldo: [] }; datos.compensaciones = [...datos.compensaciones, c] }
    return c
  }
  /** Nadie gestiona su propia compensación ni sus propias vacaciones desde RR. HH. */
  const gestorDeOtro = (usuarioId: string, empleadoId: string) => {
    const yo = gestor(usuarioId)
    if (yo.id === empleadoId) throw new ErrorPortal('No puedes gestionar tu propia compensación ni tus propias vacaciones.')
    return yo
  }

  const validarAdjunto = (archivo: { nombre: string; tamano: number; tipo: string } | null) => {
    const error = archivo && validarArchivo(archivo)
    if (error) throw new ErrorPortal(error)
    // La demostración guarda solo los datos del archivo, nunca su contenido.
    return archivo ? { nombre: archivo.nombre.trim(), tamano: archivo.tamano, tipo: archivo.tipo } : undefined
  }

  return {
    async cargar(usuarioId) {
      // Igual que la base: una cuenta con el acceso desactivado no recibe ningún dato.
      if (cuentas.has(usuarioId) && !cuenta(usuarioId).accesoActivo)
        throw new AccesoDenegado('Tu acceso a Portal360 fue desactivado. Comunícate con Recursos Humanos.')
      datos.accesos = datos.empleados.map(accesoDe)
      return structuredClone(datosVisibles(datos, usuarioId))
    },

    async crearEmpleado(usuarioId, nuevo) {
      gestor(usuarioId)
      const limpio = { ...nuevo, nombre: nuevo.nombre.trim(), correo: nuevo.correo.trim().toLowerCase() }
      const primero = Object.values(validarNuevoEmpleado(limpio, datos.empleados, datos.cargos, hoy()))[0]
      if (primero) throw new ErrorPortal(primero)
      const id = crypto.randomUUID()
      datos.empleados = [...datos.empleados, { ...limpio, id, activo: true }]
      cuentas.set(id, { vinculada: false, accesoActivo: true, invitacion: null, ultimoAcceso: null })
    },

    async cambiarRol(usuarioId, id, rol) {
      const yo = gestor(usuarioId)
      const error = errorCambioRol(yo.id, id, rol, datos.empleados)
      if (error) throw new ErrorPortal(error)
      datos.empleados = datos.empleados.map((e) => (e.id === id ? { ...e, rol } : e))
    },

    async gestionarAcceso(usuarioId, empleadoId, accion, motivo) {
      const yo = gestor(usuarioId)
      const empleado = datos.empleados.find((e) => e.id === empleadoId)
      if (!empleado) throw new ErrorPortal('La ficha no existe.')
      const c = cuenta(empleadoId)
      const ahoraFecha = new Date()
      const error = errorAccionAcceso({ accion, actorId: yo.id, empleado, accesoActivo: c.accesoActivo, vinculada: c.vinculada, invitacion: c.invitacion, motivo, ahora: ahoraFecha })
      if (error) throw new ErrorPortal(error)
      if (accion === 'sincronizar') return // la demostración no tiene Supabase Auth: no hay nada que sincronizar
      if (accion === 'invitar' || accion === 'reenviar') {
        c.invitacion = { enviada: ahoraFecha.toISOString(), vence: new Date(ahoraFecha.getTime() + HORAS_INVITACION * 3_600_000).toISOString(), abierta: true }
      } else {
        c.accesoActivo = accion === 'reactivar'
        if (!c.accesoActivo && c.invitacion) c.invitacion = { ...c.invitacion, abierta: false }
      }
    },

    async guardarEmpleado(usuarioId, id, cambios) {
      const yo = gestor(usuarioId)
      const actual = datos.empleados.find((e) => e.id === id)
      if (!actual) throw new ErrorPortal('La ficha no existe.')
      if (id === yo.id && (cambios.activo !== actual.activo || cambios.diasVacaciones !== actual.diasVacaciones))
        throw new ErrorPortal('No puedes cambiar tu propio estado ni tu saldo de vacaciones.')
      const errorSupervisor = validarSupervisor(id, cambios.supervisorId, datos.empleados)
      if (errorSupervisor) throw new ErrorPortal(errorSupervisor)
      if (!cambios.activo && actual.activo && datos.empleados.some((e) => e.supervisorId === id && e.activo))
        throw new ErrorPortal('Reasigna primero a las personas que supervisa.')
      datos.empleados = datos.empleados.map((e) => (e.id === id ? { ...e, ...cambios } : e))
    },

    // Nunca se bloquea por soportes pendientes ni por cobertura.
    async crearSolicitud(usuarioId, campos) {
      const yo = actor(usuarioId)
      const errores = validarSolicitud(campos, yo, propiasDe(yo.id), datos.configuracion)
      const primero = Object.values(errores)[0]
      if (primero) throw new ErrorPortal(primero)
      datos.solicitudes = [nueva(yo, { ...campos, urgente: campos.tipo !== 'Vacaciones' && campos.urgente }), ...datos.solicitudes]
    },

    async planificarVacaciones(usuarioId, periodos, motivo) {
      const yo = actor(usuarioId)
      if (periodos.length < 1 || periodos.length > 3) throw new ErrorPortal('Planifica entre 1 y 3 períodos.')
      const errores = validarPlan(periodos, motivo, yo, propiasDe(yo.id), datos.configuracion)
      const i = errores.findIndex((e) => Object.keys(e).length)
      if (i >= 0) throw new ErrorPortal(`Período ${i + 1}: ${Object.values(errores[i])[0]}`)
      const planId = periodos.length > 1 ? crypto.randomUUID() : undefined
      const creadas = periodos.map((p) => nueva(yo, { tipo: 'Vacaciones', ...p, motivo, urgente: false, ...(planId ? { planId } : {}) }))
      datos.solicitudes = [...creadas, ...datos.solicitudes]
    },

    async resolverSolicitud(usuarioId, id, aprobar, comentario) {
      const yo = gestor(usuarioId)
      const solicitud = datos.solicitudes.find((s) => s.id === id)
      if (!solicitud || solicitud.estado !== 'Pendiente') throw new ErrorPortal('La solicitud ya no está pendiente.')
      if (solicitud.empleadoId === yo.id) throw new ErrorPortal('No puedes resolver tu propia solicitud.')
      if (!aprobar && comentario.trim().length < 5) throw new ErrorPortal('Explica el motivo del rechazo.')
      if (aprobar && solicitud.tipo === 'Vacaciones') {
        const dias = diasHabiles(solicitud.desde, solicitud.hasta, datos.configuracion)
        const empleado = datos.empleados.find((e) => e.id === solicitud.empleadoId)
        if (!empleado || empleado.diasVacaciones < dias)
          throw new ErrorPortal(`No hay saldo suficiente: quedan ${empleado?.diasVacaciones ?? 0} días.`)
        datos.empleados = datos.empleados.map((e) => (e.id === empleado.id ? { ...e, diasVacaciones: e.diasVacaciones - dias } : e))
      }
      solicitud.estado = aprobar ? 'Aprobada' : 'Rechazada'
      solicitud.resueltaPor = yo.id
      solicitud.comentario = comentario.trim() || undefined
      registrar(solicitud, yo.id, aprobar ? 'Solicitud aprobada' : 'Solicitud rechazada', comentario.trim() || undefined)
      // Una ausencia protegida nunca penaliza la inducción: amplía los plazos de forma automática.
      if (aprobar && esProtegido(solicitud.tipo, datos.configuracion)) {
        for (const r of datos.inducciones.filter((x) => x.empleadoId === solicitud.empleadoId && !rutaCompleta(x))) {
          const dias = diasSolapados(r, solicitud.desde, solicitud.hasta)
          if (!dias) continue
          r.extensiones = [...r.extensiones, { fecha: ahora(), actorId: yo.id, dias, atribuible: 'Ausencia protegida', motivo: 'Extensión automática por una ausencia protegida aprobada.' }]
          anotar(r, yo.id, `Plazo extendido ${dias === 1 ? '1 día' : `${dias} días`}`, 'Ausencia protegida')
        }
      }
    },

    async cargarSoporte(usuarioId, solicitudId, archivo) {
      const yo = actor(usuarioId)
      const s = datos.solicitudes.find((x) => x.id === solicitudId)
      if (!s || s.empleadoId !== yo.id) throw new ErrorPortal('Solo la persona solicitante puede cargar el soporte.')
      if (!puedeCargar(s, datos.configuracion, hoy())) throw new ErrorPortal('El soporte se carga cuando el permiso está aprobado y ha comenzado.')
      const error = validarArchivo(archivo)
      if (error) throw new ErrorPortal(error)
      const ultimo = versiones(s, datos.soportes)[0]
      if (ultimo && ultimo.estado !== 'Rechazado') throw new ErrorPortal('Ya hay un soporte en curso; espera la revisión.')
      const version = (ultimo?.version ?? 0) + 1
      const fueraDePlazo = hoy() > (fechaLimite(s, datos.configuracion) ?? hoy())
      datos.soportes = [...datos.soportes, {
        id: crypto.randomUUID(), solicitudId, empleadoId: yo.id, version, estado: 'Cargado',
        archivo: { nombre: archivo.nombre.trim(), tamano: archivo.tamano, tipo: archivo.tipo }, cargadoEn: ahora(), fueraDePlazo,
      }]
      registrar(s, yo.id, `Soporte cargado (versión ${version})`, `${archivo.nombre.trim()}${fueraDePlazo ? ', fuera de plazo' : ''}`)
    },

    async revisarSoporte(usuarioId, soporteId, accion, observacion) {
      const yo = gestor(usuarioId)
      const d = datos.soportes.find((x) => x.id === soporteId)
      if (!d) throw new ErrorPortal('El soporte no existe.')
      if (d.empleadoId === yo.id) throw new ErrorPortal('No puedes revisar tus propios soportes.')
      const siguiente = transicion(d.estado, accion)
      if (!siguiente) throw new ErrorPortal('Ese soporte ya fue revisado.')
      if (accion === 'rechazar' && observacion.trim().length < 5) throw new ErrorPortal('Explica por qué se rechaza el soporte.')
      datos.soportes = datos.soportes.map((x) => (x.id === soporteId
        ? { ...x, estado: siguiente, ...(accion !== 'iniciar' ? { revisadoPor: yo.id, revisadoEn: ahora() } : {}), ...(observacion.trim() ? { observacion: observacion.trim() } : {}) }
        : x))
      const s = datos.solicitudes.find((x) => x.id === d.solicitudId)!
      const accionTexto = { iniciar: 'Revisión del soporte iniciada', validar: 'Soporte validado', rechazar: 'Soporte rechazado' }[accion]
      registrar(s, yo.id, accionTexto, observacion.trim() || undefined)
    },

    async guardarConfiguracion(usuarioId, configuracion) {
      gestor(usuarioId)
      const errores = validarConfiguracion(configuracion)
      if (errores.length) throw new ErrorPortal(errores[0])
      datos.configuracion = structuredClone({ ...configuracion, feriados: [...configuracion.feriados].sort((a, b) => a.fecha.localeCompare(b.fecha)) })
    },

    async guardarMatriz(usuarioId, matriz) {
      gestor(usuarioId)
      const actual = datos.matrices.find((x) => x.id === matriz.id)
      if (actual?.estado === 'Archivada') throw new ErrorPortal('Una matriz archivada no se edita: duplícala para reutilizarla.')
      const errores = validarMatriz(matriz)
      if (errores.length) throw new ErrorPortal(errores[0])
      if (matriz.alcance === 'Empleado') empleadoActivo(matriz.empleadoId ?? '')
      const limpia = structuredClone({
        ...matriz, nombre: matriz.nombre.trim(), descripcion: matriz.descripcion.trim(), actualizada: hoy(),
        departamento: matriz.alcance === 'Departamento' || matriz.alcance === 'Cargo' ? matriz.departamento : null,
        cargo: matriz.alcance === 'Cargo' ? matriz.cargo?.trim() ?? null : null,
        empleadoId: matriz.alcance === 'Empleado' ? matriz.empleadoId : null,
        indicadores: matriz.indicadores.map((i) => ({ ...i, nombre: i.nombre.trim(), meta: i.tipo === 'Cuantitativo' ? i.meta : null })),
      })
      // Las evaluaciones guardan su propia copia: cambiar la matriz no altera el historial.
      datos.matrices = actual
        ? datos.matrices.map((x) => (x.id === matriz.id ? { ...limpia, version: actual.version + 1 } : x))
        : [...datos.matrices, { ...limpia, id: crypto.randomUUID(), version: 1 }]
    },

    async cambiarEstadoMatriz(usuarioId, id, estado, revisionConfirmada = false) {
      gestor(usuarioId)
      const m = datos.matrices.find((x) => x.id === id)
      if (!m) throw new ErrorPortal('La matriz no existe.')
      if (estado === 'Activa') {
        // El filtro de palabras es solo una ayuda: activar exige una revisión humana.
        if (!revisionConfirmada) throw new ErrorPortal('Confirma que revisaste que ningún indicador mide permisos, ausencias protegidas ni información sensible.')
        const errores = validarMatriz(m, true)
        if (errores.length) throw new ErrorPortal(`No se puede activar: ${errores[0]}`)
      }
      datos.matrices = datos.matrices.map((x) => (x.id === id ? { ...x, estado, actualizada: hoy() } : x))
    },

    async guardarObjetivo(usuarioId, objetivo) {
      const yo = actor(usuarioId)
      const actual = datos.objetivos.find((o) => o.id === objetivo.id)
      if (!esGestor(yo) && (objetivo.alcance !== 'Empleado' || !puedeGestionarObjetivo(yo, objetivo.empleadoId) || (actual && !puedeGestionarObjetivo(yo, actual.empleadoId))))
        throw new ErrorPortal('Solo RR. HH. o el supervisor directo pueden definir este objetivo.')
      if (objetivo.empleadoId === yo.id) throw new ErrorPortal('No puedes definir tus propios objetivos.')
      const errores = validarObjetivo({ ...objetivo, alcanzado: actual?.alcanzado ?? 0 })
      if (errores.length) throw new ErrorPortal(errores[0])
      if (objetivo.alcance === 'Empleado') empleadoActivo(objetivo.empleadoId ?? '')
      const limpio = {
        ...objetivo, titulo: objetivo.titulo.trim(), descripcion: objetivo.descripcion.trim(), unidad: objetivo.unidad.trim(),
        empleadoId: objetivo.alcance === 'Empleado' ? objetivo.empleadoId : null,
        cargo: objetivo.alcance === 'Cargo' ? objetivo.cargo?.trim() ?? null : null,
        departamento: objetivo.alcance === 'Departamento' ? objetivo.departamento : null,
      }
      // El valor alcanzado solo cambia con un avance registrado: así queda constancia de quién y cuándo.
      datos.objetivos = actual
        ? datos.objetivos.map((o) => (o.id === actual.id ? { ...limpio, alcanzado: actual.alcanzado, avances: actual.avances, evidencias: actual.evidencias, creadoPor: actual.creadoPor } : o))
        : [...datos.objetivos, { ...limpio, id: crypto.randomUUID(), alcanzado: 0, avances: [], evidencias: [], creadoPor: yo.id }]
    },

    async registrarAvance(usuarioId, objetivoId, valor, observacion) {
      const yo = actor(usuarioId)
      const o = datos.objetivos.find((x) => x.id === objetivoId)
      if (!o) throw new ErrorPortal('El objetivo no existe.')
      if (o.empleadoId === yo.id || !puedeGestionarObjetivo(yo, o.alcance === 'Empleado' ? o.empleadoId : null))
        throw new ErrorPortal('Solo el supervisor directo o RR. HH. registran avances.')
      if (!Number.isFinite(valor) || valor < 0 || valor > 1e9) throw new ErrorPortal('El valor alcanzado debe ser un número positivo.')
      if (observacion.trim().length < 5) throw new ErrorPortal('Explica el avance con al menos 5 caracteres.')
      datos.objetivos = datos.objetivos.map((x) => (x.id === objetivoId
        ? { ...x, alcanzado: valor, avances: [...x.avances, { fecha: ahora(), actorId: yo.id, valor, observacion: observacion.trim() }] }
        : x))
    },

    async presentarEvidencia(usuarioId, objetivoId, archivo, nota) {
      const yo = actor(usuarioId)
      const o = datos.objetivos.find((x) => x.id === objetivoId)
      if (!o || o.alcance !== 'Empleado' || o.empleadoId !== yo.id) throw new ErrorPortal('Solo puedes presentar evidencias de tus objetivos individuales.')
      const adjunto = validarAdjunto(archivo)
      if (nota.length > 300) throw new ErrorPortal('La nota admite hasta 300 caracteres.')
      datos.objetivos = datos.objetivos.map((x) => (x.id === objetivoId ? { ...x, evidencias: [...x.evidencias, { fecha: ahora(), actorId: yo.id, archivo: adjunto!, nota: nota.trim() }] } : x))
    },

    async guardarCiclo(usuarioId, ciclo) {
      gestor(usuarioId)
      const errores = validarCiclo(ciclo)
      if (errores.length) throw new ErrorPortal(errores[0])
      const solapado = datos.ciclos.find((c) => c.estado === 'Abierto' && c.periodicidad === ciclo.periodicidad && c.inicio <= ciclo.cierre && ciclo.inicio <= c.cierre)
      if (solapado) throw new ErrorPortal(`Se solapa con el ciclo abierto «${solapado.nombre}».`)
      datos.ciclos = [...datos.ciclos, { ...ciclo, nombre: ciclo.nombre.trim(), id: crypto.randomUUID(), estado: 'Abierto', evaluador: 'Supervisor directo', validador: 'Recursos Humanos' }]
    },

    async cerrarCiclo(usuarioId, id) {
      const yo = gestor(usuarioId)
      const ciclo = datos.ciclos.find((c) => c.id === id)
      if (!ciclo || ciclo.estado !== 'Abierto') throw new ErrorPortal('El ciclo no existe o ya está cerrado.')
      const abiertas = datos.evaluaciones.filter((e) => e.cicloId === id && !definitiva(e))
      if (abiertas.length) throw new ErrorPortal(`Quedan ${abiertas.length === 1 ? '1 evaluación' : `${abiertas.length} evaluaciones`} sin validar.`)
      for (const e of datos.evaluaciones.filter((x) => x.cicloId === id && x.estado === 'Validada')) {
        Object.assign(e, { estado: 'Cerrada', cerradaPor: yo.id, cerradaEn: ahora() })
        anotarEv(e, yo.id, 'Evaluación cerrada y congelada', 'Cierre del ciclo')
      }
      datos.ciclos = datos.ciclos.map((c) => (c.id === id ? { ...c, estado: 'Cerrado' } : c))
    },

    async asignarEvaluaciones(usuarioId, cicloId, empleadoIds, matrizId) {
      const yo = gestor(usuarioId)
      const ciclo = datos.ciclos.find((c) => c.id === cicloId)
      if (!ciclo || ciclo.estado !== 'Abierto') throw new ErrorPortal('Selecciona un ciclo abierto.')
      if (!empleadoIds.length) throw new ErrorPortal('Selecciona al menos una persona.')
      const elegida = matrizId ? datos.matrices.find((x) => x.id === matrizId) : undefined
      if (matrizId && elegida?.estado !== 'Activa') throw new ErrorPortal('Solo se asignan matrices activas.')
      // Se valida todo antes de crear nada: la asignación es completa o no se hace.
      const nuevas = [...new Set(empleadoIds)].map((id) => {
        const e = empleadoActivo(id)
        if (e.id === yo.id) throw new ErrorPortal('No puedes asignarte una evaluación a ti misma.')
        const supervisor = datos.empleados.find((x) => x.id === e.supervisorId)
        if (!supervisor?.activo) throw new ErrorPortal(`${e.nombre} no tiene un supervisor directo activo.`)
        if (datos.evaluaciones.some((x) => x.cicloId === cicloId && x.empleadoId === id)) throw new ErrorPortal(`${e.nombre} ya tiene una evaluación en este ciclo.`)
        const m = elegida ?? matrizSugerida(e, datos.matrices)
        if (!m) throw new ErrorPortal(`No hay una matriz activa para ${e.nombre}.`)
        const ev: Evaluacion = {
          id: crypto.randomUUID(), cicloId, empleadoId: e.id, evaluadorId: supervisor.id, matriz: copiaDe(m), estado: 'Pendiente',
          calificaciones: [], fortalezas: '', mejoras: '', observaciones: '', resultado: null, envios: [], observacionesTrabajador: [], historial: [],
        }
        anotarEv(ev, yo.id, 'Evaluación asignada', `${m.nombre} (versión ${m.version})`)
        return ev
      })
      datos.evaluaciones = [...datos.evaluaciones, ...nuevas]
    },

    async reasignarEvaluador(usuarioId, id) {
      const yo = gestor(usuarioId)
      const e = evaluacion(id)
      if (definitiva(e)) throw new ErrorPortal('La evaluación ya fue validada.')
      cicloAbierto(e)
      const supervisorId = datos.empleados.find((x) => x.id === e.empleadoId)?.supervisorId
      if (!supervisorId || supervisorId === e.evaluadorId) throw new ErrorPortal('El evaluador ya es el supervisor directo actual.')
      if (e.estado === 'Enviada') throw new ErrorPortal('Devuelve primero la evaluación enviada.')
      anotarEv(e, yo.id, 'Evaluador reasignado', `Nuevo evaluador: ${datos.empleados.find((x) => x.id === supervisorId)?.nombre}`)
      e.evaluadorId = supervisorId
    },

    async guardarEvaluacion(usuarioId, id, borrador) {
      const e = evaluacion(id)
      const yo = comoEvaluador(usuarioId, e)
      const siguiente = transicionEvaluacion(e.estado, 'guardar')
      if (!siguiente) throw new ErrorPortal('La evaluación ya fue enviada.')
      aplicarBorrador(e, borrador)
      e.estado = siguiente
      anotarEv(e, yo.id, 'Borrador guardado')
    },

    async enviarEvaluacion(usuarioId, id, borrador) {
      const e = evaluacion(id)
      const yo = comoEvaluador(usuarioId, e)
      const siguiente = transicionEvaluacion(e.estado, 'enviar')
      if (!siguiente) throw new ErrorPortal('La evaluación ya fue enviada.')
      const errores = validarEnvio(e.matriz, borrador, datos.configuracion.desempeno.categorias)
      if (errores.length) throw new ErrorPortal(errores[0])
      aplicarBorrador(e, borrador)
      // El resultado lo calcula siempre el sistema a partir de la copia de la matriz; nadie puede enviarlo hecho.
      const { resultado } = calcular(e.matriz, e.calificaciones, datos.configuracion.desempeno.categorias)
      e.resultado = resultado
      e.envios = [...e.envios, { fecha: ahora(), actorId: yo.id, calificaciones: structuredClone(e.calificaciones), resultado: resultado! }]
      e.estado = siguiente
      anotarEv(e, yo.id, e.envios.length > 1 ? 'Evaluación reenviada a RR. HH.' : 'Evaluación enviada a RR. HH.', `${resultado!.puntuacion.toLocaleString('es-VE')} puntos`)
    },

    async revisarEvaluacion(usuarioId, id, aprobar, observacion) {
      const yo = gestor(usuarioId)
      const e = evaluacion(id)
      if (e.empleadoId === yo.id) throw new ErrorPortal('No puedes validar tu propia evaluación.')
      cicloAbierto(e)
      const siguiente = transicionEvaluacion(e.estado, aprobar ? 'validar' : 'devolver')
      if (!siguiente) throw new ErrorPortal('La evaluación no está pendiente de validación.')
      if (!aprobar && observacion.trim().length < 10) throw new ErrorPortal('Explica qué debe revisar el evaluador (al menos 10 caracteres).')
      e.estado = siguiente
      if (aprobar) Object.assign(e, { validadaPor: yo.id, validadaEn: ahora() })
      const nota = aprobar && e.evaluadorId === yo.id ? 'La misma persona evaluó y validó.' : ''
      anotarEv(e, yo.id, aprobar ? 'Evaluación validada' : 'Evaluación devuelta', [observacion.trim(), nota].filter(Boolean).join(' ') || undefined)
    },

    async cerrarEvaluacion(usuarioId, id) {
      const yo = gestor(usuarioId)
      const e = evaluacion(id)
      if (e.empleadoId === yo.id) throw new ErrorPortal('No puedes cerrar tu propia evaluación.')
      const siguiente = transicionEvaluacion(e.estado, 'cerrar')
      if (!siguiente) throw new ErrorPortal('Solo se cierran evaluaciones validadas.')
      Object.assign(e, { estado: siguiente, cerradaPor: yo.id, cerradaEn: ahora() })
      anotarEv(e, yo.id, 'Evaluación cerrada y congelada')
    },

    async observarEvaluacion(usuarioId, id, texto) {
      const yo = actor(usuarioId)
      const e = evaluacion(id)
      if (e.empleadoId !== yo.id) throw new ErrorPortal('Solo la persona evaluada puede presentar observaciones.')
      if (!definitiva(e)) throw new ErrorPortal('Podrás presentar observaciones cuando RR. HH. valide tu evaluación.')
      if (texto.trim().length < 10 || texto.length > 1000) throw new ErrorPortal('Escribe tu observación (entre 10 y 1000 caracteres).')
      e.observacionesTrabajador = [...e.observacionesTrabajador, { fecha: ahora(), texto: texto.trim() }]
      anotarEv(e, yo.id, 'Observación de la persona evaluada')
    },

    async responderObservacion(usuarioId, id, indice, texto) {
      const yo = gestor(usuarioId)
      const e = evaluacion(id)
      if (e.empleadoId === yo.id) throw new ErrorPortal('No puedes responder observaciones de tu propia evaluación.')
      const obs = e.observacionesTrabajador[indice]
      if (!obs || obs.respuesta) throw new ErrorPortal('La observación no existe o ya fue respondida.')
      if (texto.trim().length < 5) throw new ErrorPortal('Escribe una respuesta de al menos 5 caracteres.')
      e.observacionesTrabajador = e.observacionesTrabajador.map((o, i) => (i === indice ? { ...o, respuesta: { fecha: ahora(), actorId: yo.id, texto: texto.trim() } } : o))
      anotarEv(e, yo.id, 'Respuesta de RR. HH. a la observación')
    },

    async guardarPlan(usuarioId, plan) {
      gestor(usuarioId)
      const actual = datos.planes.find((x) => x.id === plan.id)
      if (actual?.estado === 'Archivada') throw new ErrorPortal('Un plan archivado no se edita: duplícalo para reutilizarlo.')
      const errores = validarPlanBono(plan)
      if (errores.length) throw new ErrorPortal(errores[0])
      if (plan.alcance === 'Empleado') empleadoActivo(plan.empleadoId ?? '')
      const limpio = structuredClone({
        ...plan, nombre: plan.nombre.trim(), descripcion: plan.descripcion.trim(), actualizada: hoy(),
        departamento: plan.alcance === 'Departamento' || plan.alcance === 'Cargo' ? plan.departamento : null,
        cargo: plan.alcance === 'Cargo' ? plan.cargo?.trim() ?? null : null,
        empleadoId: plan.alcance === 'Empleado' ? plan.empleadoId : null,
        escala: [...plan.escala].sort((a, b) => b.desde - a.desde),
      })
      // Los bonos definitivos guardan su copia: editar el plan no cambia resultados históricos.
      datos.planes = actual
        ? datos.planes.map((x) => (x.id === plan.id ? { ...limpio, version: actual.version + 1 } : x))
        : [...datos.planes, { ...limpio, id: crypto.randomUUID(), version: 1 }]
    },

    async cambiarEstadoPlan(usuarioId, id, estado, revisionConfirmada = false) {
      gestor(usuarioId)
      const p = datos.planes.find((x) => x.id === id)
      if (!p) throw new ErrorPortal('El plan no existe.')
      if (estado === 'Activa') {
        if (!revisionConfirmada) throw new ErrorPortal('Confirma que revisaste que el plan no condiciona ni penaliza permisos, ausencias protegidas ni datos sensibles.')
        const errores = validarPlanBono({ ...p, estado: 'Activa' }, true)
        if (errores.length) throw new ErrorPortal(`No se puede activar: ${errores[0]}`)
      }
      datos.planes = datos.planes.map((x) => (x.id === id ? { ...x, estado, actualizada: hoy() } : x))
    },

    async registrarTasa(usuarioId, tasa) {
      const yo = gestor(usuarioId)
      const errores = validarTasa(tasa, hoy())
      if (errores.length) throw new ErrorPortal(errores[0])
      datos.tasas = [...datos.tasas, { ...tasa, fuente: tasa.fuente.trim(), id: crypto.randomUUID(), registradaPor: yo.id, registradaEn: ahora() }]
    },

    async verificarCondicion(usuarioId, v) {
      const yo = gestor(usuarioId)
      if (v.empleadoId === yo.id) throw new ErrorPortal('No puedes verificar condiciones de tu propio bono.')
      const plan = datos.planes.find((x) => x.id === v.planId)
      if (!plan?.condiciones.some((c) => c.id === v.condicionId && c.tipo === 'Condición específica')) throw new ErrorPortal('La condición no existe en el plan.')
      empleadoActivo(v.empleadoId)
      if (!periodosDe(plan).some((x) => x.desde === v.periodo)) throw new ErrorPortal('El período no existe en el plan.')
      if (v.nota.trim().length < 5) throw new ErrorPortal('Explica cómo verificaste la condición (al menos 5 caracteres).')
      datos.verificaciones = [...datos.verificaciones, { ...v, nota: v.nota.trim(), id: crypto.randomUUID(), actorId: yo.id, fecha: ahora() }]
    },

    async calcularBonos(usuarioId, planId, inicioPeriodo, empleadoIds) {
      const yo = gestor(usuarioId)
      const plan = datos.planes.find((x) => x.id === planId)
      if (plan?.estado !== 'Activa') throw new ErrorPortal('Selecciona un plan activo.')
      // El período lo determina la periodicidad del plan.
      const periodo = periodosDe(plan).find((x) => x.desde === inicioPeriodo)
      if (!periodo) throw new ErrorPortal('Selecciona un período del plan.')
      if (!empleadoIds.length) throw new ErrorPortal('Selecciona al menos una persona.')
      const tasa = tasaVigente(datos.tasas, hoy())
      // Se valida todo antes de guardar: el cálculo es completo o no se hace.
      const nuevos = [...new Set(empleadoIds)].map((id) => {
        const e = empleadoActivo(id)
        if (e.id === yo.id) throw new ErrorPortal('No puedes calcular tu propio bono.')
        if (!planAplica(plan, e, periodo)) throw new ErrorPortal(`El plan no aplica a ${e.nombre} en este período.`)
        const previos = datos.bonos.filter((b) => b.planId === planId && b.periodo.desde === periodo.desde && b.empleadoId === id)
        if (previos.some((b) => b.estado !== 'Anulado')) throw new ErrorPortal(`${e.nombre} ya tiene un cálculo definitivo de este plan en el período. Anúlalo con justificación para recalcular.`)
        // El sistema calcula siempre el monto; nadie puede escribirlo.
        const calculo = calcularBono(copiaPlan(plan), contextoDe(datos, e, periodo, planId, hoy()), 'Definitivo')
        if (calculo.estado === 'Pendiente de datos') throw new ErrorPortal(`Faltan datos para ${e.nombre}: ${calculo.faltantes[0]}`)
        const anterior = previos.sort((a, b) => b.calculadoEn.localeCompare(a.calculadoEn))[0]
        const b: Bono = {
          id: crypto.randomUUID(), planId, periodo, empleadoId: id, ajustes: [], plan: copiaPlan(plan), calculo, tasa, usos: calculo.estado === 'Elegible' ? usosDe(calculo) : [],
          estado: calculo.estado === 'Elegible' ? 'Calculado' : 'No elegible', calculadoPor: yo.id, calculadoEn: ahora(), historial: [],
          ...(anterior ? { reemplazaA: anterior.id } : {}),
        }
        anotarBono(b, yo.id, 'Cálculo definitivo', `${calculo.estado}${calculo.monto !== null ? `: ${calculo.monto} ${plan.moneda}` : ''}${anterior ? ' (reemplaza un cálculo anulado)' : ''}`)
        return b
      })
      datos.bonos = [...datos.bonos, ...nuevos]
    },

    async avanzarBono(usuarioId, id, accion, justificacion) {
      const yo = gestor(usuarioId)
      const b = bono(id)
      // Fase 4: separación estricta sin excepciones, igual que la base (migración 10).
      const error = errorSeparacion(b, yo.id, accion, personasRRHH(), true)
      if (error) throw new ErrorPortal(error)
      const siguiente = transicionBono(b.estado, accion)
      if (!siguiente) throw new ErrorPortal(`El bono está «${b.estado}» y no admite esa acción.`)
      if (accion === 'rechazar' && justificacion.trim().length < 10) throw new ErrorPortal('Justifica el rechazo con al menos 10 caracteres.')
      b.estado = siguiente
      if (accion === 'revisar') Object.assign(b, { revisadoPor: yo.id, revisadoEn: ahora() })
      if (accion === 'aprobar') Object.assign(b, { aprobadoPor: yo.id, aprobadoEn: ahora() })
      const misma = accion === 'aprobar' && b.calculadoPor === yo.id ? 'La misma persona calculó y aprobó: solo hay una persona activa en RR. HH.' : ''
      anotarBono(b, yo.id, { revisar: 'Enviado a aprobación', aprobar: 'Bono aprobado', rechazar: 'Bono rechazado' }[accion], [justificacion.trim(), misma].filter(Boolean).join(' ') || undefined)
    },

    async registrarPago(usuarioId, id, referencia, fecha) {
      const yo = gestor(usuarioId)
      const b = bono(id)
      const error = errorSeparacion(b, yo.id, 'pagar', personasRRHH(), false)
      if (error) throw new ErrorPortal(error)
      if (!transicionBono(b.estado, 'pagar')) throw new ErrorPortal('Solo se registra el pago de un bono aprobado.')
      if (referencia.trim().length < 4) throw new ErrorPortal('Indica la referencia del pago (al menos 4 caracteres).')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha > hoy()) throw new ErrorPortal('La fecha del pago no puede ser futura.')
      b.estado = 'Pago registrado'
      b.pago = { fecha, referencia: referencia.trim(), actorId: yo.id }
      anotarBono(b, yo.id, 'Pago registrado', `Referencia ${referencia.trim()} (pago realizado fuera de Portal360)`)
    },

    async anularBono(usuarioId, id, motivo) {
      const yo = gestor(usuarioId)
      const b = bono(id)
      const error = errorSeparacion(b, yo.id, 'anular', personasRRHH(), false)
      if (error) throw new ErrorPortal(error)
      if (!transicionBono(b.estado, 'anular')) throw new ErrorPortal(b.estado === 'Pago registrado' ? 'Un pago registrado no se anula aquí: registra la corrección fuera del motor.' : 'El bono ya está anulado.')
      if (motivo.trim().length < 10) throw new ErrorPortal('Justifica la anulación con al menos 10 caracteres.')
      b.anulado = { fecha: ahora(), actorId: yo.id, motivo: motivo.trim() }
      b.estado = 'Anulado'
      // Al anular, sus objetivos y reconocimientos quedan libres; el resultado histórico se conserva.
      anotarBono(b, yo.id, 'Bono anulado', motivo.trim())
    },

    // Ajustes posteriores a un pago: se agregan con su justificación; el registro original no se toca.
    async ajustarPago(usuarioId, id, ajuste) {
      const yo = gestor(usuarioId)
      const b = bono(id)
      const error = errorSeparacion(b, yo.id, 'pagar', personasRRHH(), false)
      if (error) throw new ErrorPortal(error)
      if (b.estado !== 'Pago registrado') throw new ErrorPortal('Solo se ajusta un bono con pago registrado.')
      if (ajuste.motivo.trim().length < 10) throw new ErrorPortal('Justifica el ajuste con al menos 10 caracteres.')
      if (ajuste.referencia.trim().length < 4) throw new ErrorPortal('Indica la referencia del ajuste (al menos 4 caracteres).')
      if (ajuste.tipo === 'Pago complementario') {
        const pagado = (b.calculo.monto ?? 0) + b.ajustes.reduce((s, x) => s + (x.monto ?? 0), 0)
        if (ajuste.monto === null || !Number.isFinite(ajuste.monto) || ajuste.monto <= 0) throw new ErrorPortal('El pago complementario debe ser mayor que 0.')
        if (pagado + ajuste.monto > b.plan.montoMaximo + 1e-9) throw new ErrorPortal('El total pagado no puede superar el monto máximo del plan.')
      } else if (ajuste.monto !== null) throw new ErrorPortal('Una corrección de datos no cambia montos.')
      b.ajustes = [...b.ajustes, { ...ajuste, referencia: ajuste.referencia.trim(), motivo: ajuste.motivo.trim(), fecha: ahora(), actorId: yo.id }]
      anotarBono(b, yo.id, `Ajuste: ${ajuste.tipo.toLowerCase()}`, `${ajuste.monto !== null ? `${ajuste.monto} ${b.plan.moneda}. ` : ''}${ajuste.motivo.trim()} (el registro original se conserva)`)
    },

    async proponerReconocimiento(usuarioId, d) {
      const yo = actor(usuarioId)
      const e = empleadoActivo(d.empleadoId)
      if (e.id === yo.id) throw new ErrorPortal('No puedes proponerte un reconocimiento.')
      const rrhh = esGestor(yo)
      if (!rrhh && e.supervisorId !== yo.id) throw new ErrorPortal('Solo puedes proponer reconocimientos para tus reportes directos.')
      if (!['Ordinario', 'Objetivos', 'Trabajo en equipo', 'Calidad'].includes(d.categoria)) throw new ErrorPortal('Selecciona una categoría válida.')
      if (d.titulo.trim().length < 4) throw new ErrorPortal('Escribe un título de al menos 4 caracteres.')
      if (d.motivo.trim().length < 10) throw new ErrorPortal('Describe el motivo con al menos 10 caracteres.')
      if (!d.fecha || d.fecha > hoy() || d.fecha < desdeHoy(-365)) throw new ErrorPortal('La fecha debe estar dentro del último año y no ser futura.')
      const evidencia = validarAdjunto(d.evidencia)
      const repetido = datos.distinciones.some((x) => x.empleadoId === e.id && x.categoria === d.categoria && x.fecha === d.fecha
        && normalizar(x.titulo) === normalizar(d.titulo) && (x.estado === 'Propuesto' || x.estado === 'Validado'))
      if (repetido) throw new ErrorPortal('Ya existe un reconocimiento igual para esa persona y fecha.')
      const x: Distincion = {
        id: crypto.randomUUID(), empleadoId: e.id, categoria: d.categoria, titulo: d.titulo.trim(), motivo: d.motivo.trim(), fecha: d.fecha, periodo: d.fecha.slice(0, 7),
        propuestoPor: yo.id, propuestoEn: ahora(), estado: rrhh ? 'Validado' : 'Propuesto', historial: [], ...(evidencia ? { evidencia } : {}),
        ...(rrhh ? { revisadoPor: yo.id, revisadoEn: ahora() } : {}),
      }
      anotarDistincion(x, yo.id, rrhh ? 'Reconocimiento registrado por RR. HH.' : 'Reconocimiento propuesto')
      datos.distinciones = [x, ...datos.distinciones]
    },

    async revisarReconocimiento(usuarioId, id, aprobar, justificacion) {
      const yo = gestor(usuarioId)
      const x = datos.distinciones.find((d) => d.id === id)
      if (!x || x.estado !== 'Propuesto') throw new ErrorPortal('El reconocimiento no está pendiente de revisión.')
      if (x.empleadoId === yo.id) throw new ErrorPortal('No puedes revisar tus propios reconocimientos.')
      if (!aprobar && justificacion.trim().length < 10) throw new ErrorPortal('Justifica el rechazo con al menos 10 caracteres.')
      Object.assign(x, { estado: aprobar ? 'Validado' : 'Rechazado', revisadoPor: yo.id, revisadoEn: ahora(), ...(justificacion.trim() ? { justificacion: justificacion.trim() } : {}) })
      anotarDistincion(x, yo.id, aprobar ? 'Reconocimiento validado' : 'Reconocimiento rechazado', justificacion.trim() || undefined)
    },

    async anularDistincion(usuarioId, id, motivo) {
      const yo = gestor(usuarioId)
      const x = datos.distinciones.find((d) => d.id === id)
      if (!x || x.estado !== 'Validado') throw new ErrorPortal('Solo se anulan reconocimientos validados.')
      if (x.empleadoId === yo.id) throw new ErrorPortal('No puedes anular tus propios reconocimientos.')
      if (motivo.trim().length < 10) throw new ErrorPortal('Justifica la anulación con al menos 10 caracteres.')
      Object.assign(x, { estado: 'Anulado', justificacion: motivo.trim() })
      anotarDistincion(x, yo.id, 'Reconocimiento anulado', motivo.trim())
    },

    async guardarCondiciones(usuarioId, empleadoId, c) {
      const yo = gestorDeOtro(usuarioId, empleadoId)
      empleadoActivo(empleadoId)
      const entero = (n: number) => Number.isInteger(n) && n >= 0 && n <= 30
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.vigenteDesde)) throw new ErrorPortal('Indica la fecha de vigencia.')
      if (!['Salario fijo mensual', 'Comisión', 'Unidad de obra', 'Pieza', 'Destajo'].includes(c.modalidad)) throw new ErrorPortal('Selecciona una modalidad salarial válida.')
      if (!entero(c.diasAdicionalesVacaciones) || !entero(c.diasAdicionalesBono)) throw new ErrorPortal('Los días adicionales deben ser enteros entre 0 y 30: un convenio no puede reducir los mínimos legales.')
      for (const m of [c.alimentacionMensual, c.comidaAlojamientoMensual]) if (m !== null && !(Number.isFinite(m) && m >= 0)) throw new ErrorPortal('Los montos de beneficios no pueden ser negativos.')
      const comp = compensacionDe(empleadoId)
      // Cada cambio se agrega con su fecha de vigencia: el historial se conserva.
      comp.condiciones = [...comp.condiciones, { ...c, convenio: c.convenio.trim(), registradoPor: yo.id, registradoEn: ahora() }]
    },

    async registrarSalario(usuarioId, empleadoId, mes, monto, nota) {
      const yo = gestorDeOtro(usuarioId, empleadoId)
      empleadoActivo(empleadoId)
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || mes > hoy().slice(0, 7)) throw new ErrorPortal('Indica un mes válido que no sea futuro.')
      if (!Number.isFinite(monto) || monto <= 0 || monto > 1e10) throw new ErrorPortal('El salario normal debe ser un número mayor que 0.')
      const comp = compensacionDe(empleadoId)
      const corrige = comp.salarios.some((x) => x.mes === mes)
      if (corrige && nota.trim().length < 10) throw new ErrorPortal('Para corregir un mes ya registrado, explica el motivo (al menos 10 caracteres).')
      comp.salarios = [...comp.salarios, { mes, monto, registradoPor: yo.id, registradoEn: ahora(), nota: nota.trim() || 'Registro inicial' }]
    },

    async registrarPostergacion(usuarioId, x) {
      const yo = gestorDeOtro(usuarioId, x.empleadoId)
      const e = empleadoActivo(x.empleadoId)
      if (!x.solicitadaPorTrabajador) throw new ErrorPortal('La acumulación o postergación procede a solicitud del trabajador (art. 199).')
      if (x.justificacion.trim().length < 10) throw new ErrorPortal('Justifica la solicitud con al menos 10 caracteres.')
      const s = saldosVacacionales(e, datos.solicitudes, datos.postergaciones, datos.compensaciones.find((c) => c.empleadoId === e.id), datos.configuracion.vacaciones, calendarioDe(datos.configuracion), hoy())
      const per = s.periodos.find((p) => p.numero === x.periodo)
      if (!per) throw new ErrorPortal('El período aún no se ha causado.')
      if (per.pendientes <= 0) throw new ErrorPortal('El período no tiene días pendientes.')
      if (per.postergado) throw new ErrorPortal('El período ya está postergado.')
      const acumulados = s.periodos.filter((p) => p.pendientes > 0).length
      if (acumulados > datos.configuracion.vacaciones.maximoAcumulados) throw new ErrorPortal('Ya hay más períodos pendientes de los que la ley permite acumular (art. 199).')
      datos.postergaciones = [...datos.postergaciones, { ...x, justificacion: x.justificacion.trim(), id: crypto.randomUUID(), fecha: ahora(), registradaPor: yo.id }]
    },

    async guardarEstimacion(usuarioId, entrada) {
      const yo = gestorDeOtro(usuarioId, entrada.empleadoId)
      const e = empleadoActivo(entrada.empleadoId)
      // El bono vacacional se paga una vez por período: no puede repetirse en otra estimación vigente.
      const bonoYaIncluido = datos.estimaciones.some((x) => x.estado === 'Revisada' && x.entrada.empleadoId === e.id && x.entrada.periodo === entrada.periodo && x.entrada.incluyeBono)
      if (entrada.incluyeBono && bonoYaIncluido) throw new ErrorPortal(`El bono vacacional del período ${entrada.periodo} ya está incluido en otra estimación revisada: se paga una sola vez.`)
      const comp = datos.compensaciones.find((c) => c.empleadoId === e.id)
      const calculo = calcularVacaciones(entrada, { empleado: e, compensacion: comp, parametros: datos.configuracion.vacaciones, calendario: calendarioDe(datos.configuracion), tasas: datos.tasas, hoy: hoy(), bonoYaIncluido })
      if (calculo.estado !== 'Calculado') throw new ErrorPortal(`Pendiente de información: ${calculo.faltantes[0]}`)
      const rango = [entrada.inicio, calculo.disfrute!.reintegro]
      datos.estimaciones = [{
        id: crypto.randomUUID(), entrada: structuredClone(entrada), calculo, parametros: structuredClone(datos.configuracion.vacaciones),
        calendario: { diasLaborables: [...datos.configuracion.diasLaborables], feriados: datos.configuracion.feriados.filter((f) => f.fecha >= rango[0] && f.fecha <= rango[1]) },
        condiciones: structuredClone(condicionesEn(comp, entrada.inicio)), tasa: tasaVigente(datos.tasas, hoy()), creadaPor: yo.id, creadaEn: ahora(), estado: 'Revisada',
      }, ...datos.estimaciones]
    },

    async anularEstimacion(usuarioId, id, motivo) {
      const yo = gestor(usuarioId)
      const x = datos.estimaciones.find((y) => y.id === id)
      if (!x || x.estado !== 'Revisada') throw new ErrorPortal('La estimación no existe o ya fue anulada.')
      if (x.entrada.empleadoId === yo.id) throw new ErrorPortal('No puedes gestionar tu propia compensación ni tus propias vacaciones.')
      if (motivo.trim().length < 10) throw new ErrorPortal('Justifica la anulación con al menos 10 caracteres.')
      datos.estimaciones = datos.estimaciones.map((y) => (y.id === id ? { ...y, estado: 'Anulada', anulada: { fecha: ahora(), actorId: yo.id, motivo: motivo.trim() } } : y))
    },

    async conciliarSaldo(usuarioId, empleadoId, motivo) {
      const yo = gestorDeOtro(usuarioId, empleadoId)
      const e = empleadoActivo(empleadoId)
      if (motivo.trim().length < 10) throw new ErrorPortal('Justifica la conciliación con al menos 10 caracteres.')
      const comp = compensacionDe(e.id)
      const s = saldosVacacionales(e, datos.solicitudes, datos.postergaciones, comp, datos.configuracion.vacaciones, calendarioDe(datos.configuracion), hoy())
      if (s.disponibles === e.diasVacaciones) throw new ErrorPortal('El saldo registrado ya coincide con el calculado.')
      // El saldo operativo pasa a ser el calculado por períodos; queda constancia del valor anterior.
      comp.ajustesSaldo = [...comp.ajustesSaldo, { fecha: ahora(), actorId: yo.id, anterior: e.diasVacaciones, nuevo: s.disponibles, motivo: motivo.trim() }]
      datos.empleados = datos.empleados.map((x) => (x.id === e.id ? { ...x, diasVacaciones: s.disponibles } : x))
    },

    async guardarAvatar(usuarioId, avatar) {
      const yo = actor(usuarioId)
      if (![avatar.color, avatar.estilo].every(Number.isInteger) || avatar.color < 0 || avatar.color > 5 || avatar.estilo < 0 || avatar.estilo > 3)
        throw new ErrorPortal('Elige un personaje de la lista.')
      datos.empleados = datos.empleados.map((e) => (e.id === yo.id ? { ...e, avatar: { color: avatar.color, estilo: avatar.estilo } } : e))
    },

    async guardarPlantilla(usuarioId, plantilla) {
      gestor(usuarioId)
      const errores = validarPlantilla(plantilla)
      if (errores.length) throw new ErrorPortal(errores[0])
      const limpia = structuredClone({
        ...plantilla, nombre: plantilla.nombre.trim(), descripcion: plantilla.descripcion.trim(), cargo: plantilla.cargo?.trim() || null, actualizada: hoy(),
        etapas: plantilla.etapas.map((e) => ({ ...e, criterios: e.criterios.map((c) => c.trim()).filter(Boolean), tareas: e.tareas.map((t) => ({ ...t, titulo: t.titulo.trim(), evidencia: t.evidencia.trim() })) })),
      })
      const existe = datos.plantillas.some((p) => p.id === plantilla.id)
      datos.plantillas = existe ? datos.plantillas.map((p) => (p.id === plantilla.id ? limpia : p)) : [...datos.plantillas, { ...limpia, id: crypto.randomUUID() }]
    },

    async asignarInduccion(usuarioId, nueva) {
      const yo = gestor(usuarioId)
      const empleado = empleadoActivo(nueva.empleadoId)
      if (empleado.id === yo.id) throw new ErrorPortal('No puedes asignarte tu propia inducción.')
      const plantilla = datos.plantillas.find((p) => p.id === nueva.plantillaId)
      if (!plantilla) throw new ErrorPortal('Selecciona una plantilla.')
      if (!nueva.inicio || nueva.inicio < desdeHoy(-30) || nueva.inicio > desdeHoy(90)) throw new ErrorPortal('El inicio debe estar entre hace 30 días y dentro de 90 días.')
      if (datos.inducciones.some((r) => r.empleadoId === empleado.id && !rutaCompleta(r))) throw new ErrorPortal(`${empleado.nombre} ya tiene una inducción en curso.`)
      const ruta = crearRuta(crypto.randomUUID(), plantilla, empleado.id, nueva.inicio)
      anotar(ruta, yo.id, 'Inducción asignada', plantilla.nombre)
      datos.inducciones = [...datos.inducciones, ruta]
    },

    // Primera validación: la persona marca su tarea como realizada.
    async entregarTarea(usuarioId, rutaId, tareaId, entrega) {
      const yo = actor(usuarioId)
      const { ruta, tarea } = rutaYTarea(rutaId, tareaId)
      if (ruta.empleadoId !== yo.id) throw new ErrorPortal('Solo la persona en inducción puede marcar sus tareas.')
      if (hoy() < ruta.inicio) throw new ErrorPortal('La inducción aún no ha comenzado.')
      const siguiente = transicionTarea(tarea.estado, 'entregar')
      if (!siguiente) throw new ErrorPortal('Esta tarea ya fue entregada.')
      if (tarea.evidencia && !entrega.archivo) throw new ErrorPortal(`Adjunta la evidencia: ${tarea.evidencia}.`)
      const archivo = validarAdjunto(entrega.archivo)
      if (entrega.nota.length > 300) throw new ErrorPortal('La nota admite hasta 300 caracteres.')
      Object.assign(tarea, { estado: siguiente, entregadaEn: ahora(), nota: entrega.nota.trim() || undefined, archivo })
      anotar(ruta, yo.id, tarea.correcciones ? 'Tarea entregada de nuevo' : 'Tarea marcada como realizada', tarea.titulo)
    },

    // Segunda validación: solo RR. HH., nunca sobre su propia inducción.
    async revisarTarea(usuarioId, rutaId, tareaId, aprobar, observacion) {
      const yo = gestor(usuarioId)
      const { ruta, etapa, tarea } = rutaYTarea(rutaId, tareaId)
      if (ruta.empleadoId === yo.id) throw new ErrorPortal('No puedes validar tus propias tareas.')
      const siguiente = transicionTarea(tarea.estado, aprobar ? 'validar' : 'rechazar')
      if (!siguiente) throw new ErrorPortal('La tarea no está pendiente de validación.')
      if (!aprobar && observacion.trim().length < 5) throw new ErrorPortal('Explica qué debe corregir la persona.')
      const supervisor = datos.empleados.find((e) => e.id === datos.empleados.find((x) => x.id === ruta.empleadoId)?.supervisorId)
      if (aprobar && faltaConformidad(etapa, tarea, supervisor, yo.id)) throw new ErrorPortal(`Falta la conformidad del supervisor (${supervisor!.nombre}).`)
      Object.assign(tarea, aprobar
        ? { estado: siguiente, validadaPor: yo.id, validadaEn: ahora(), observacion: observacion.trim() || undefined }
        : { estado: siguiente, correcciones: tarea.correcciones + 1, observacion: observacion.trim() })
      anotar(ruta, yo.id, aprobar ? 'Tarea validada' : 'Corrección solicitada', observacion.trim() ? `${tarea.titulo}: ${observacion.trim()}` : tarea.titulo)
      otorgarReconocimientos()
    },

    async observarTarea(usuarioId, rutaId, tareaId, obs) {
      const yo = actor(usuarioId)
      const { ruta, tarea } = rutaYTarea(rutaId, tareaId)
      const empleado = datos.empleados.find((e) => e.id === ruta.empleadoId)
      if (empleado?.supervisorId !== yo.id) throw new ErrorPortal('Solo el supervisor directo puede aportar observaciones.')
      if (obs.texto.trim().length < 5) throw new ErrorPortal('Escribe una observación de al menos 5 caracteres.')
      if (obs.conformidad && tarea.estado === 'Validada') throw new ErrorPortal('La tarea ya fue validada.')
      const archivo = validarAdjunto(obs.archivo)
      tarea.observaciones = [...tarea.observaciones, { fecha: ahora(), actorId: yo.id, texto: obs.texto.trim(), conformidad: obs.conformidad, ...(archivo ? { archivo } : {}) }]
      anotar(ruta, yo.id, obs.conformidad ? 'Conformidad del supervisor' : 'Observación del supervisor', tarea.titulo)
    },

    async extenderPlazo(usuarioId, rutaId, ext) {
      const yo = gestor(usuarioId)
      const ruta = datos.inducciones.find((r) => r.id === rutaId)
      if (!ruta) throw new ErrorPortal('La inducción no existe.')
      if (ruta.empleadoId === yo.id) throw new ErrorPortal('No puedes extender tu propia inducción.')
      if (rutaCompleta(ruta)) throw new ErrorPortal('La inducción ya está completa.')
      if (!Number.isInteger(ext.dias) || ext.dias < 1 || ext.dias > 30) throw new ErrorPortal('La extensión debe ser de 1 a 30 días.')
      if (ext.motivo.trim().length < 10) throw new ErrorPortal('Justifica la extensión con al menos 10 caracteres.')
      ruta.extensiones = [...ruta.extensiones, { fecha: ahora(), actorId: yo.id, dias: ext.dias, atribuible: ext.atribuible, motivo: ext.motivo.trim() }]
      anotar(ruta, yo.id, `Plazo extendido ${ext.dias === 1 ? '1 día' : `${ext.dias} días`}`, `${ext.atribuible}: ${ext.motivo.trim()}`)
    },

    async anularReconocimiento(usuarioId, id, motivo) {
      const yo = gestor(usuarioId)
      const rec = datos.reconocimientos.find((x) => x.id === id)
      if (!rec || rec.anulado) throw new ErrorPortal('El reconocimiento no existe o ya fue anulado.')
      if (rec.empleadoId === yo.id) throw new ErrorPortal('No puedes anular tus propios reconocimientos.')
      if (motivo.trim().length < 10) throw new ErrorPortal('Justifica la anulación con al menos 10 caracteres.')
      datos.reconocimientos = datos.reconocimientos.map((x) => (x.id === id ? { ...x, anulado: { fecha: ahora(), actorId: yo.id, motivo: motivo.trim() } } : x))
      const ruta = datos.inducciones.find((r) => r.id === rec.rutaId)
      if (ruta) anotar(ruta, yo.id, 'Reconocimiento anulado', `${rec.tipo}: ${motivo.trim()}`)
    },

    async registrarIncidencia(usuarioId, incidencia) {
      const yo = gestor(usuarioId)
      empleadoActivo(incidencia.empleadoId)
      if (incidencia.empleadoId === yo.id) throw new ErrorPortal('No puedes registrar incidencias propias.')
      if (!incidencia.fecha || incidencia.fecha > hoy()) throw new ErrorPortal('La fecha no puede ser futura.')
      if (incidencia.descripcion.trim().length < 10) throw new ErrorPortal('Describe la incidencia con al menos 10 caracteres.')
      datos.incidencias = [{ ...incidencia, descripcion: incidencia.descripcion.trim(), id: crypto.randomUUID() }, ...datos.incidencias]
    },
  }
}
