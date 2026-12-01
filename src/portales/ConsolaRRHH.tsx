import { Award, Palmtree, CalendarDays, CalendarRange, ClipboardCheck, FileCheck2, FileClock, Gauge, LayoutDashboard, Menu, Orbit, Settings, UserRound, Users, X } from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { Cargando, Persona } from '@/componentes/Basicos'
import { useUsuario } from '@/contexto/sesion'
import { BarraDemo } from './comunes'
import { useTitulo } from './useTitulo'

const ENLACES = [
  { ruta: '/rrhh', texto: 'Dashboard', icono: LayoutDashboard },
  { ruta: '/rrhh/empleados', texto: 'Empleados', icono: Users },
  { ruta: '/rrhh/solicitudes', texto: 'Permisos y vacaciones', icono: CalendarDays },
  { ruta: '/rrhh/vacaciones', texto: 'Vacaciones (LOTTT)', icono: Palmtree },
  { ruta: '/rrhh/calendario', texto: 'Calendario', icono: CalendarRange },
  { ruta: '/rrhh/documentos', texto: 'Documentos', icono: FileCheck2 },
  { ruta: '/rrhh/induccion', texto: 'Inducción', icono: ClipboardCheck },
  { ruta: '/rrhh/desempeno', texto: 'Desempeño', icono: Gauge },
  { ruta: '/rrhh/bonos', texto: 'Bonos y reconocimientos', icono: Award },
  { ruta: '/rrhh/incidencias', texto: 'Incidencias', icono: FileClock },
  { ruta: '/rrhh/configuracion', texto: 'Configuración', icono: Settings },
]
const TITULOS = Object.fromEntries(ENLACES.map((e) => [e.ruta, e.texto]))
// Las fichas (/rrhh/solicitudes/:id) mantienen activa la sección de solicitudes.
const activa = (ruta: string, actual: string) => ruta === '/rrhh' ? actual === '/rrhh' : actual === ruta || actual.startsWith(`${ruta}/`)

/** Consola de Recursos Humanos: menú lateral azul oscuro. */
export function ConsolaRRHH() {
  const usuario = useUsuario()
  const [abierto, setAbierto] = useState(false)
  const actual = useTitulo(TITULOS)
  const { pathname } = useLocation()

  useEffect(() => {
    if (!abierto) return
    const alPulsar = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [abierto])

  return (
    <div className="app">
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      {abierto && <button type="button" className="velo" aria-label="Cerrar menú" onClick={() => setAbierto(false)} />}
      <aside id="menu" className={abierto ? 'lateral abierto' : 'lateral'}>
        <div className="marca">
          <Orbit size={28} aria-hidden /><span>Portal360<small>Consola de RR. HH.</small></span>
          <button type="button" className="icono solo-movil" aria-label="Cerrar menú" onClick={() => setAbierto(false)}><X size={20} /></button>
        </div>
        <nav aria-label="Menú de Recursos Humanos">
          {ENLACES.map(({ ruta, texto, icono: Icono }) => (
            <NavLink key={ruta} to={ruta} end className={activa(ruta, pathname) ? 'active' : ''} aria-current={activa(ruta, pathname) ? 'page' : undefined} onClick={() => setAbierto(false)}><Icono size={20} aria-hidden />{texto}</NavLink>
          ))}
        </nav>
        <div className="pie-lateral">
          <Persona nombre={usuario.nombre} detalle={usuario.cargo} />
          <Link className="salir" to="/portal"><UserRound size={18} aria-hidden />Ir a Mi Portal</Link>
        </div>
      </aside>
      <div className="principal">
        <BarraDemo />
        <div className="barra-movil">
          <button type="button" className="icono" aria-label="Abrir menú" aria-controls="menu" aria-expanded={abierto} onClick={() => setAbierto(true)}><Menu size={22} /></button>
          <strong>{actual}</strong>
        </div>
        <main id="contenido" tabIndex={-1}><Suspense fallback={<Cargando />}><Outlet /></Suspense></main>
      </div>
    </div>
  )
}
