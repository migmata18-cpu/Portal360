import { ChevronRight, FlaskConical, Info, Orbit, ShieldCheck, UserRound, UsersRound } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Campo } from '@/componentes/Basicos'
import { useSesion } from '@/contexto/sesion'
import { CUENTAS_DEMO } from '@/datos/demo'
import { esCorreo } from '@/utilidades/texto'

const ICONOS = { Trabajador: UserRound, Supervisor: UsersRound, 'Recursos Humanos': ShieldCheck, 'Segunda cuenta de RR. HH.': ShieldCheck }

export function Acceso() {
  const { iniciar } = useSesion()
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [errores, setErrores] = useState<{ correo?: string; clave?: string }>({})
  const [mensaje, setMensaje] = useState(false)

  useEffect(() => { document.title = 'Iniciar sesión | Portal360' }, [])

  const enviar = (e: FormEvent) => {
    e.preventDefault()
    const nuevos = {
      correo: esCorreo(correo) ? undefined : 'Escribe un correo válido.',
      clave: clave ? undefined : 'Escribe una contraseña.',
    }
    setErrores(nuevos)
    setMensaje(!nuevos.correo && !nuevos.clave)
    setClave('')
  }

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
      <main className="acceso-panel">
        <div className="acceso-caja">
          <h1>Iniciar sesión</h1>
          <p className="suave">Cada persona entra directamente a su portal.</p>
          <form noValidate onSubmit={enviar}>
            <Campo etiqueta="Correo electrónico" error={errores.correo}>
              <input type="email" autoComplete="off" value={correo} onChange={(e) => setCorreo(e.target.value)} />
            </Campo>
            <Campo etiqueta="Contraseña" error={errores.clave}>
              <input type="password" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} />
            </Campo>
            <button className="boton" type="submit">Iniciar sesión</button>
            {mensaje && <p className="nota" role="status"><Info size={18} aria-hidden />El inicio de sesión real aún no está disponible. Usa una cuenta de demostración.</p>}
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
        </div>
      </main>
    </div>
  )
}
