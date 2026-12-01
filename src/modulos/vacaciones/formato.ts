import { useSesion } from '@/contexto/sesion'
import { esLaborable } from '@/dominio/calendario'
import { calcularVacaciones, calendarioDe, periodoSugerido, saldosVacacionales } from '@/dominio/vacaciones'
import type { Datos, Empleado, Moneda } from '@/tipos'
import { hoy, sumarDias } from '@/utilidades/fechas'

export const dinero = (n: number | null, moneda: Moneda) =>
  n === null ? 'Pendiente de información' : `${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${moneda}`

type Fuente = Pick<Datos, 'compensaciones' | 'solicitudes' | 'postergaciones' | 'configuracion' | 'estimaciones' | 'tasas'>

/** Ficha vacacional de una persona: saldos por período y estimación del período sugerido. */
export function fichaDe(d: Fuente, empleado: Empleado) {
  const compensacion = d.compensaciones.find((c) => c.empleadoId === empleado.id)
  const cal = calendarioDe(d.configuracion)
  const saldos = saldosVacacionales(empleado, d.solicitudes, d.postergaciones, compensacion, d.configuracion.vacaciones, cal, hoy())
  const periodo = periodoSugerido(saldos, empleado, hoy())
  const per = saldos.periodos.find((p) => p.numero === periodo)
  let inicio = hoy()
  for (let i = 0; i < 10 && !esLaborable(inicio, cal); i++) inicio = sumarDias(inicio, 1)
  const derecho = Math.min(d.configuracion.vacaciones.diasBase + (periodo - 1) * d.configuracion.vacaciones.incrementoAnual, d.configuracion.vacaciones.maximoVacaciones)
  const dias = per ? Math.max(per.pendientes, 1) : derecho
  const bonoYaIncluido = d.estimaciones.some((x) => x.estado === 'Revisada' && x.entrada.empleadoId === empleado.id && x.entrada.periodo === periodo && x.entrada.incluyeBono)
  const estimacion = calcularVacaciones({ periodo, inicio, dias, incluyeBono: true }, {
    empleado, compensacion, parametros: d.configuracion.vacaciones, calendario: cal, tasas: d.tasas, hoy: hoy(), bonoYaIncluido,
  })
  return { compensacion, saldos, periodo, estimacion, cal }
}

export function useFicha(empleado: Empleado | undefined) {
  const d = useSesion()
  return empleado ? fichaDe(d, empleado) : null
}
