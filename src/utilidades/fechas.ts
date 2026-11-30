// Las fechas se manejan como texto AAAA-MM-DD para evitar saltos por zona horaria.
export function aISO(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${fecha.getFullYear()}-${mes}-${dia}`
}

export function aFecha(iso: string): Date {
  const [anio, mes, dia] = iso.split('-').map(Number)
  return new Date(anio, mes - 1, dia)
}

export const hoy = () => aISO(new Date())
export const ahora = () => new Date().toISOString()

export function sumarDias(iso: string, dias: number): string {
  const fecha = aFecha(iso)
  fecha.setDate(fecha.getDate() + dias)
  return aISO(fecha)
}

export const desdeHoy = (dias: number) => sumarDias(hoy(), dias)

/** Todas las fechas entre dos extremos, incluidos. */
export function fechasEntre(desde: string, hasta: string): string[] {
  const fechas: string[] = []
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) fechas.push(f)
  return fechas
}

export function formatear(iso: string): string {
  return aFecha(iso).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatearHora(isoCompleto: string): string {
  return new Date(isoCompleto).toLocaleString('es-VE', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export const textoDias = (n: number) => (n === 1 ? '1 día hábil' : `${n} días hábiles`)
