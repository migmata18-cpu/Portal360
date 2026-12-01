import { useSyncExternalStore } from 'react'

// Preferencia compartida por toda la aplicación: el botón y las pistas leen el mismo valor.
const CLAVE = 'portal360-movimiento'
const avisos = new Set<() => void>()
const consulta = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null)

function leerElegido(): boolean | null {
  try {
    const v = localStorage.getItem(CLAVE)
    return v === 'reducido' ? true : v === 'normal' ? false : null
  } catch {
    return null
  }
}

let elegido = leerElegido()
const avisar = () => avisos.forEach((f) => f())

function suscribir(f: () => void) {
  avisos.add(f)
  const mq = consulta()
  mq?.addEventListener('change', f)
  return () => { avisos.delete(f); mq?.removeEventListener('change', f) }
}

const leer = () => elegido ?? !!consulta()?.matches

/** Respeta la preferencia del sistema y permite cambiarla desde la pantalla (se recuerda en este navegador). */
export function useMovimientoReducido(): [boolean, () => void] {
  const reducido = useSyncExternalStore(suscribir, leer, () => false)
  const alternar = () => {
    elegido = !reducido
    try {
      localStorage.setItem(CLAVE, elegido ? 'reducido' : 'normal')
    } catch {
      // Sin almacenamiento, la preferencia dura hasta recargar.
    }
    avisar()
  }
  return [reducido, alternar]
}
