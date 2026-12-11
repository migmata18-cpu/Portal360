import { FlaskConical, LogOut, ShieldCheck } from 'lucide-react'
import { useEffect } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { Cargando, Etiqueta, Vacio } from '@/componentes/Basicos'
import { useSesion } from '@/contexto/sesion'
import { INICIO, NOMBRE_ROL } from '@/dominio/permisos'
import type { Rol } from '@/tipos'

/** Banda superior: indica el modo (demostración o sesión real) y permite salir. */
export function BarraDemo() {
  const { usuario, salir, modo } = useSesion()
  const navegar = useNavigate()
  if (!usuario) return null
  if (modo === 'autenticado') {
    return (
      <div className="barra-demo barra-sesion">
        <span><ShieldCheck size={16} aria-hidden /><strong>Sesión segura.</strong> {usuario.correo}</span>
        <div className="sesion-demo">
          <Etiqueta valor={NOMBRE_ROL[usuario.rol]} />
          <button type="button" className="enlace-boton" onClick={() => { salir(); void navegar('/', { replace: true }) }}>
            <LogOut size={16} aria-hidden />Cerrar sesión
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="barra-demo">
      <span><FlaskConical size={16} aria-hidden /><strong>Modo de demostración.</strong> Datos ficticios, sin autenticación real.</span>
      <div className="sesion-demo">
        <Etiqueta valor={NOMBRE_ROL[usuario.rol]} />
        <button type="button" className="enlace-boton" onClick={() => { salir(); void navegar('/', { replace: true }) }}>
          <LogOut size={16} aria-hidden />Cambiar de cuenta
        </button>
      </div>
    </div>
  )
}

function Denegado({ a }: { a: string }) {
  const { avisar } = useSesion()
  useEffect(() => { avisar('No tienes acceso a esa sección.') }, [avisar])
  return <Navigate to={a} replace />
}

/** Deja pasar solo a los roles indicados; al resto lo lleva a su propio portal. */
export function Proteger({ roles }: { roles: Rol[] }) {
  const { usuario, cargando, salidaVoluntaria } = useSesion()
  const { pathname } = useLocation()
  if (cargando) return <Cargando />
  // Sin sesión: al iniciar sesión vuelve aquí, si su rol lo permite (destinoSeguro lo verifica).
  if (!usuario) {
    // Tras un cierre de sesión voluntario, la siguiente persona empieza en el inicio (sin «volver» a la página anterior).
    const volver = !salidaVoluntaria && pathname !== '/'
    return <Navigate to={volver ? `/?volver=${encodeURIComponent(pathname)}` : '/'} replace />
  }
  if (!usuario.activo) {
    return <div className="tarjeta centrado espacio"><Vacio titulo="Cuenta inactiva" texto="Comunícate con Recursos Humanos." /></div>
  }
  if (!roles.includes(usuario.rol)) return <Denegado a={INICIO[usuario.rol]} />
  return <Outlet />
}

export function NoEncontrada({ volver }: { volver: string }) {
  return (
    <div className="tarjeta centrado">
      <Vacio titulo="Página no encontrada" texto="La dirección no existe en Portal360." />
      <Link className="boton" to={volver}>Volver al inicio</Link>
    </div>
  )
}
