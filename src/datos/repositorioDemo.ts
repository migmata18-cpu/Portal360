// Implementación en memoria. Aplica las mismas reglas que tendrá la base de datos.
import { crearDatosDemo } from '@/datos/demo'
import { datosVisibles, esGestor, validarSupervisor } from '@/dominio/permisos'
import { validarSolicitud } from '@/dominio/solicitudes'
import type { Datos, Empleado } from '@/tipos'
import { diasHabiles, hoy } from '@/utilidades/fechas'
import { ErrorPortal, type Repositorio } from './repositorio'

export function crearRepositorioDemo(inicial: Datos = crearDatosDemo()): Repositorio {
  let datos = structuredClone(inicial)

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

    async crearSolicitud(usuarioId, nueva) {
      const yo = actor(usuarioId)
      const errores = validarSolicitud(nueva, yo, datos.solicitudes.filter((s) => s.empleadoId === yo.id))
      const primero = Object.values(errores)[0]
      if (primero) throw new ErrorPortal(primero)
      datos.solicitudes = [{
        ...nueva, motivo: nueva.motivo.trim(), id: crypto.randomUUID(),
        empleadoId: yo.id, estado: 'Pendiente', creada: hoy(),
      }, ...datos.solicitudes]
    },

    async resolverSolicitud(usuarioId, id, aprobar, comentario) {
      const yo = gestor(usuarioId)
      const solicitud = datos.solicitudes.find((s) => s.id === id)
      if (!solicitud || solicitud.estado !== 'Pendiente') throw new ErrorPortal('La solicitud ya no está pendiente.')
      if (solicitud.empleadoId === yo.id) throw new ErrorPortal('No puedes resolver tu propia solicitud.')
      if (!aprobar && comentario.trim().length < 5) throw new ErrorPortal('Explica el motivo del rechazo.')
      if (aprobar && solicitud.tipo === 'Vacaciones') {
        const dias = diasHabiles(solicitud.desde, solicitud.hasta)
        const empleado = datos.empleados.find((e) => e.id === solicitud.empleadoId)
        if (!empleado || empleado.diasVacaciones < dias)
          throw new ErrorPortal(`No hay saldo suficiente: quedan ${empleado?.diasVacaciones ?? 0} días.`)
        datos.empleados = datos.empleados.map((e) => (e.id === empleado.id ? { ...e, diasVacaciones: e.diasVacaciones - dias } : e))
      }
      datos.solicitudes = datos.solicitudes.map((s) => (s.id === id
        ? { ...s, estado: aprobar ? 'Aprobada' : 'Rechazada', comentario: comentario.trim() || undefined }
        : s))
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
