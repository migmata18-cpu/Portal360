import { ArrowLeft, Info, MailCheck } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ErrorAutenticacion, solicitarRecuperacion } from '@/autenticacion/servicio'
import { Campo, ErrorFormulario } from '@/componentes/Basicos'
import { useSesion } from '@/contexto/sesion'
import { esCorreo } from '@/utilidades/texto'
import { MarcoAcceso } from './Acceso'

/** Solicitud de recuperación de contraseña. La respuesta es la misma exista o no la cuenta. */
export function Recuperar() {
  const { modo } = useSesion()
  const [correo, setCorreo] = useState('')
  const [errorCampo, setErrorCampo] = useState<string>()
  const [error, setError] = useState('')
  const [enviado, setEnviado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { document.title = 'Recuperar contraseña | Portal360' }, [])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!esCorreo(correo)) { setErrorCampo('Escribe un correo válido.'); return }
    setErrorCampo(undefined)
    if (modo !== 'autenticado') { setEnviado(true); return } // la demostración nunca envía correos
    setEnviando(true)
    try {
      await solicitarRecuperacion(correo)
      setEnviado(true)
    } catch (x) {
      setError(x instanceof ErrorAutenticacion ? x.message : 'No se pudo enviar la solicitud. Inténtalo de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <MarcoAcceso>
      <h1>Recuperar contraseña</h1>
      {enviado ? (
        <div className="nota" role="status"><MailCheck size={18} aria-hidden />
          <span>{modo === 'autenticado'
            ? 'Si el correo corresponde a una cuenta de Portal360, recibirás un enlace para crear una nueva contraseña. Revisa también la carpeta de correo no deseado.'
            : 'Demostración: no se envió ningún correo. En el modo autenticado llegaría un enlace para crear una nueva contraseña.'}</span>
        </div>
      ) : (
        <form noValidate onSubmit={enviar}>
          <p className="suave">Escribe el correo de tu cuenta y te enviaremos un enlace de un solo uso.</p>
          <Campo etiqueta="Correo electrónico" error={errorCampo}>
            <input type="email" autoComplete="username" inputMode="email" autoCapitalize="none" value={correo} onChange={(e) => setCorreo(e.target.value)} />
          </Campo>
          <ErrorFormulario mensaje={error} />
          <button className="boton" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar enlace'}</button>
          {modo !== 'autenticado' && <p className="nota secundaria"><Info size={18} aria-hidden />Modo de demostración: no se envían correos.</p>}
        </form>
      )}
      <p className="enlaces-acceso"><Link to="/"><ArrowLeft size={16} aria-hidden />Volver a iniciar sesión</Link></p>
    </MarcoAcceso>
  )
}
