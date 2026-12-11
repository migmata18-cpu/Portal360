import { ArrowLeft, CircleAlert, Info, KeyRound } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { errorDeEnlace } from '@/autenticacion/mensajes'
import { ErrorAutenticacion, establecerClave } from '@/autenticacion/servicio'
import { Cargando, ErrorFormulario } from '@/componentes/Basicos'
import { useSesion } from '@/contexto/sesion'
import { INICIO } from '@/dominio/permisos'
import { MarcoAcceso } from './Acceso'
import { CampoClave } from './CampoClave'

const REQUISITOS = 'Entre 10 y 72 caracteres, con letras y números.'

/**
 * /activar: destino de los enlaces de invitación y de recuperación de contraseña.
 * Supabase Auth abre aquí una sesión temporal con el enlace; la persona define su contraseña.
 */
export function Activar() {
  const { modo, usuario, cargando, mensajeAcceso, avisar } = useSesion()
  const navegar = useNavigate()
  // El error del enlace llega en el fragmento de la URL (#error_code=otp_expired…): se lee antes de que se limpie.
  const [errorEnlace] = useState(() => errorDeEnlace(window.location.hash))
  const [clave, setClave] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { document.title = 'Definir contraseña | Portal360' }, [])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (enviando || !usuario) return
    setError('')
    setEnviando(true)
    try {
      await establecerClave(clave, confirmacion)
      avisar('Contraseña guardada. Ya puedes usar Portal360.')
      void navegar(INICIO[usuario.rol], { replace: true })
    } catch (x) {
      setError(x instanceof ErrorAutenticacion ? x.message : 'No se pudo guardar la contraseña. Inténtalo de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  if (modo !== 'autenticado') {
    return (
      <MarcoAcceso>
        <h1>Activar cuenta</h1>
        <p className="nota"><Info size={18} aria-hidden />La demostración pública no tiene cuentas reales. En el modo autenticado, aquí se define la contraseña desde la invitación o la recuperación.</p>
        <p className="enlaces-acceso"><Link to="/"><ArrowLeft size={16} aria-hidden />Volver a iniciar sesión</Link></p>
      </MarcoAcceso>
    )
  }
  if (cargando && !errorEnlace) return <Cargando />

  return (
    <MarcoAcceso>
      <h1>Define tu contraseña</h1>
      {!usuario ? (
        <>
          <p className="alerta" role="alert"><CircleAlert size={18} aria-hidden />
            {errorEnlace ?? mensajeAcceso ?? 'El enlace venció, ya se usó o no es válido. Pide a Recursos Humanos una nueva invitación o solicita otra recuperación de contraseña.'}
          </p>
          <p className="enlaces-acceso"><Link to="/recuperar">Solicitar un enlace nuevo</Link><Link to="/"><ArrowLeft size={16} aria-hidden />Volver a iniciar sesión</Link></p>
        </>
      ) : (
        <form noValidate onSubmit={enviar}>
          <p className="suave">Hola, {usuario.nombre}. Crea la contraseña con la que entrarás a Portal360 ({usuario.correo}).</p>
          <CampoClave etiqueta="Nueva contraseña" valor={clave} cambiar={setClave} autocompletar="new-password" ayuda={REQUISITOS} />
          <CampoClave etiqueta="Repite la contraseña" valor={confirmacion} cambiar={setConfirmacion} autocompletar="new-password" />
          <ErrorFormulario mensaje={error} />
          <button className="boton" type="submit" disabled={enviando}><KeyRound size={18} aria-hidden />{enviando ? 'Guardando…' : 'Guardar contraseña'}</button>
        </form>
      )}
    </MarcoAcceso>
  )
}
