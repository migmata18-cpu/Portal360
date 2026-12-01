import { Award, CalendarDays, ClipboardCheck, FileCheck2, FileClock, Gauge, House, Orbit, ShieldCheck, UsersRound } from 'lucide-react'
import { Suspense } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Cargando, Persona } from '@/componentes/Basicos'
import { useUsuario } from '@/contexto/sesion'
import { esGestor, puedeSupervisar } from '@/dominio/permisos'
import { BarraDemo } from './comunes'
import { useTitulo } from './useTitulo'

const TITULOS = {
  '/portal': 'Inicio',
  '/portal/solicitudes': 'Mis solicitudes',
  '/portal/vacaciones': 'Mis vacaciones',
  '/portal/permisos': 'Mis permisos',
  '/portal/documentos': 'Mis documentos',
  '/equipo/calendario': 'Calendario del equipo',
  '/portal/induccion': 'Mi ruta de inducción',
  '/equipo/induccion': 'Inducción del equipo',
  '/portal/desempeno': 'Mi desempeño',
  '/portal/objetivos': 'Mis objetivos',
  '/portal/billetera': 'Mis reconocimientos y bonos',
  '/equipo/reconocimientos': 'Reconocimientos del equipo',
  '/equipo/evaluaciones': 'Evaluaciones del equipo',
  '/equipo/objetivos': 'Objetivos del equipo',
  '/portal/historial': 'Mi historial',
  '/equipo': 'Mi equipo',
}

/** Mi Portal: navegación superior clara, para trabajadores y supervisores. */
export function PortalPersonal() {
  const usuario = useUsuario()
  useTitulo(TITULOS)
  const { pathname } = useLocation()
  const enlaces = [
    { ruta: '/portal', texto: 'Inicio', icono: House },
    { ruta: '/portal/solicitudes', texto: 'Solicitudes', icono: CalendarDays, tambien: ['/portal/vacaciones', '/portal/permisos', '/portal/solicitudes/'] },
    { ruta: '/portal/documentos', texto: 'Documentos', icono: FileCheck2 },
    { ruta: '/portal/induccion', texto: 'Inducción', icono: ClipboardCheck },
    { ruta: '/portal/desempeno', texto: 'Desempeño', icono: Gauge, tambien: ['/portal/desempeno/', '/portal/objetivos'] },
    { ruta: '/portal/billetera', texto: 'Reconocimientos y bonos', icono: Award },
    { ruta: '/portal/historial', texto: 'Historial', icono: FileClock },
    ...(puedeSupervisar(usuario) ? [{ ruta: '/equipo', texto: 'Mi equipo', icono: UsersRound, tambien: ['/equipo/'] }] : []),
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
          {enlaces.map(({ ruta, texto, icono: Icono, ...resto }) => {
            const activa = pathname === ruta || ('tambien' in resto && resto.tambien!.some((t) => pathname === t || (t.endsWith('/') && pathname.startsWith(t))))
            return <NavLink key={ruta} to={ruta} end className={activa ? 'active' : ''} aria-current={activa ? 'page' : undefined}><Icono size={18} aria-hidden />{texto}</NavLink>
          })}
        </nav>
      </header>
      <main id="contenido" tabIndex={-1} className="portal-contenido"><Suspense fallback={<Cargando />}><Outlet /></Suspense></main>
    </div>
  )
}
