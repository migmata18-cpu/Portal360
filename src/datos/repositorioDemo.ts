// Implementación en memoria. Aplica las mismas reglas que tendrá la base de datos.
import { crearDatosDemo } from '@/datos/demo'
import { diasHabiles } from '@/dominio/calendario'
import { validarConfiguracion } from '@/dominio/configuracion'
import { fechaLimite, puedeCargar, transicion, validarArchivo, versiones } from '@/dominio/documentos'
import { datosVisibles, esGestor, validarSupervisor } from '@/dominio/permisos'
import { validarPlan, validarSolicitud } from '@/dominio/solicitudes'
import type { Datos, Empleado, Evento, Solicitud } from '@/tipos'
import { ahora, hoy } from '@/utilidades/fechas'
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

    async asignarTarea(usuarioId, tarea) {
      gestor(usuarioId)
      empleadoActivo(tarea.empleadoId)
      if (tarea.titulo.trim().length < 4) throw new ErrorPortal('Escribe un título de al menos 4 caracteres.')
      if (!tarea.limite || tarea.limite < hoy()) throw new ErrorPortal('La fecha límite no puede estar en el pasado.')
      datos.tareas = [...datos.tareas, {
        ...tarea, titulo: tarea.titulo.trim(), descripcion: tarea.descripcion.trim(),
        id: crypto.randomUUID(), completada: false,
      }]
    },

    async alternarTarea(usuarioId, id) {
      const yo = actor(usuarioId)
      const tarea = datos.tareas.find((t) => t.id === id)
      if (!tarea || tarea.empleadoId !== yo.id) throw new ErrorPortal('Solo la persona asignada puede marcar su tarea.')
      datos.tareas = datos.tareas.map((t) => (t.id === id ? { ...t, completada: !t.completada } : t))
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
