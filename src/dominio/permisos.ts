// Reglas de acceso por rol. Reflejan las políticas RLS previstas para Supabase.
import { categoriaDe } from '@/datos/catalogos'
import type { Ausencia, Bono, Datos, Departamento, Empleado, Evaluacion, Rol, RutaInduccion, Solicitud } from '@/tipos'
import { planAplica } from './bonos'
import { aplicaA, definitiva } from './desempeno'

export const NOMBRE_ROL: Record<Rol, string> = {
  trabajador: 'Trabajador',
  supervisor: 'Supervisor',
  admin: 'RR. HH.',
}

/** Pantalla inicial de cada rol después de iniciar sesión. */
export const INICIO: Record<Rol, string> = {
  trabajador: '/portal',
  supervisor: '/portal',
  admin: '/rrhh',
}

export const esGestor = (u: Empleado) => u.activo && u.rol === 'admin'
export const puedeSupervisar = (u: Empleado) => u.activo && (u.rol === 'supervisor' || u.rol === 'admin')

export const equipoDe = (id: string, empleados: Empleado[]) =>
  empleados.filter((e) => e.supervisorId === id)

/** Devuelve un mensaje si el supervisor elegido no es válido. */
export function validarSupervisor(empleadoId: string, supervisorId: string | null, empleados: Empleado[]): string | undefined {
  if (supervisorId === null) return undefined
  if (supervisorId === empleadoId) return 'Una persona no puede ser su propio supervisor.'
  const supervisor = empleados.find((e) => e.id === supervisorId)
  if (!supervisor || !puedeSupervisar(supervisor)) return 'Elige un supervisor activo con rol de supervisor o de RR. HH.'
  // Recorre la cadena hacia arriba para impedir ciclos (A supervisa a B y B a A).
  const visitados = new Set<string>()
  for (let actual: Empleado | undefined = supervisor; actual; actual = empleados.find((e) => e.id === actual?.supervisorId)) {
    if (actual.id === empleadoId) return 'Esa asignación crearía un ciclo de supervisión.'
    if (visitados.has(actual.id)) break
    visitados.add(actual.id)
  }
  return undefined
}

/** Proyección de una solicitud para calendarios: sin motivo ni tipo de permiso. */
function aAusencia(s: Solicitud, departamento: Departamento, ver: 'completa' | 'nombre' | 'anonima'): Ausencia {
  return {
    id: `a-${s.id}`,
    solicitudId: ver === 'completa' ? s.id : null,
    empleadoId: ver === 'anonima' ? null : s.empleadoId,
    departamento,
    categoria: categoriaDe(s.tipo),
    estado: s.estado as Ausencia['estado'],
    desde: s.desde,
    hasta: s.hasta,
  }
}

/**
 * Inducción vista por el supervisor: sin documentos personales restringidos, sin la observación de RR. HH.
 * sobre ellos y sin el motivo de las extensiones (podría revelar una ausencia médica).
 */
function induccionParaSupervisor(r: RutaInduccion): RutaInduccion {
  return {
    ...r,
    etapas: r.etapas.map((e) => ({
      ...e,
      tareas: e.tareas.map((t) => (t.restringida ? { ...t, archivo: undefined, nota: undefined, observacion: undefined } : t)),
    })),
    extensiones: r.extensiones.map((x) => ({ ...x, motivo: 'Justificación reservada a Recursos Humanos.' })),
    historial: r.historial.map((h) => (h.accion.startsWith('Plazo extendido') || h.accion === 'Corrección solicitada' ? { ...h, detalle: undefined } : h)),
  }
}

/**
 * La persona evaluada solo ve el contenido cuando RR. HH. valida su evaluación:
 * antes ve el estado, pero no borradores, calificaciones ni devoluciones.
 */
function evaluacionPropia(e: Evaluacion): Evaluacion {
  if (definitiva(e)) return e
  return {
    ...e, calificaciones: [], fortalezas: '', mejoras: '', observaciones: '', resultado: null, envios: [],
    historial: e.historial.map((h) => ({ ...h, detalle: undefined })),
  }
}

/** El supervisor ve en qué estado está el bono de su equipo, pero nunca montos ni planes con montos. */
function bonoSinMontos(b: Bono): Bono {
  return {
    ...b, montosOcultos: true, tasa: null, plan: { ...b.plan, montoMaximo: 0, escala: [] },
    calculo: { ...b.calculo, monto: null, montoUsd: null, montoBs: null, porcentaje: null, formula: [] },
    historial: b.historial.map((h) => ({ ...h, detalle: undefined })),
  }
}

/**
 * Filtra los datos que una persona puede ver, como lo hará RLS:
 * - RR. HH. ve todo.
 * - Un supervisor ve la ficha, la inducción y las ausencias (sin motivo ni tipo) de su equipo directo.
 * - Cada persona ve la cobertura de su departamento de forma anónima.
 * - Solicitudes, soportes e incidencias ajenas solo los ve RR. HH.
 * - Las plantillas de inducción y la comparación entre cohortes solo las ve RR. HH.
 */
export function datosVisibles(datos: Datos, usuarioId: string): Datos {
  const usuario = datos.empleados.find((e) => e.id === usuarioId)
  const vacio = { solicitudes: [], inducciones: [], plantillas: [], reconocimientos: [], matrices: [], objetivos: [], ciclos: [], evaluaciones: [], planes: [], bonos: [], verificaciones: [], distinciones: [], compensaciones: [], postergaciones: [], estimaciones: [], incidencias: [], soportes: [], ausencias: [], plantilla: {}, accesos: [] }
  if (!usuario?.activo) return { ...datos, ...vacio, empleados: usuario ? [usuario] : [] }

  const deptoDe = new Map(datos.empleados.map((e) => [e.id, e.departamento]))
  const activos = datos.empleados.filter((e) => e.activo)
  const gestor = esGestor(usuario)
  const equipo = new Set(puedeSupervisar(usuario) ? equipoDe(usuario.id, datos.empleados).map((e) => e.id) : [])
  const deptos = new Set<Departamento>(gestor
    ? activos.map((e) => e.departamento)
    : [usuario.departamento, ...datos.empleados.filter((e) => equipo.has(e.id)).map((e) => e.departamento)])

  const plantilla: Datos['plantilla'] = {}
  for (const e of activos) if (deptos.has(e.departamento)) plantilla[e.departamento] = (plantilla[e.departamento] ?? 0) + 1

  const ausencias = datos.solicitudes
    .filter((s) => s.estado !== 'Rechazada' && activos.some((e) => e.id === s.empleadoId))
    .flatMap((s) => {
      const depto = deptoDe.get(s.empleadoId)!
      if (gestor || s.empleadoId === usuario.id) return [aAusencia(s, depto, 'completa')]
      if (equipo.has(s.empleadoId)) return [aAusencia(s, depto, 'nombre')]
      if (deptos.has(depto)) return [aAusencia(s, depto, 'anonima')]
      return []
    })

  if (gestor) return { ...datos, ausencias, plantilla }

  const conEquipo = new Set([usuario.id, ...equipo])
  const propio = <T extends { empleadoId: string }>(x: T) => x.empleadoId === usuario.id
  return {
    ...datos,
    empleados: datos.empleados.filter((e) => conEquipo.has(e.id)),
    solicitudes: datos.solicitudes.filter(propio),
    inducciones: datos.inducciones.filter((r) => conEquipo.has(r.empleadoId))
      .map((r) => (r.empleadoId === usuario.id ? r : induccionParaSupervisor(r))),
    plantillas: [],
    reconocimientos: datos.reconocimientos.filter((x) => conEquipo.has(x.empleadoId)),
    // Desempeño: objetivos que aplican a la persona o a su equipo; evaluaciones propias y del equipo directo.
    matrices: [],
    objetivos: datos.objetivos.filter((o) => datos.empleados.some((e) => conEquipo.has(e.id) && aplicaA(o, e))),
    evaluaciones: datos.evaluaciones.filter((e) => conEquipo.has(e.empleadoId))
      .map((e) => (e.empleadoId === usuario.id ? evaluacionPropia(e) : e)),
    // Bonos: cada persona ve los planes que le aplican y sus propios montos; del equipo, solo el estado.
    planes: datos.planes.filter((p) => planAplica(p, usuario)),
    bonos: datos.bonos.filter((b) => conEquipo.has(b.empleadoId)).map((b) => (b.empleadoId === usuario.id ? b : bonoSinMontos(b))),
    verificaciones: datos.verificaciones.filter((v) => v.empleadoId === usuario.id),
    // Compensación y vacaciones: solo la persona titular (y RR. HH.). El supervisor no las ve.
    compensaciones: datos.compensaciones.filter((c) => c.empleadoId === usuario.id),
    postergaciones: datos.postergaciones.filter((x) => x.empleadoId === usuario.id),
    estimaciones: datos.estimaciones.filter((x) => x.entrada.empleadoId === usuario.id && x.estado === 'Revisada'),
    distinciones: datos.distinciones.filter((x) => (x.empleadoId === usuario.id && x.estado === 'Validado') || (equipo.has(x.empleadoId) && (x.estado === 'Validado' || x.propuestoPor === usuario.id))),
    incidencias: datos.incidencias.filter(propio),
    soportes: datos.soportes.filter(propio),
    ausencias,
    plantilla,
    // El estado de las cuentas de acceso es exclusivo de RR. HH.
    accesos: [],
  }
}
