// Asistente de solicitudes: saldo, días hábiles, cobertura y fechas alternativas.
// No calcula pagos: la estimación legal llegará con la fase 2C (LOTTT y BCV).
import type { Ausencia, Configuracion, Departamento, Empleado, Solicitud } from '@/tipos'
import { fechasEntre, hoy, sumarDias } from '@/utilidades/fechas'
import { diasHabiles, esLaborable, feriadoEn, finDePeriodo } from './calendario'
import { coberturaDia, peorNivel, type Cobertura, type Nivel } from './cobertura'
import { esProtegido } from './configuracion'
import { comprometidos, validarSolicitud, type DatosSolicitud, type Errores } from './solicitudes'

export interface Contexto {
  empleado: Empleado
  propias: Solicitud[]
  ausencias: Ausencia[]
  plantilla: Partial<Record<Departamento, number>>
  config: Configuracion
}

export interface DiaAnalizado {
  fecha: string
  laborable: boolean
  feriado?: string
  cobertura: Cobertura | null
}

export interface Analisis {
  dias: number
  saldo: { disponible: number; comprometido: number; posterior: number } | null
  porDia: DiaAnalizado[]
  nivel: Nivel
  errores: Errores<DatosSolicitud>
  advertencias: string[]
  sugerencias: { desde: string; hasta: string }[]
  protegido: boolean
}

const MAX_DIAS_DETALLE = 62

/** Cobertura del departamento contando la solicitud nueva (extra = 1). */
function coberturaPeriodo(desde: string, hasta: string, ctx: Contexto): DiaAnalizado[] {
  const { departamento } = ctx.empleado
  const total = ctx.plantilla[departamento] ?? 0
  // La propia persona no se cuenta dos veces si ya tiene una ausencia visible.
  const ajenas = ctx.ausencias.filter((a) => a.empleadoId !== ctx.empleado.id)
  return fechasEntre(desde, hasta).slice(0, MAX_DIAS_DETALLE).map((fecha) => {
    const laborable = esLaborable(fecha, ctx.config)
    return {
      fecha, laborable,
      feriado: feriadoEn(fecha, ctx.config)?.nombre,
      cobertura: laborable ? coberturaDia(departamento, fecha, ajenas, total, ctx.config.umbrales[departamento], 1) : null,
    }
  })
}

const sinSolape = (desde: string, hasta: string, propias: Solicitud[]) =>
  !propias.some((s) => s.estado !== 'Rechazada' && desde <= s.hasta && hasta >= s.desde)

/** Hasta 3 períodos con los mismos días hábiles, sin solapes ni cobertura crítica. */
export function sugerirFechas(dias: number, desde: string, ctx: Contexto): { desde: string; hasta: string }[] {
  const sugerencias: { desde: string; hasta: string }[] = []
  let inicio = sumarDias(desde > hoy() ? desde : hoy(), 1)
  for (let i = 0; i < 90 && sugerencias.length < 3; i++, inicio = sumarDias(inicio, 1)) {
    if (!esLaborable(inicio, ctx.config)) continue
    const fin = finDePeriodo(inicio, dias, ctx.config)
    if (!sinSolape(inicio, fin, ctx.propias)) continue
    if (peorNivel(coberturaPeriodo(inicio, fin, ctx).map((d) => d.cobertura?.nivel ?? 'Sin datos')) === 'Crítica') continue
    sugerencias.push({ desde: inicio, hasta: fin })
    inicio = fin // la siguiente sugerencia empieza después de esta
  }
  return sugerencias
}

export function analizarSolicitud(datos: DatosSolicitud, ctx: Contexto): Analisis {
  const { config } = ctx
  const errores = validarSolicitud(datos, ctx.empleado, ctx.propias, config)
  const protegido = esProtegido(datos.tipo, config)
  const fechasValidas = !!datos.desde && !!datos.hasta && datos.desde <= datos.hasta
  const dias = fechasValidas ? diasHabiles(datos.desde, datos.hasta, config) : 0
  const porDia = fechasValidas ? coberturaPeriodo(datos.desde, datos.hasta, ctx) : []
  const nivel = peorNivel(porDia.map((d) => d.cobertura?.nivel ?? 'Sin datos'))

  const advertencias: string[] = []
  const criticos = porDia.filter((d) => d.cobertura?.nivel === 'Crítica').length
  const atencion = porDia.filter((d) => d.cobertura?.nivel === 'Atención').length
  if (criticos) advertencias.push(`La cobertura de ${ctx.empleado.departamento} sería crítica en ${criticos === 1 ? '1 día' : `${criticos} días`}. RR. HH. lo tendrá en cuenta al decidir.`)
  else if (atencion) advertencias.push(`La cobertura de ${ctx.empleado.departamento} requiere atención en ${atencion === 1 ? '1 día' : `${atencion} días`}.`)
  if (protegido && (criticos || atencion)) advertencias.push('Este permiso está protegido: la cobertura no impide enviarlo.')
  if (porDia.some((d) => d.feriado)) advertencias.push('El período incluye feriados, que no se descuentan.')

  const conflicto = !!errores.desde?.startsWith('Ya tienes') || criticos > 0
  const sugerencias = !protegido && dias > 0 && conflicto ? sugerirFechas(dias, datos.desde, ctx) : []

  const saldo = datos.tipo === 'Vacaciones'
    ? (() => {
        const comprometido = comprometidos(ctx.propias, config)
        return { disponible: ctx.empleado.diasVacaciones, comprometido, posterior: ctx.empleado.diasVacaciones - comprometido - dias }
      })()
    : null

  return { dias, saldo, porDia, nivel, errores, advertencias, sugerencias, protegido }
}
