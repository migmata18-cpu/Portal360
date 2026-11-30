// Calendario laboral: días laborables, feriados y días hábiles.
import type { Configuracion, Feriado } from '@/tipos'
import { aFecha, fechasEntre, sumarDias } from '@/utilidades/fechas'

export type CalendarioLaboral = Pick<Configuracion, 'diasLaborables' | 'feriados'>

/** Domingo de Pascua (algoritmo gregoriano anónimo). */
export function pascua(anio: number): string {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/**
 * Feriados nacionales de REFERENCIA (LOTTT art. 184 y Ley de Fiestas Nacionales).
 * Pendientes de validación legal en la fase 2C: RR. HH. puede editarlos.
 */
export function feriadosReferencia(anio: number): Feriado[] {
  const p = pascua(anio)
  const f = (fecha: string, nombre: string): Feriado => ({ fecha, nombre, origen: 'Nacional' })
  return [
    f(`${anio}-01-01`, 'Año Nuevo'),
    f(sumarDias(p, -48), 'Lunes de Carnaval'),
    f(sumarDias(p, -47), 'Martes de Carnaval'),
    f(sumarDias(p, -3), 'Jueves Santo'),
    f(sumarDias(p, -2), 'Viernes Santo'),
    f(`${anio}-04-19`, 'Declaración de la Independencia'),
    f(`${anio}-05-01`, 'Día del Trabajador'),
    f(`${anio}-06-24`, 'Batalla de Carabobo'),
    f(`${anio}-07-05`, 'Día de la Independencia'),
    f(`${anio}-07-24`, 'Natalicio del Libertador'),
    f(`${anio}-10-12`, 'Día de la Resistencia Indígena'),
    f(`${anio}-12-24`, 'Nochebuena'),
    f(`${anio}-12-25`, 'Navidad'),
    f(`${anio}-12-31`, 'Fin de año'),
  ].sort((x, y) => x.fecha.localeCompare(y.fecha))
}

export const feriadoEn = (fecha: string, cal: CalendarioLaboral) => cal.feriados.find((f) => f.fecha === fecha)

export const esLaborable = (fecha: string, cal: CalendarioLaboral) =>
  cal.diasLaborables.includes(aFecha(fecha).getDay()) && !feriadoEn(fecha, cal)

/** Días laborables del período, sin feriados. */
export const diasHabiles = (desde: string, hasta: string, cal: CalendarioLaboral) =>
  desde > hasta ? 0 : fechasEntre(desde, hasta).filter((f) => esLaborable(f, cal)).length

/** Fecha final de un período de `dias` días hábiles que empieza en `desde`. */
export function finDePeriodo(desde: string, dias: number, cal: CalendarioLaboral): string {
  let f = desde, cuenta = esLaborable(desde, cal) ? 1 : 0
  for (let guardia = 0; cuenta < dias && guardia < 400; guardia++) {
    f = sumarDias(f, 1)
    if (esLaborable(f, cal)) cuenta++
  }
  return f
}

/** Semanas del mes (lunes a domingo); null en los huecos. */
export function semanasDelMes(mes: string): (string | null)[][] {
  const primero = `${mes}-01`
  const inicio = (aFecha(primero).getDay() + 6) % 7 // lunes = 0
  const [anio, m] = mes.split('-').map(Number)
  const total = new Date(anio, m, 0).getDate()
  const celdas: (string | null)[] = [...Array(inicio).fill(null), ...fechasEntre(primero, `${mes}-${String(total).padStart(2, '0')}`)]
  while (celdas.length % 7) celdas.push(null)
  return Array.from({ length: celdas.length / 7 }, (_, i) => celdas.slice(i * 7, i * 7 + 7))
}
