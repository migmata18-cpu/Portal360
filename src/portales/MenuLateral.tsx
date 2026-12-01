import { ChevronsLeft, ChevronsRight, Menu, Orbit, X } from 'lucide-react'
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { Cargando, Persona } from '@/componentes/Basicos'
import { useUsuario } from '@/contexto/sesion'
import { BarraDemo } from './comunes'
import { estaActiva, type GrupoMenu } from './menu'

/** Teléfonos y tablets: hasta 1023 px el menú es un panel desplegable. */
const CONSULTA_MOVIL = '(max-width: 1023px)'
const CLAVE_CONTRAIDO = 'portal360.menu-contraido'

function suscribirMovil(avisar: () => void) {
  const m = window.matchMedia(CONSULTA_MOVIL)
  m.addEventListener('change', avisar)
  return () => m.removeEventListener('change', avisar)
}
const useEsMovil = () => useSyncExternalStore(suscribirMovil, () => window.matchMedia(CONSULTA_MOVIL).matches, () => false)

// La preferencia de contraer el menú es solo una comodidad: si el navegador no permite guardarla, se ignora.
function leerContraido() {
  try { return window.localStorage.getItem(CLAVE_CONTRAIDO) === 'si' } catch { return false }
}
function guardarContraido(valor: boolean) {
  try { window.localStorage.setItem(CLAVE_CONTRAIDO, valor ? 'si' : 'no') } catch { /* sin almacenamiento disponible */ }
}

const ENFOCABLES = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface Props {
  /** «claro» para Mi Portal y «oscuro» para la Consola de RR. HH.: conserva la diferencia visual entre portales. */
  tema: 'claro' | 'oscuro'
  subtitulo: string
  etiqueta: string
  grupos: GrupoMenu[]
  titulo: string
  pie?: ReactNode
}

/**
 * Estructura común de los portales: menú lateral fijo (contraíble) en computadoras
 * y panel desplegable desde la izquierda en teléfonos y tablets.
 */
export function MenuLateral({ tema, subtitulo, etiqueta, grupos, titulo, pie }: Props) {
  const usuario = useUsuario()
  const { pathname } = useLocation()
  const movil = useEsMovil()
  const [abierto, setAbierto] = useState(false)
  const [contraido, setContraido] = useState(leerContraido)
  const panel = useRef<HTMLElement>(null)
  const hamburguesa = useRef<HTMLButtonElement>(null)
  const cerrarBoton = useRef<HTMLButtonElement>(null)
  const [rutaAbierta, setRutaAbierta] = useState(pathname)
  const visibleMovil = movil && abierto

  const cerrar = useCallback((devolverFoco = true) => {
    setAbierto(false)
    if (devolverFoco) requestAnimationFrame(() => hamburguesa.current?.focus())
  }, [])

  // Al navegar (también con atrás/adelante) el panel se cierra.
  if (rutaAbierta !== pathname) {
    setRutaAbierta(pathname)
    if (abierto) setAbierto(false)
  }

  // Panel abierto en móvil: foco dentro, Escape para cerrar, Tab no sale del panel y la página no se desplaza detrás.
  useEffect(() => {
    if (!visibleMovil) return
    // Se espera un cuadro: el panel deja de estar oculto antes de recibir el foco.
    const cuadro = requestAnimationFrame(() => cerrarBoton.current?.focus())
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar() }
      if (e.key !== 'Tab' || !panel.current) return
      const elementos = [...panel.current.querySelectorAll<HTMLElement>(ENFOCABLES)]
      if (elementos.length === 0) return
      // El panel controla el orden del Tab: no depende de que el navegador recorra enlaces (Safari no lo hace por omisión).
      e.preventDefault()
      const i = elementos.indexOf(document.activeElement as HTMLElement)
      const siguiente = i === -1 ? (e.shiftKey ? elementos.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + elementos.length) % elementos.length
      elementos[siguiente].focus()
    }
    const desplazamiento = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', alPulsar)
    return () => {
      cancelAnimationFrame(cuadro)
      document.removeEventListener('keydown', alPulsar)
      document.body.style.overflow = desplazamiento
    }
  }, [visibleMovil, cerrar])

  const alternarContraido = () => setContraido((c) => { guardarContraido(!c); return !c })
  const compacto = contraido && !movil

  const clases = ['lateral', `tema-${tema}`, visibleMovil && 'abierto', compacto && 'contraido'].filter(Boolean).join(' ')
  return (
    <div className={compacto ? 'app menu-contraido' : 'app'}>
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      {visibleMovil && <div className="velo" aria-hidden onClick={() => cerrar()} />}
      <aside
        id="menu" ref={panel} className={clases} aria-label={movil ? etiqueta : undefined}
        {...(movil ? { role: 'dialog', 'aria-modal': visibleMovil || undefined, 'aria-hidden': !visibleMovil || undefined, inert: !visibleMovil || undefined } : {})}
      >
        <div className="marca">
          <Orbit size={28} aria-hidden /><span className="texto-menu">Portal360<small>{subtitulo}</small></span>
          {movil && <button ref={cerrarBoton} type="button" className="icono cerrar-menu" aria-label="Cerrar menú" onClick={() => cerrar()}><X size={20} aria-hidden /></button>}
        </div>
        <nav aria-label={etiqueta}>
          {grupos.map((g) => (
            <div key={g.titulo} className="grupo-menu" role="group" aria-label={g.titulo}>
              {grupos.length > 1 && <span className="titulo-grupo texto-menu" aria-hidden>{g.titulo}</span>}
              {g.enlaces.map((e) => {
                const activa = estaActiva(e, pathname)
                const Icono = e.icono
                return (
                  <Link key={e.ruta} to={e.ruta} className={activa ? 'active' : undefined} aria-current={activa ? 'page' : undefined}
                    title={compacto ? e.texto : undefined} onClick={() => { if (movil) cerrar(false) }}>
                    <Icono size={20} aria-hidden /><span className="texto-menu">{e.texto}</span>
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="pie-lateral">
          <div className="texto-menu"><Persona nombre={usuario.nombre} detalle={usuario.cargo} /></div>
          {pie}
          {!movil && (
            <button type="button" className="salir contraer" aria-controls="menu" aria-expanded={!contraido} onClick={alternarContraido}
              title={contraido ? 'Expandir menú' : undefined}>
              {contraido ? <ChevronsRight size={18} aria-hidden /> : <ChevronsLeft size={18} aria-hidden />}
              <span className={contraido ? 'solo-lector' : undefined}>{contraido ? 'Expandir menú' : 'Contraer menú'}</span>
            </button>
          )}
        </div>
      </aside>
      {/* Con el panel abierto en móvil, el resto de la página queda fuera del alcance del teclado y de los lectores. */}
      <div className="principal" inert={visibleMovil || undefined}>
        {movil && (
          <div className="barra-movil">
            <button ref={hamburguesa} type="button" className="icono" aria-label="Abrir menú" aria-controls="menu" aria-expanded={abierto} onClick={() => setAbierto(true)}>
              <Menu size={22} aria-hidden />
            </button>
            <strong>{titulo}</strong>
          </div>
        )}
        <BarraDemo />
        <main id="contenido" tabIndex={-1}><Suspense fallback={<Cargando />}><Outlet /></Suspense></main>
      </div>
    </div>
  )
}
