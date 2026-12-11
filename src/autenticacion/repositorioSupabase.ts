// Repositorio del modo autenticado (fase 4).
//
// Conectado a Supabase en esta fase: identidad (mi_cuenta), fichas visibles según RLS, catálogo de
// cargos, alta y edición de fichas, cambio de rol, estado de las cuentas y gestión de accesos
// (Edge Function gestionar-acceso). El resto de los módulos se conectará en la fase 5: mientras
// tanto se muestran vacíos y sus acciones responden con un aviso claro, sin datos inventados.
import type { SupabaseClient } from '@supabase/supabase-js'
import { AccesoDenegado, ErrorPortal, type Repositorio } from '@/datos/repositorio'
import { crearConfiguracion } from '@/dominio/configuracion'
import type { Acceso, Datos, Departamento, Empleado, EstadoAcceso, Rol } from '@/tipos'
import { esEstadoCuenta, mensajeBase, mensajeCuenta, type EstadoCuenta } from './mensajes'

export const AVISO_FASE5 = 'Este módulo todavía no está conectado a Supabase: se conectará en la fase 5. En el modo autenticado solo funcionan las cuentas y las fichas de empleados.'

interface FilaEmpleado {
  id: string; nombre: string; correo: string; rol: Rol; supervisor_id: string | null; ingreso: string; dias_vacaciones: number
  activo: boolean; avatar_color: number | null; avatar_estilo: number | null
  cargos: { nombre: string } | null; departamentos: { nombre: string } | null
}
interface FilaAcceso {
  empleado_id: string; estado: string; acceso_activo: boolean; invitacion_enviada_en: string | null; invitacion_vence_en: string | null
  invitacion_vencida: boolean; ultimo_acceso: string | null
}
interface Catalogo { id: number; nombre: string }

const ESTADOS: EstadoAcceso[] = ['Sin cuenta', 'Invitación pendiente', 'Cuenta activa', 'Acceso desactivado']

export function aEmpleado(f: FilaEmpleado): Empleado {
  return {
    id: f.id, nombre: f.nombre, correo: f.correo, cargo: f.cargos?.nombre ?? '', departamento: (f.departamentos?.nombre ?? 'Operaciones') as Departamento,
    rol: f.rol, supervisorId: f.supervisor_id, ingreso: f.ingreso, diasVacaciones: f.dias_vacaciones, activo: f.activo,
    ...(f.avatar_color !== null && f.avatar_estilo !== null ? { avatar: { color: f.avatar_color, estilo: f.avatar_estilo } } : {}),
  }
}

export function aAcceso(f: FilaAcceso): Acceso {
  return {
    empleadoId: f.empleado_id, estado: ESTADOS.includes(f.estado as EstadoAcceso) ? (f.estado as EstadoAcceso) : 'Sin cuenta',
    accesoActivo: f.acceso_activo, invitacionEnviada: f.invitacion_enviada_en, invitacionVence: f.invitacion_vence_en,
    invitacionVencida: f.invitacion_vencida, ultimoAcceso: f.ultimo_acceso,
  }
}

/** Estado de la cuenta en sesión según la base (nunca según el navegador). */
export async function leerMiCuenta(cliente: SupabaseClient): Promise<{ estado: EstadoCuenta; empleadoId: string | null }> {
  const { data, error } = await cliente.rpc('mi_cuenta')
  if (error) throw new ErrorPortal(mensajeBase(error))
  const fila = (Array.isArray(data) ? data[0] : data) as { estado?: unknown; empleado_id?: string | null } | undefined
  if (!fila || !esEstadoCuenta(fila.estado)) throw new ErrorPortal('No se pudo comprobar tu cuenta. Inténtalo de nuevo.')
  return { estado: fila.estado, empleadoId: fila.estado === 'activa' ? (fila.empleado_id ?? null) : null }
}

/** Lee la respuesta de la Edge Function, también cuando responde con un error HTTP. */
async function respuestaFuncion(data: unknown, error: unknown): Promise<{ ok: boolean; mensaje: string; aviso?: string }> {
  if (!error) return (data ?? { ok: false, mensaje: '' }) as { ok: boolean; mensaje: string; aviso?: string }
  const contexto = (error as { context?: unknown }).context
  if (contexto instanceof Response) {
    const cuerpo = (await contexto.json().catch(() => null)) as { mensaje?: string } | null
    if (cuerpo?.mensaje) return { ok: false, mensaje: cuerpo.mensaje }
  }
  return { ok: false, mensaje: 'No se pudo contactar el servicio de cuentas (Edge Function gestionar-acceso). Revisa que esté publicada.' }
}

export function crearRepositorioSupabase(cliente: SupabaseClient): Repositorio {
  let cargos: Catalogo[] = []
  let departamentos: Catalogo[] = []

  const exigir = <T>(r: { data: T | null; error: { message?: string; code?: string } | null }): T => {
    if (r.error) throw new ErrorPortal(mensajeBase(r.error))
    return r.data as T
  }
  const idCargo = (nombre: string) => {
    const c = cargos.find((x) => x.nombre === nombre)
    if (!c) throw new ErrorPortal('Elige un cargo del catálogo.')
    return c.id
  }
  const idDepartamento = (nombre: string) => {
    const d = departamentos.find((x) => x.nombre === nombre)
    if (!d) throw new ErrorPortal('Elige un departamento existente.')
    return d.id
  }
  const pendiente = async () => { throw new ErrorPortal(AVISO_FASE5) }

  const repositorio: Repositorio = {
    async cargar(usuarioId) {
      const cuenta = await leerMiCuenta(cliente)
      if (cuenta.estado !== 'activa') throw new AccesoDenegado(mensajeCuenta(cuenta.estado))
      if (cuenta.empleadoId !== usuarioId) throw new AccesoDenegado('La sesión cambió. Inicia sesión de nuevo.')
      const [filas, listaCargos, listaDeptos] = await Promise.all([
        cliente.from('empleados').select('id, nombre, correo, rol, supervisor_id, ingreso, dias_vacaciones, activo, avatar_color, avatar_estilo, cargos(nombre), departamentos(nombre)').order('nombre'),
        cliente.from('cargos').select('id, nombre').order('nombre'),
        cliente.from('departamentos').select('id, nombre').order('nombre'),
      ])
      const empleados = exigir(filas as unknown as { data: FilaEmpleado[] | null; error: null }).map(aEmpleado)
      cargos = exigir(listaCargos as { data: Catalogo[] | null; error: null })
      departamentos = exigir(listaDeptos as { data: Catalogo[] | null; error: null })
      const yo = empleados.find((e) => e.id === usuarioId)
      // El estado de las cuentas solo lo devuelve la base a RR. HH. (estado_accesos exige el rol).
      const accesos = yo?.rol === 'admin' ? exigir(await cliente.rpc('estado_accesos') as { data: FilaAcceso[] | null; error: null }).map(aAcceso) : []
      const datos: Datos = {
        empleados, accesos, cargos: [...new Set(cargos.map((c) => c.nombre))],
        solicitudes: [], inducciones: [], plantillas: [], reconocimientos: [], matrices: [], objetivos: [], ciclos: [], evaluaciones: [], planes: [], bonos: [],
        tasas: [], verificaciones: [], distinciones: [], compensaciones: [], postergaciones: [], estimaciones: [], incidencias: [], soportes: [], ausencias: [],
        plantilla: {}, configuracion: crearConfiguracion(),
      }
      return datos
    },

    async guardarEmpleado(_usuarioId, id, c) {
      exigir(await cliente.rpc('actualizar_empleado', {
        p_id: id, p_nombre: c.nombre, p_cargo_id: idCargo(c.cargo), p_departamento_id: idDepartamento(c.departamento),
        p_supervisor_id: c.supervisorId, p_dias_vacaciones: c.diasVacaciones, p_activo: c.activo,
      }))
    },

    async crearEmpleado(_usuarioId, n) {
      exigir(await cliente.rpc('crear_empleado', {
        p_nombre: n.nombre.trim(), p_correo: n.correo.trim().toLowerCase(), p_cargo_id: idCargo(n.cargo), p_departamento_id: idDepartamento(n.departamento),
        p_rol: n.rol, p_supervisor_id: n.supervisorId, p_ingreso: n.ingreso, p_dias_vacaciones: n.diasVacaciones,
      }))
    },

    async cambiarRol(_usuarioId, id, rol) {
      exigir(await cliente.rpc('cambiar_rol', { p_id: id, p_rol: rol }))
    },

    // Operación privilegiada: la ejecuta la Edge Function con service_role, que vuelve a comprobar en la base
    // que la persona en sesión es de RR. HH. activa y que no actúa sobre sí misma.
    async gestionarAcceso(_usuarioId, empleadoId, accion, motivo) {
      const { data, error } = await cliente.functions.invoke('gestionar-acceso', { body: { accion, empleadoId, motivo } })
      const r = await respuestaFuncion(data, error)
      if (!r.ok) throw new ErrorPortal(r.mensaje || 'No se pudo completar la acción.')
      if (r.aviso) throw new ErrorPortal(`${r.mensaje} Atención: ${r.aviso}`)
    },

    guardarAvatar: async (_u, a) => { exigir(await cliente.rpc('guardar_avatar', { p_color: a.color, p_estilo: a.estilo })) },

    // ---- Fase 5 ----
    crearSolicitud: pendiente, planificarVacaciones: pendiente, resolverSolicitud: pendiente, cargarSoporte: pendiente, revisarSoporte: pendiente,
    guardarConfiguracion: pendiente, guardarPlantilla: pendiente, asignarInduccion: pendiente, entregarTarea: pendiente, revisarTarea: pendiente,
    observarTarea: pendiente, extenderPlazo: pendiente, anularReconocimiento: pendiente, guardarMatriz: pendiente, cambiarEstadoMatriz: pendiente,
    guardarObjetivo: pendiente, registrarAvance: pendiente, presentarEvidencia: pendiente, guardarCiclo: pendiente, cerrarCiclo: pendiente,
    asignarEvaluaciones: pendiente, reasignarEvaluador: pendiente, guardarEvaluacion: pendiente, enviarEvaluacion: pendiente, revisarEvaluacion: pendiente,
    cerrarEvaluacion: pendiente, observarEvaluacion: pendiente, responderObservacion: pendiente, guardarPlan: pendiente, cambiarEstadoPlan: pendiente,
    registrarTasa: pendiente, verificarCondicion: pendiente, calcularBonos: pendiente, avanzarBono: pendiente, registrarPago: pendiente, anularBono: pendiente,
    ajustarPago: pendiente, guardarCondiciones: pendiente, registrarSalario: pendiente, registrarPostergacion: pendiente, guardarEstimacion: pendiente,
    anularEstimacion: pendiente, conciliarSaldo: pendiente, proponerReconocimiento: pendiente, revisarReconocimiento: pendiente, anularDistincion: pendiente,
    registrarIncidencia: pendiente,
  }
  return repositorio
}
