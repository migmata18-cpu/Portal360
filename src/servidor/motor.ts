// Motor de cálculo del servidor (Edge Function «motor-calculo», fase 5).
//
// Los montos definitivos de bonos y las estimaciones vacacionales revisadas nunca los envía el
// navegador: la base solo acepta registrarlos con service_role (registrar_calculo_bono y
// registrar_estimacion_vacacional). Este módulo:
//   1. valida el JWT de la sesión con Supabase Auth;
//   2. comprueba en la base que la persona es de RR. HH., con ficha y acceso activos;
//   3. lee los datos con permisos de servidor y calcula con las MISMAS reglas del modo
//      demostración (src/dominio), que ya tienen pruebas automáticas;
//   4. registra el resultado mediante las funciones de la base, que vuelven a validar
//      (período cerrado, monto dentro del tope, nadie calcula lo propio, sin duplicados).
// No usa Deno ni Node: recibe sus dependencias, así se prueba con Vitest y se empaqueta
// para la Edge Function con «npm run motor».
import { calcularBono, contextoDe, copiaPlan, periodosDe, planAplica, usosDe } from '@/dominio/bonos'
import { calcularVacaciones, calendarioDe, condicionesEn } from '@/dominio/vacaciones'
import type { Datos, Empleado, EntradaVacacional } from '@/tipos'

export interface ErrorBase { message: string; code?: string }

export interface DependenciasMotor {
  /** Valida el JWT con Supabase Auth y devuelve el id de la cuenta, o null si no es válido. */
  usuarioDelToken(jwt: string): Promise<string | null>
  /** Ficha de RR. HH. activa y con acceso activo vinculada a esa cuenta (o null). */
  fichaRRHH(authUserId: string): Promise<string | null>
  /** Todos los datos, leídos con service_role (nunca se devuelven al navegador). */
  leerDatos(): Promise<Datos>
  /** Llama a una función de la base con service_role. */
  rpc(funcion: string, args: Record<string, unknown>): Promise<{ data: unknown; error: ErrorBase | null }>
  /** Fecha de hoy en Venezuela (AAAA-MM-DD), igual que privado.hoy() en la base. */
  hoy(): string
}

export interface Respuesta { estado: number; cuerpo: { ok: boolean; mensaje: string; registrados?: number } }

const responder = (estado: number, ok: boolean, mensaje: string, extra: Partial<Respuesta['cuerpo']> = {}): Respuesta => ({ estado, cuerpo: { ok, mensaje, ...extra } })

/** Solo se muestran los mensajes preparados por la base; el resto se resume sin detalles técnicos. */
const MENSAJES_BASE = new Set(['42501', 'P0002', '23514', '23505', '22023', 'P0001'])
const mensajeDe = (e: ErrorBase) => (e.code && MENSAJES_BASE.has(e.code) ? e.message : 'La base de datos rechazó el registro.')

/** Fecha local de Venezuela (UTC−4), como privado.hoy(). */
export const hoyCaracas = (ahora = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)

interface PeticionBonos { accion: 'bonos'; planId: string; periodo: string; empleadoIds: string[] }
interface PeticionEstimacion { accion: 'estimacion'; entrada: EntradaVacacional }
type Peticion = PeticionBonos | PeticionEstimacion

function leerPeticion(cuerpo: unknown): Peticion | null {
  if (!cuerpo || typeof cuerpo !== 'object') return null
  const c = cuerpo as Record<string, unknown>
  if (c.accion === 'bonos' && typeof c.planId === 'string' && typeof c.periodo === 'string' && Array.isArray(c.empleadoIds)
      && c.empleadoIds.length <= 500 && c.empleadoIds.every((x) => typeof x === 'string')) {
    return { accion: 'bonos', planId: c.planId, periodo: c.periodo, empleadoIds: c.empleadoIds as string[] }
  }
  const e = c.entrada as Record<string, unknown> | undefined
  if (c.accion === 'estimacion' && e && typeof e.empleadoId === 'string' && Number.isInteger(e.periodo) && typeof e.inicio === 'string'
      && /^\d{4}-\d{2}-\d{2}$/.test(e.inicio) && Number.isInteger(e.dias) && typeof e.incluyeBono === 'boolean') {
    return { accion: 'estimacion', entrada: { empleadoId: e.empleadoId, periodo: e.periodo as number, inicio: e.inicio, dias: e.dias as number, incluyeBono: e.incluyeBono } }
  }
  return null
}

class Rechazo extends Error {}

function empleadoActivo(datos: Datos, id: string): Empleado {
  const e = datos.empleados.find((x) => x.id === id)
  if (!e?.activo) throw new Rechazo('El empleado no existe o está inactivo.')
  return e
}

/** Bonos: valida todo antes de registrar nada; la base vuelve a validar cada registro. */
async function calcularBonos(p: PeticionBonos, yo: string, datos: Datos, deps: DependenciasMotor): Promise<Respuesta> {
  const plan = datos.planes.find((x) => x.id === p.planId)
  if (plan?.estado !== 'Activa') throw new Rechazo('Selecciona un plan activo.')
  const periodo = periodosDe(plan).find((x) => x.desde === p.periodo)
  if (!periodo) throw new Rechazo('Selecciona un período del plan.')
  const hoy = deps.hoy()
  if (periodo.hasta >= hoy) throw new Rechazo('El período aún no termina: solo se admite una estimación.')
  const ids = [...new Set(p.empleadoIds)]
  if (!ids.length) throw new Rechazo('Selecciona al menos una persona.')
  const calculos = ids.map((id) => {
    const e = empleadoActivo(datos, id)
    if (e.id === yo) throw new Rechazo('No puedes calcular tu propio bono.')
    if (!planAplica(plan, e, periodo)) throw new Rechazo(`El plan no aplica a ${e.nombre} en este período.`)
    const previos = datos.bonos.filter((b) => b.planId === plan.id && b.periodo.desde === periodo.desde && b.empleadoId === id)
    if (previos.some((b) => b.estado !== 'Anulado')) throw new Rechazo(`${e.nombre} ya tiene un cálculo definitivo de este plan en el período. Anúlalo con justificación para recalcular.`)
    const calculo = calcularBono(copiaPlan(plan), contextoDe(datos, e, periodo, plan.id, hoy), 'Definitivo')
    if (calculo.estado === 'Pendiente de datos') throw new Rechazo(`Faltan datos para ${e.nombre}: ${calculo.faltantes[0]}`)
    return { e, calculo }
  })
  let registrados = 0
  for (const { e, calculo } of calculos) {
    const elegible = calculo.estado === 'Elegible'
    const { error } = await deps.rpc('registrar_calculo_bono', {
      p_plan: plan.id, p_periodo_desde: periodo.desde, p_empleado: e.id, p_calculado_por: yo, p_calculo: calculo,
      p_monto: elegible ? (calculo.monto ?? 0) : 0, p_monto_usd: calculo.montoUsd, p_monto_bs: calculo.montoBs, p_elegible: elegible,
      p_usos: elegible ? usosDe(calculo) : [],
    })
    if (error) {
      const previo = registrados ? ` Se registraron ${registrados} de ${calculos.length} cálculos; el resto no se guardó.` : ''
      return responder(409, false, `${e.nombre}: ${mensajeDe(error)}${previo}`, { registrados })
    }
    registrados += 1
  }
  return responder(200, true, registrados === 1 ? 'Cálculo definitivo registrado.' : `${registrados} cálculos definitivos registrados.`, { registrados })
}

/** Estimación vacacional revisada y congelada. */
async function guardarEstimacion(p: PeticionEstimacion, yo: string, datos: Datos, deps: DependenciasMotor): Promise<Respuesta> {
  const { entrada } = p
  if (entrada.empleadoId === yo) throw new Rechazo('No puedes gestionar tu propia compensación ni tus propias vacaciones.')
  const e = empleadoActivo(datos, entrada.empleadoId)
  if (entrada.dias < 1 || entrada.dias > 90 || entrada.periodo < 1 || entrada.periodo > 80) throw new Rechazo('Revisa el período y los días de disfrute.')
  const bonoYaIncluido = datos.estimaciones.some((x) => x.estado === 'Revisada' && x.entrada.empleadoId === e.id && x.entrada.periodo === entrada.periodo && x.entrada.incluyeBono)
  if (entrada.incluyeBono && bonoYaIncluido) throw new Rechazo(`El bono vacacional del período ${entrada.periodo} ya está incluido en otra estimación revisada: se paga una sola vez.`)
  const hoy = deps.hoy()
  const comp = datos.compensaciones.find((c) => c.empleadoId === e.id)
  const calendario = calendarioDe(datos.configuracion)
  const calculo = calcularVacaciones(entrada, { empleado: e, compensacion: comp, parametros: datos.configuracion.vacaciones, calendario, tasas: datos.tasas, hoy, bonoYaIncluido })
  if (calculo.estado !== 'Calculado' || !calculo.disfrute) throw new Rechazo(`Pendiente de información: ${calculo.faltantes[0] ?? 'faltan datos'}`)
  const rango = [entrada.inicio, calculo.disfrute.reintegro]
  const montoBono = calculo.conceptos.find((c) => c.concepto === 'Bono vacacional')?.monto ?? 0
  const { error } = await deps.rpc('registrar_estimacion_vacacional', {
    p_empleado: e.id, p_creada_por: yo, p_periodo: entrada.periodo, p_inicio: entrada.inicio, p_dias: entrada.dias, p_incluye_bono: entrada.incluyeBono,
    p_moneda: calculo.moneda, p_total: calculo.total ?? 0, p_costo_adicional: calculo.costoAdicional ?? 0, p_monto_bono: entrada.incluyeBono ? montoBono : 0,
    p_calculo: calculo,
    p_calendario: { diasLaborables: [...datos.configuracion.diasLaborables], feriados: datos.configuracion.feriados.filter((f) => f.fecha >= rango[0] && f.fecha <= rango[1]) },
    p_condiciones: condicionesEn(comp, entrada.inicio),
  })
  if (error) return responder(409, false, mensajeDe(error))
  return responder(200, true, 'Estimación revisada y guardada.', { registrados: 1 })
}

export async function atenderMotor(
  peticion: { metodo: string; autorizacion: string | null; cuerpo: unknown }, deps: DependenciasMotor,
): Promise<Respuesta> {
  if (peticion.metodo !== 'POST') return responder(405, false, 'Método no permitido.')
  const jwt = /^Bearer\s+(.+)$/i.exec(peticion.autorizacion ?? '')?.[1]
  if (!jwt) return responder(401, false, 'Inicia sesión de nuevo.')
  const authId = await deps.usuarioDelToken(jwt)
  if (!authId) return responder(401, false, 'Tu sesión expiró. Inicia sesión de nuevo.')
  const yo = await deps.fichaRRHH(authId)
  if (!yo) return responder(403, false, 'Esta acción es exclusiva de Recursos Humanos.')
  const p = leerPeticion(peticion.cuerpo)
  if (!p) return responder(400, false, 'La solicitud no es válida.')
  try {
    const datos = await deps.leerDatos()
    return p.accion === 'bonos' ? await calcularBonos(p, yo, datos, deps) : await guardarEstimacion(p, yo, datos, deps)
  } catch (e) {
    if (e instanceof Rechazo) return responder(422, false, e.message)
    return responder(500, false, 'No se pudo completar el cálculo. Inténtalo de nuevo.')
  }
}
