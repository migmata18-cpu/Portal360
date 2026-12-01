import { Award, CalendarDays, ClipboardCheck, FileCheck2, FileClock, Gauge, House, ShieldCheck, UsersRound } from 'lucide-react'
import { useUsuario } from '@/contexto/sesion'
import { esGestor, puedeSupervisar } from '@/dominio/permisos'
import { MenuLateral } from './MenuLateral'
import type { GrupoMenu } from './menu'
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

/** Mi Portal (trabajadores y supervisores): menú lateral claro. */
export function PortalPersonal() {
  const usuario = useUsuario()
  const titulo = useTitulo(TITULOS)
  const grupos: GrupoMenu[] = [
    {
      titulo: 'Mi espacio',
      enlaces: [
        { ruta: '/portal', texto: 'Inicio', icono: House },
        { ruta: '/portal/solicitudes', texto: 'Solicitudes', icono: CalendarDays, tambien: ['/portal/vacaciones', '/portal/permisos', '/portal/solicitudes/'] },
        { ruta: '/portal/documentos', texto: 'Documentos', icono: FileCheck2 },
        { ruta: '/portal/induccion', texto: 'Inducción', icono: ClipboardCheck },
        { ruta: '/portal/desempeno', texto: 'Desempeño', icono: Gauge, tambien: ['/portal/desempeno/', '/portal/objetivos'] },
        { ruta: '/portal/billetera', texto: 'Reconocimientos y bonos', icono: Award },
        { ruta: '/portal/historial', texto: 'Historial', icono: FileClock },
      ],
    },
    ...(puedeSupervisar(usuario) ? [{ titulo: 'Supervisión', enlaces: [{ ruta: '/equipo', texto: 'Mi equipo', icono: UsersRound, tambien: ['/equipo/'] }] }] : []),
    ...(esGestor(usuario) ? [{ titulo: 'Administración', enlaces: [{ ruta: '/rrhh', texto: 'Consola RR. HH.', icono: ShieldCheck }] }] : []),
  ]
  return <MenuLateral tema="claro" subtitulo="Mi Portal" etiqueta="Menú de Mi Portal" grupos={grupos} titulo={titulo} />
}
