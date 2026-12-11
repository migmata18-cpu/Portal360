import { ChevronRight, CircleAlert, FlaskConical, Info, Orbit, ShieldCheck, UserRound, UsersRound } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Campo, ErrorFormulario } from '@/componentes/Basicos'
import { ErrorAutenticacion, iniciarSesion } from '@/autenticacion/servicio'
import { useSesion } from '@/contexto/sesion'
import { CUENTAS_DEMO } from '@/datos/demo'
import { esCorreo } from '@/utilidades/texto'
import { CampoClave } from './CampoClave'

const ICONOS = { Trabajador: UserRound, Supervisor: UsersRound, 'Recursos Humanos': ShieldCheck, 'Segunda cuenta de RR. HH.': ShieldCheck }

/** Estructura común de las pantallas de acceso: marca a la izquierda y panel a la derecha. */
export function MarcoAcceso({ children }: { children: ReactNode }) {
  return (
    <div className="acceso">
      <section className="acceso-marca">
        <div className="marca"><Orbit size={32} aria-hidden /><span>Portal360</span></div>
        <div>
          <h2>La gestión de tu equipo, en un solo lugar.</h2>
          <p>Permisos, vacaciones, inducción e incidencias con información clara para cada persona.</p>
        </div>
        <small>Proyecto universitario, UCAB</small>
      </section>
      <main className="acceso-panel"><div className="acceso-caja">{children}</div></main>
    </div>
  )
}

function FormularioReal() {
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [errores, setErrores] = useState<{ correo?: string; clave?: string }>({})
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const nuevos = { correo: esCorreo(correo) ? undefined : 'Escribe un correo válido.', clave: clave ? undefined : 'Escribe tu contraseña.' }
    setErrores(nuevos)
    setError('')
    if (nuevos.correo || nuevos.clave || enviando) return
    setEnviando(true)
    try {
      // Si la base acepta la cuenta, el proveedor de sesión redirige al portal según el rol.
      await iniciarSesion(correo, clave)
    } catch (x) {
      setError(x instanceof ErrorAutenticacion ? x.message : 'No se pudo iniciar sesión. Inténtalo de nuevo.')
      setClave('')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form noValidate onSubmit={enviar}>
      <Campo etiqueta="Correo electrónico" error={errores.correo}>
        <input type="email" autoComplete="username" inputMode="email" autoCapitalize="none" value={correo} onChange={(e) => setCorreo(e.target.value)} />
      </Campo>
      <CampoClave etiqueta="Contraseña" valor={clave} cambiar={setClave} error={errores.clave} autocompletar="current-password" />
      <ErrorFormulario mensaje={error} />
      <button className="boton" type="submit" disabled={enviando}>{enviando ? 'Verificando…' : 'Iniciar sesión'}</button>
      <p className="enlaces-acceso"><Link to="/recuperar">¿Olvidaste tu contraseña?</Link></p>
      <p className="nota secundaria"><Info size={18} aria-hidden />No hay registro público: Recursos Humanos te enviará una invitación por correo.</p>
    </form>
  )
}

function FormularioDemo() {
  const { iniciar } = useSesion()
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [errores, setErrores] = useState<{ correo?: string; clave?: string }>({})
  const [mensaje, setMensaje] = useState(false)

  const enviar = (e: FormEvent) => {
    e.preventDefault()
    const nuevos = { correo: esCorreo(correo) ? undefined : 'Escribe un correo válido.', clave: clave ? undefined : 'Escribe una contraseña.' }
    setErrores(nuevos)
    setMensaje(!nuevos.correo && !nuevos.clave)
    setClave('')
  }

  return (
    <>
      <form noValidate onSubmit={enviar}>
        <Campo etiqueta="Correo electrónico" error={errores.correo}>
          <input type="email" autoComplete="off" value={correo} onChange={(e) => setCorreo(e.target.value)} />
        </Campo>
        <CampoClave etiqueta="Contraseña" valor={clave} cambiar={setClave} error={errores.clave} autocompletar="current-password" />
        <button className="boton" type="submit">Iniciar sesión</button>
        {mensaje && <p className="nota" role="status"><Info size={18} aria-hidden />Esta es la demostración pública: no conecta con cuentas reales. Usa una cuenta de demostración.</p>}
      </form>
      <section className="demo-caja" aria-labelledby="demo-titulo">
        <h2 id="demo-titulo"><FlaskConical size={18} aria-hidden />Cuentas de demostración</h2>
        <p>No es autenticación real y usa datos ficticios. No escribas contraseñas verdaderas.</p>
        {CUENTAS_DEMO.map(({ id, rol, detalle }) => {
          const Icono = ICONOS[rol]
          return (
            <button type="button" key={id} className="cuenta-demo" aria-label={`Entrar como ${rol}`} onClick={() => iniciar(id)}>
              <Icono size={20} aria-hidden />
              <span><strong>{rol}</strong><small>{detalle}</small></span>
              <ChevronRight size={18} aria-hidden />
            </button>
          )
        })}
      </section>
    </>
  )
}

export function Acceso() {
  const { modo, mensajeAcceso } = useSesion()
  useEffect(() => { document.title = 'Iniciar sesión | Portal360' }, [])
  return (
    <MarcoAcceso>
      <h1>Iniciar sesión</h1>
      <p className="suave">Cada persona entra directamente a su portal.</p>
      {mensajeAcceso && <p className="alerta" role="alert"><CircleAlert size={18} aria-hidden />{mensajeAcceso}</p>}
      {modo === 'autenticado' ? <FormularioReal /> : <FormularioDemo />}
    </MarcoAcceso>
  )
}
