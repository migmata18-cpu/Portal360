// Ayudas compartidas por las pruebas automáticas.
import { crearConfiguracion } from '@/dominio/configuracion'
import type { Configuracion } from '@/tipos'
import { aISO } from '@/utilidades/fechas'

/** Lunes dentro de `semanas` semanas, más `dias` días (fecha local). */
export function lunes(semanas: number, dias = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7) + semanas * 7 + dias)
  return aISO(d)
}

/** Configuración sin feriados: las pruebas no dependen de la fecha en que se ejecutan. */
export const configSinFeriados = (): Configuracion => ({ ...crearConfiguracion(), feriados: [] })
