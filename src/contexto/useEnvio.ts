import { useState } from 'react'
import { ErrorPortal } from '@/datos/repositorio'

/** Ejecuta un envío asíncrono, evita dobles clics y traduce el error a un mensaje. */
export function useEnvio() {
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  const enviar = async (accion: () => Promise<void>): Promise<boolean> => {
    if (enviando) return false
    setEnviando(true)
    setError('')
    try {
      await accion()
      return true
    } catch (e) {
      setError(e instanceof ErrorPortal ? e.message : 'No se pudo completar la acción. Inténtalo de nuevo.')
      return false
    } finally {
      setEnviando(false)
    }
  }

  return { enviando, error, enviar }
}
