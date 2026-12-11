import { CircleCheck } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router'
import { destinoSeguro } from '@/autenticacion/destino'
import { Cargando } from '@/componentes/Basicos'
import { ProveedorSesion } from '@/contexto/ProveedorSesion'
import { useSesion } from '@/contexto/sesion'
import { Acceso } from '@/modulos/acceso/Acceso'
import { Activar } from '@/modulos/acceso/Activar'
import { Recuperar } from '@/modulos/acceso/Recuperar'
import { CalendarioEquipo, CalendarioRRHH } from '@/modulos/calendario/Calendarios'
import { Configuracion } from '@/modulos/configuracion/Configuracion'
import { Documentos } from '@/modulos/documentos/Documentos'
import { Empleados } from '@/modulos/empleados/Empleados'
import { MiEquipo } from '@/modulos/equipo/MiEquipo'
import { Incidencias } from '@/modulos/incidencias/Incidencias'
import { DashboardRRHH, InicioPersonal } from '@/modulos/inicio/Inicio'
import { FichaSolicitud } from '@/modulos/solicitudes/Ficha'
import { Solicitudes } from '@/modulos/solicitudes/Solicitudes'
import { NoEncontrada, Proteger } from '@/portales/comunes'
import { ConsolaRRHH } from '@/portales/ConsolaRRHH'
import { PortalPersonal } from '@/portales/PortalPersonal'

// Desempeño e inducción se descargan solo cuando alguien abre esas secciones.
const desempenoRRHH = () => import('@/modulos/desempeno/DesempenoRRHH')
const desempenoEquipo = () => import('@/modulos/desempeno/Equipo')
const miDesempeno = () => import('@/modulos/desempeno/MiDesempeno')
const induccionRRHH = () => import('@/modulos/induccion/InduccionRRHH')
const ruta = () => import('@/modulos/induccion/Ruta')
const ResultadosRRHH = lazy(() => desempenoRRHH().then((m) => ({ default: m.ResultadosRRHH })))
const ValidacionDesempeno = lazy(() => desempenoRRHH().then((m) => ({ default: m.ValidacionDesempeno })))
const CiclosRRHH = lazy(() => desempenoRRHH().then((m) => ({ default: m.CiclosRRHH })))
const ObjetivosRRHH = lazy(() => desempenoRRHH().then((m) => ({ default: m.ObjetivosRRHH })))
const EvaluacionRRHH = lazy(() => desempenoRRHH().then((m) => ({ default: m.EvaluacionRRHH })))
const MatricesRRHH = lazy(() => import('@/modulos/desempeno/Matrices').then((m) => ({ default: m.MatricesRRHH })))
const EvaluacionesEquipo = lazy(() => desempenoEquipo().then((m) => ({ default: m.EvaluacionesEquipo })))
const EvaluacionEquipo = lazy(() => desempenoEquipo().then((m) => ({ default: m.EvaluacionEquipo })))
const ObjetivosEquipo = lazy(() => desempenoEquipo().then((m) => ({ default: m.ObjetivosEquipo })))
const MiDesempeno = lazy(() => miDesempeno().then((m) => ({ default: m.MiDesempeno })))
const MiEvaluacion = lazy(() => miDesempeno().then((m) => ({ default: m.MiEvaluacion })))
const MisObjetivos = lazy(() => miDesempeno().then((m) => ({ default: m.MisObjetivos })))
const InduccionRRHH = lazy(() => induccionRRHH().then((m) => ({ default: m.InduccionRRHH })))
const ValidacionInduccion = lazy(() => induccionRRHH().then((m) => ({ default: m.ValidacionInduccion })))
const ReconocimientosRRHH = lazy(() => induccionRRHH().then((m) => ({ default: m.ReconocimientosRRHH })))
const PlantillasInduccion = lazy(() => import('@/modulos/induccion/Plantillas').then((m) => ({ default: m.PlantillasInduccion })))
const InduccionEquipo = lazy(() => import('@/modulos/induccion/InduccionEquipo').then((m) => ({ default: m.InduccionEquipo })))
const MiInduccion = lazy(() => ruta().then((m) => ({ default: m.MiInduccion })))
const DetalleRuta = lazy(() => ruta().then((m) => ({ default: m.DetalleRuta })))
// Bonos y reconocimientos
const bonosRRHH = () => import('@/modulos/bonos/BonosRRHH')
const DashboardBonos = lazy(() => bonosRRHH().then((m) => ({ default: m.DashboardBonos })))
const ResultadosBonos = lazy(() => bonosRRHH().then((m) => ({ default: m.ResultadosBonos })))
const Simulador = lazy(() => bonosRRHH().then((m) => ({ default: m.Simulador })))
const HistorialBonos = lazy(() => bonosRRHH().then((m) => ({ default: m.HistorialBonos })))
const DetalleBono = lazy(() => bonosRRHH().then((m) => ({ default: m.DetalleBono })))
const PlanesBono = lazy(() => import('@/modulos/bonos/Planes').then((m) => ({ default: m.PlanesBono })))
const ReconocimientosGestion = lazy(() => import('@/modulos/bonos/Reconocimientos').then((m) => ({ default: m.ReconocimientosGestion })))
const ReconocimientosEquipo = lazy(() => import('@/modulos/bonos/Equipo').then((m) => ({ default: m.ReconocimientosEquipo })))
// Vacaciones según la LOTTT
const vacRRHH = () => import('@/modulos/vacaciones/RRHH')
const FichasVacacionales = lazy(() => vacRRHH().then((m) => ({ default: m.FichasVacacionales })))
const FichaVacacional = lazy(() => vacRRHH().then((m) => ({ default: m.FichaVacacional })))
const SimuladorVacaciones = lazy(() => vacRRHH().then((m) => ({ default: m.SimuladorVacaciones })))
const PresupuestoVacaciones = lazy(() => vacRRHH().then((m) => ({ default: m.PresupuestoVacaciones })))
const PlanificacionVacaciones = lazy(() => vacRRHH().then((m) => ({ default: m.PlanificacionVacaciones })))
const AlertasVacaciones = lazy(() => vacRRHH().then((m) => ({ default: m.AlertasVacaciones })))
const HistorialVacaciones = lazy(() => vacRRHH().then((m) => ({ default: m.HistorialVacaciones })))
const ParametrosVacaciones = lazy(() => vacRRHH().then((m) => ({ default: m.ParametrosVacaciones })))
const Accesos = lazy(() => import('@/modulos/accesos/Accesos').then((m) => ({ default: m.Accesos })))
const Billetera = lazy(() => import('@/modulos/bonos/Billetera').then((m) => ({ default: m.Billetera })))

/** Inicio de sesión. Con sesión, lleva al portal del rol (o a la ruta interna pedida, si el rol la permite). */
function Entrada() {
  const { usuario, cargando } = useSesion()
  const [parametros] = useSearchParams()
  if (cargando) return <Cargando />
  return usuario ? <Navigate to={destinoSeguro(parametros.get('volver'), usuario.rol)} replace /> : <Acceso />
}

function Aviso() {
  const { aviso } = useSesion()
  return (
    <div className="zona-aviso" role="status">
      {aviso && <div className="aviso" key={aviso.id}><CircleCheck size={20} aria-hidden />{aviso.texto}</div>}
    </div>
  )
}

export function App() {
  return (
    <ProveedorSesion>
      <BrowserRouter>
        <Suspense fallback={<Cargando />}>
        <Routes>
          <Route path="/" element={<Entrada />} />
          <Route path="/recuperar" element={<Recuperar />} />
          <Route path="/activar" element={<Activar />} />

          <Route element={<Proteger roles={['trabajador', 'supervisor', 'admin']} />}>
            <Route element={<PortalPersonal />}>
              <Route path="/portal" element={<InicioPersonal />} />
              <Route path="/portal/solicitudes" element={<Solicitudes modo="personal" />} />
              <Route path="/portal/vacaciones" element={<Solicitudes modo="personal" vista="Vacaciones" />} />
              <Route path="/portal/permisos" element={<Solicitudes modo="personal" vista="Permiso" />} />
              <Route path="/portal/solicitudes/:id" element={<FichaSolicitud modo="personal" />} />
              <Route path="/portal/documentos" element={<Documentos modo="personal" />} />
              <Route path="/portal/induccion" element={<MiInduccion />} />
              <Route path="/portal/historial" element={<Incidencias modo="personal" />} />
              <Route path="/portal/desempeno" element={<MiDesempeno />} />
              <Route path="/portal/desempeno/:id" element={<MiEvaluacion />} />
              <Route path="/portal/objetivos" element={<MisObjetivos />} />
              <Route path="/portal/billetera" element={<Billetera />} />
              <Route element={<Proteger roles={['supervisor', 'admin']} />}>
                <Route path="/equipo" element={<MiEquipo />} />
                <Route path="/equipo/calendario" element={<CalendarioEquipo />} />
                <Route path="/equipo/induccion" element={<InduccionEquipo />} />
                <Route path="/equipo/induccion/:id" element={<DetalleRuta vista="supervisor" />} />
                <Route path="/equipo/evaluaciones" element={<EvaluacionesEquipo />} />
                <Route path="/equipo/evaluaciones/:id" element={<EvaluacionEquipo />} />
                <Route path="/equipo/objetivos" element={<ObjetivosEquipo />} />
                <Route path="/equipo/reconocimientos" element={<ReconocimientosEquipo />} />
              </Route>
              <Route path="/portal/*" element={<NoEncontrada volver="/portal" />} />
            </Route>
          </Route>

          <Route element={<Proteger roles={['admin']} />}>
            <Route element={<ConsolaRRHH />}>
              <Route path="/rrhh" element={<DashboardRRHH />} />
              <Route path="/rrhh/empleados" element={<Empleados />} />
              <Route path="/rrhh/accesos" element={<Accesos />} />
              <Route path="/rrhh/solicitudes" element={<Solicitudes modo="gestion" />} />
              <Route path="/rrhh/solicitudes/:id" element={<FichaSolicitud modo="gestion" />} />
              <Route path="/rrhh/calendario" element={<CalendarioRRHH />} />
              <Route path="/rrhh/documentos" element={<Documentos modo="gestion" />} />
              <Route path="/rrhh/configuracion" element={<Configuracion />} />
              <Route path="/rrhh/induccion" element={<InduccionRRHH />} />
              <Route path="/rrhh/induccion/validacion" element={<ValidacionInduccion />} />
              <Route path="/rrhh/induccion/plantillas" element={<PlantillasInduccion />} />
              <Route path="/rrhh/induccion/reconocimientos" element={<ReconocimientosRRHH />} />
              <Route path="/rrhh/induccion/:id" element={<DetalleRuta vista="gestion" />} />
              <Route path="/rrhh/incidencias" element={<Incidencias modo="gestion" />} />
              <Route path="/rrhh/desempeno" element={<ResultadosRRHH />} />
              <Route path="/rrhh/desempeno/validacion" element={<ValidacionDesempeno />} />
              <Route path="/rrhh/desempeno/ciclos" element={<CiclosRRHH />} />
              <Route path="/rrhh/desempeno/matrices" element={<MatricesRRHH />} />
              <Route path="/rrhh/desempeno/objetivos" element={<ObjetivosRRHH />} />
              <Route path="/rrhh/desempeno/evaluaciones/:id" element={<EvaluacionRRHH />} />
              <Route path="/rrhh/vacaciones" element={<FichasVacacionales />} />
              <Route path="/rrhh/vacaciones/ficha/:id" element={<FichaVacacional />} />
              <Route path="/rrhh/vacaciones/simulador" element={<SimuladorVacaciones />} />
              <Route path="/rrhh/vacaciones/presupuesto" element={<PresupuestoVacaciones />} />
              <Route path="/rrhh/vacaciones/planificacion" element={<PlanificacionVacaciones />} />
              <Route path="/rrhh/vacaciones/alertas" element={<AlertasVacaciones />} />
              <Route path="/rrhh/vacaciones/historial" element={<HistorialVacaciones />} />
              <Route path="/rrhh/vacaciones/parametros" element={<ParametrosVacaciones />} />
              <Route path="/rrhh/bonos" element={<DashboardBonos />} />
              <Route path="/rrhh/bonos/resultados" element={<ResultadosBonos />} />
              <Route path="/rrhh/bonos/simulador" element={<Simulador />} />
              <Route path="/rrhh/bonos/planes" element={<PlanesBono />} />
              <Route path="/rrhh/bonos/reconocimientos" element={<ReconocimientosGestion />} />
              <Route path="/rrhh/bonos/historial" element={<HistorialBonos />} />
              <Route path="/rrhh/bonos/detalle/:id" element={<DetalleBono />} />
              <Route path="/rrhh/*" element={<NoEncontrada volver="/rrhh" />} />
            </Route>
          </Route>

          {/* Direcciones antiguas y desconocidas: cada quien vuelve a su portal. */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
      <Aviso />
    </ProveedorSesion>
  )
}
