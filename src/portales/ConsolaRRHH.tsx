import { Award, CalendarDays, CalendarRange, ClipboardCheck, FileCheck2, FileClock, Gauge, KeyRound, LayoutDashboard, Palmtree, Settings, UserRound, Users } from 'lucide-react'
import { Link } from 'react-router'
import { MenuLateral } from './MenuLateral'
import type { EnlaceMenu } from './menu'
import { useTitulo } from './useTitulo'

// Las subsecciones (/rrhh/solicitudes/:id, /rrhh/bonos/planes…) mantienen activa su sección.
const sub = (ruta: string): EnlaceMenu['tambien'] => [`${ruta}/`]
const ENLACES: EnlaceMenu[] = [
  { ruta: '/rrhh', texto: 'Dashboard', icono: LayoutDashboard },
  { ruta: '/rrhh/empleados', texto: 'Empleados', icono: Users, tambien: sub('/rrhh/empleados') },
  { ruta: '/rrhh/accesos', texto: 'Cuentas y accesos', icono: KeyRound },
  { ruta: '/rrhh/solicitudes', texto: 'Permisos y vacaciones', icono: CalendarDays, tambien: sub('/rrhh/solicitudes') },
  { ruta: '/rrhh/vacaciones', texto: 'Vacaciones (LOTTT)', icono: Palmtree, tambien: sub('/rrhh/vacaciones') },
  { ruta: '/rrhh/calendario', texto: 'Calendario', icono: CalendarRange },
  { ruta: '/rrhh/documentos', texto: 'Documentos', icono: FileCheck2 },
  { ruta: '/rrhh/induccion', texto: 'Inducción', icono: ClipboardCheck, tambien: sub('/rrhh/induccion') },
  { ruta: '/rrhh/desempeno', texto: 'Desempeño', icono: Gauge, tambien: sub('/rrhh/desempeno') },
  { ruta: '/rrhh/bonos', texto: 'Bonos y reconocimientos', icono: Award, tambien: sub('/rrhh/bonos') },
  { ruta: '/rrhh/incidencias', texto: 'Incidencias', icono: FileClock },
  { ruta: '/rrhh/configuracion', texto: 'Configuración', icono: Settings },
]
const TITULOS = Object.fromEntries(ENLACES.map((e) => [e.ruta, e.texto]))

/** Consola de Recursos Humanos: menú lateral azul oscuro. */
export function ConsolaRRHH() {
  const titulo = useTitulo(TITULOS)
  return (
    <MenuLateral tema="oscuro" subtitulo="Consola de RR. HH." etiqueta="Menú de Recursos Humanos" grupos={[{ titulo: 'Recursos Humanos', enlaces: ENLACES }]} titulo={titulo}
      pie={<Link className="salir" to="/portal" title="Ir a Mi Portal"><UserRound size={18} aria-hidden /><span className="texto-menu">Ir a Mi Portal</span></Link>} />
  )
}
