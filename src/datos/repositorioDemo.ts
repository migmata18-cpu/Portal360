// Implementación en memoria. Aplica las mismas reglas que tendrá la base de datos.
import { crearDatosDemo } from '@/datos/demo'
import { diasHabiles } from '@/dominio/calendario'
import { esProtegido, validarConfiguracion } from '@/dominio/configuracion'
import { fechaLimite, puedeCargar, transicion, validarArchivo, versiones } from '@/dominio/documentos'
import {
  crearRuta, diasSolapados, faltaConformidad, reconocimientosNuevos, rutaCompleta, transicionTarea, validarPlantilla,
} from '@/dominio/induccion'
import { datosVisibles, esGestor, validarSupervisor } from '@/dominio/permisos'
import { validarPlan, validarSolicitud } from '@/dominio/solicitudes'
import type { Datos, Empleado, Evento, RutaInduccion, Solicitud } from '@/tipos'
import { ahora, desdeHoy, hoy } from '@/utilidades/fechas'
import { ErrorPortal, type Repositorio } from './repositorio'

export function crearRepositorioDemo(inicial: Datos = crearDatosDemo()): Repositorio {
  const datos = structuredClone(inicial)

  const actor = (id: string): Empleado => {
    const usuario = datos.empleados.find((e) => e.id === id)
    if (!usuario?.activo) throw new ErrorPortal('Tu cuenta no está activa.')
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
    for (const n of reconocimientosNuevos(datos.inducciones, datos.reconocimientos)) {
      datos.reconocimientos = [...datos.reconocimientos, { ...n, id: crypto.randomUUID(), fecha: ahora(), bono: 'Pendiente de la fase 2F' }]
      anotar(datos.inducciones.find((r) => r.id === n.rutaId)!, 'sistema', 'Reconocimiento otorgado', n.tipo)
    }
  }
  const validarAdjunto = (archivo: { nombre: string; tamano: number; tipo: string } | null) => {
    const error = archivo && validarArchivo(archivo)
    if (error) throw new ErrorPortal(error)
    return archivo ? { ...archivo, nombre: archivo.nombre.trim() } : undefined
  }

  return {
    async cargar(usuarioId) {
      return structuredClone(datosVisibles(datos, usuarioId))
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
        archivo: { ...archivo, nombre: archivo.nombre.trim() }, cargadoEn: ahora(), fueraDePlazo,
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
