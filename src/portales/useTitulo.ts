import { useEffect } from 'react'
import { useLocation } from 'react-router'

/** Pone el título de la pestaña y vuelve arriba al cambiar de pantalla. */
export function useTitulo(titulos: Record<string, string>) {
  const { pathname } = useLocation()
  const titulo = titulos[pathname.replace(/\/$/, '')] ?? 'Portal360'
  useEffect(() => {
    document.title = `${titulo} | Portal360`
    window.scrollTo(0, 0)
  }, [titulo])
  return titulo
}
