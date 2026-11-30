import { FlaskConical, LogOut } from 'lucide-react'
import { useEffect } from 'react'
import { Link, Navigate, Outlet, useNavigate } from 'react-router'
import { Cargando, Etiqueta, Vacio } from '@/componentes/Basicos'
import { useSesion } from '@/contexto/sesion'
import { INICIO, NOMBRE_ROL } from '@/dominio/permisos'
import type { Rol } from '@/tipos'

/** Banda visible en todos los portales mientras no exista autenticación real. */
export function BarraDemo() {
  const { usuario, salir } = useSesion()
  const navegar = useNavigate()
  if (!usuario) return null
  return (
    <div className="barra-demo">
      <span><FlaskConical size={16} aria-hidden /><strong>Modo de demostración.</strong> Datos ficticios, sin autenticación real.</span>
      <div className="sesion-demo">
        <Etiqueta valor={NOMBRE_ROL[usuario.rol]} />
        <button type="button" className="enlace-boton" onClick={() => { salir(); void navegar('/') }}>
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
  const { usuario, cargando } = useSesion()
  if (cargando) return <Cargando />
  if (!usuario) return <Navigate to="/" replace />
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
