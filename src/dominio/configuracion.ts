import { DEPARTAMENTOS } from '@/datos/catalogos'
import type { ConfigPermiso, Configuracion, TipoSolicitud } from '@/tipos'
import { feriadosReferencia } from './calendario'
import { MINIMOS_LEGALES, validarParametros } from './vacaciones'

export const PERMISOS_PREDETERMINADOS: ConfigPermiso[] = [
  { tipo: 'Permiso personal', requiereSoporte: false, documento: '', plazoDias: 0, protegido: false, retroactivoDias: 0 },
  { tipo: 'Permiso médico', requiereSoporte: true, documento: 'Récipe o constancia médica', plazoDias: 5, protegido: true, retroactivoDias: 15 },
  { tipo: 'Permiso por estudios', requiereSoporte: true, documento: 'Constancia de estudios o de evaluación', plazoDias: 5, protegido: false, retroactivoDias: 0 },
  { tipo: 'Permiso por duelo', requiereSoporte: true, documento: 'Acta de defunción u otro soporte', plazoDias: 10, protegido: true, retroactivoDias: 15 },
]

export const CATEGORIAS_PREDETERMINADAS = [
  { nombre: 'Sobresaliente', minimo: 90 },
  { nombre: 'Destacado', minimo: 75 },
  { nombre: 'Satisfactorio', minimo: 60 },
  { nombre: 'En desarrollo', minimo: 40 },
  { nombre: 'Insuficiente', minimo: 0 },
]

export function crearConfiguracion(anio = new Date().getFullYear()): Configuracion {
  return {
    diasLaborables: [1, 2, 3, 4, 5],
    feriados: [...feriadosReferencia(anio), ...feriadosReferencia(anio + 1)],
    permisos: structuredClone(PERMISOS_PREDETERMINADOS),
    umbrales: Object.fromEntries(DEPARTAMENTOS.map((d) => [d, { atencion: 70, critica: 50 }])) as Configuracion['umbrales'],
    desempeno: { categorias: structuredClone(CATEGORIAS_PREDETERMINADAS), umbralBono: 75 },
    induccion: { maxCorrecciones: 1 },
    vacaciones: structuredClone(MINIMOS_LEGALES),
    bonos: { separacionEstricta: true }, // fija desde la fase 4
  }
}

/** Configuración del tipo de permiso; las vacaciones no tienen. */
export const configDe = (tipo: TipoSolicitud, config: Configuracion) =>
  config.permisos.find((p) => p.tipo === tipo)

export const esProtegido = (tipo: TipoSolicitud, config: Configuracion) => !!configDe(tipo, config)?.protegido

export function validarConfiguracion(c: Configuracion): string[] {
  const errores: string[] = []
  const entero = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
  if (c.diasLaborables.length === 0) errores.push('Marca al menos un día laborable.')
  for (const p of c.permisos) {
    if (!entero(p.plazoDias, 0, 60)) errores.push(`${p.tipo}: el plazo debe ser un entero entre 0 y 60 días.`)
    if (!entero(p.retroactivoDias, 0, 60)) errores.push(`${p.tipo}: la retroactividad debe ser un entero entre 0 y 60 días.`)
    if (p.requiereSoporte && p.documento.trim().length < 3) errores.push(`${p.tipo}: indica el documento requerido.`)
    if (p.requiereSoporte && p.plazoDias < 1) errores.push(`${p.tipo}: el plazo para presentar el soporte debe ser de al menos 1 día.`)
  }
  const fechas = new Set<string>()
  for (const f of c.feriados) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) errores.push('Hay un feriado con fecha inválida.')
    if (fechas.has(f.fecha)) errores.push(`El ${f.fecha} está registrado dos veces.`)
    if (f.nombre.trim().length < 3) errores.push(`El feriado del ${f.fecha} necesita un nombre.`)
    fechas.add(f.fecha)
  }
  for (const [d, u] of Object.entries(c.umbrales)) {
    if (!(entero(u.critica, 1, 99) && entero(u.atencion, 2, 100) && u.critica < u.atencion))
      errores.push(`${d}: el umbral crítico debe ser menor que el de atención, ambos entre 1 y 100.`)
  }
  const cats = c.desempeno.categorias
  if (cats.length < 2 || cats.length > 6) errores.push('Define entre 2 y 6 categorías de desempeño.')
  if (cats.some((x) => x.nombre.trim().length < 3)) errores.push('Cada categoría de desempeño necesita un nombre de al menos 3 caracteres.')
  if (new Set(cats.map((x) => x.nombre.trim().toLowerCase())).size !== cats.length) errores.push('Los nombres de las categorías no pueden repetirse.')
  if (cats.some((x) => !entero(x.minimo, 0, 100))) errores.push('El mínimo de cada categoría debe ser un entero entre 0 y 100.')
  else if (new Set(cats.map((x) => x.minimo)).size !== cats.length) errores.push('Dos categorías no pueden tener el mismo mínimo.')
  else if (!cats.some((x) => x.minimo === 0)) errores.push('Una categoría debe empezar en 0 para que todo resultado tenga categoría.')
  if (!entero(c.desempeno.umbralBono, 0, 100)) errores.push('La puntuación mínima para bonos debe ser un entero entre 0 y 100.')
  errores.push(...validarParametros(c.vacaciones))
  if (!entero(c.induccion.maxCorrecciones, 0, 10)) errores.push('Las correcciones máximas para Onboarding Estrella deben ser un entero entre 0 y 10.')
  return errores
}
