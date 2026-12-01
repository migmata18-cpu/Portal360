import { CircleCheck } from 'lucide-react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { Cargando } from '@/componentes/Basicos'
import { ProveedorSesion } from '@/contexto/ProveedorSesion'
import { useSesion } from '@/contexto/sesion'
import { INICIO } from '@/dominio/permisos'
import { Acceso } from '@/modulos/acceso/Acceso'
import { CalendarioEquipo, CalendarioRRHH } from '@/modulos/calendario/Calendarios'
import { Configuracion } from '@/modulos/configuracion/Configuracion'
import { Documentos } from '@/modulos/documentos/Documentos'
import { Empleados } from '@/modulos/empleados/Empleados'
import { MiEquipo } from '@/modulos/equipo/MiEquipo'
import { Incidencias } from '@/modulos/incidencias/Incidencias'
import { InduccionEquipo } from '@/modulos/induccion/InduccionEquipo'
import { InduccionRRHH, ReconocimientosRRHH, ValidacionInduccion } from '@/modulos/induccion/InduccionRRHH'
import { PlantillasInduccion } from '@/modulos/induccion/Plantillas'
import { DetalleRuta, MiInduccion } from '@/modulos/induccion/Ruta'
import { DashboardRRHH, InicioPersonal } from '@/modulos/inicio/Inicio'
import { FichaSolicitud } from '@/modulos/solicitudes/Ficha'
import { Solicitudes } from '@/modulos/solicitudes/Solicitudes'
import { NoEncontrada, Proteger } from '@/portales/comunes'
import { ConsolaRRHH } from '@/portales/ConsolaRRHH'
import { PortalPersonal } from '@/portales/PortalPersonal'

function Entrada() {
  const { usuario, cargando } = useSesion()
  if (cargando) return <Cargando />
  return usuario ? <Navigate to={INICIO[usuario.rol]} replace /> : <Acceso />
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
        <Routes>
          <Route path="/" element={<Entrada />} />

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
              <Route element={<Proteger roles={['supervisor', 'admin']} />}>
                <Route path="/equipo" element={<MiEquipo />} />
                <Route path="/equipo/calendario" element={<CalendarioEquipo />} />
                <Route path="/equipo/induccion" element={<InduccionEquipo />} />
                <Route path="/equipo/induccion/:id" element={<DetalleRuta vista="supervisor" />} />
              </Route>
              <Route path="/portal/*" element={<NoEncontrada volver="/portal" />} />
            </Route>
          </Route>

          <Route element={<Proteger roles={['admin']} />}>
            <Route element={<ConsolaRRHH />}>
              <Route path="/rrhh" element={<DashboardRRHH />} />
              <Route path="/rrhh/empleados" element={<Empleados />} />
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
              <Route path="/rrhh/*" element={<NoEncontrada volver="/rrhh" />} />
            </Route>
          </Route>

          {/* Direcciones antiguas y desconocidas: cada quien vuelve a su portal. */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <Aviso />
    </ProveedorSesion>
  )
}
