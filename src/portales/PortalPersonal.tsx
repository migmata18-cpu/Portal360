import { CalendarDays, ClipboardCheck, FileClock, House, Orbit, ShieldCheck, UsersRound } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { Persona } from '@/componentes/Basicos'
import { useUsuario } from '@/contexto/sesion'
import { esGestor, puedeSupervisar } from '@/dominio/permisos'
import { BarraDemo } from './comunes'
import { useTitulo } from './useTitulo'

const TITULOS = {
  '/portal': 'Inicio',
  '/portal/solicitudes': 'Mis permisos y vacaciones',
  '/portal/induccion': 'Mi inducción',
  '/portal/historial': 'Mi historial',
  '/equipo': 'Mi equipo',
}

/** Mi Portal: navegación superior clara, para trabajadores y supervisores. */
export function PortalPersonal() {
  const usuario = useUsuario()
  useTitulo(TITULOS)
  const enlaces = [
    { ruta: '/portal', texto: 'Inicio', icono: House },
    { ruta: '/portal/solicitudes', texto: 'Permisos', icono: CalendarDays },
    { ruta: '/portal/induccion', texto: 'Inducción', icono: ClipboardCheck },
    { ruta: '/portal/historial', texto: 'Historial', icono: FileClock },
    ...(puedeSupervisar(usuario) ? [{ ruta: '/equipo', texto: 'Mi equipo', icono: UsersRound }] : []),
    ...(esGestor(usuario) ? [{ ruta: '/rrhh', texto: 'Consola RR. HH.', icono: ShieldCheck }] : []),
  ]

  return (
    <div className="portal">
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      <BarraDemo />
      <header className="portal-cabecera">
        <div className="portal-fila">
          <div className="marca"><Orbit size={26} aria-hidden /><span>Portal360<small>Mi Portal</small></span></div>
          <Persona nombre={usuario.nombre} detalle={usuario.cargo} />
        </div>
        <nav className="pestanas" aria-label="Menú de Mi Portal">
          {enlaces.map(({ ruta, texto, icono: Icono }) => (
            <NavLink key={ruta} to={ruta} end><Icono size={18} aria-hidden />{texto}</NavLink>
          ))}
        </nav>
      </header>
      <main id="contenido" tabIndex={-1} className="portal-contenido"><Outlet /></main>
    </div>
  )
}
