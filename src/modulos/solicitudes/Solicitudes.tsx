import { Check, Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { TIPOS_SOLICITUD } from '@/datos/demo'
import { validarSolicitud, type DatosSolicitud, type Errores } from '@/dominio/solicitudes'
import type { Modo, Solicitud, TipoSolicitud } from '@/tipos'
import { diasHabiles, formatear, hoy, textoDias } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'

function Nueva({ cerrar }: { cerrar: () => void }) {
  const { solicitudes, crearSolicitud, avisar } = useSesion()
  const usuario = useUsuario()
  const [f, setF] = useState<DatosSolicitud>({ tipo: 'Vacaciones', desde: '', hasta: '', motivo: '' })
  const [errores, setErrores] = useState<Errores<DatosSolicitud>>({})
  const { enviando, error, enviar } = useEnvio()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const er = validarSolicitud(f, usuario, solicitudes.filter((s) => s.empleadoId === usuario.id))
    setErrores(er)
    if (Object.keys(er).length) return
    if (await enviar(() => crearSolicitud(f))) { avisar('Solicitud enviada a Recursos Humanos.'); cerrar() }
  }

  return (
    <Modal titulo="Nueva solicitud" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <Campo etiqueta="Tipo de solicitud">
          <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoSolicitud })}>{TIPOS_SOLICITUD.map((t) => <option key={t}>{t}</option>)}</select>
        </Campo>
        <div className="campos">
          <Campo etiqueta="Desde" error={errores.desde}><input type="date" min={hoy()} value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></Campo>
          <Campo etiqueta="Hasta" error={errores.hasta}><input type="date" min={f.desde || hoy()} value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
        </div>
        {f.desde && f.hasta >= f.desde && <p className="nota">{textoDias(diasHabiles(f.desde, f.hasta))}, de lunes a viernes y sin descontar feriados.</p>}
        <Campo etiqueta="Motivo" error={errores.motivo}><textarea rows={3} maxLength={300} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Enviar solicitud</button></div>
      </form>
    </Modal>
  )
}

function Resolver({ solicitud, nombre, aprobar, cerrar }: { solicitud: Solicitud; nombre: string; aprobar: boolean; cerrar: () => void }) {
  const { resolverSolicitud, avisar } = useSesion()
  const [comentario, setComentario] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!aprobar && comentario.trim().length < 5) return setFalta('Explica el motivo del rechazo.')
    setFalta('')
    if (await enviar(() => resolverSolicitud(solicitud.id, aprobar, comentario))) {
      avisar(aprobar ? 'Solicitud aprobada.' : 'Solicitud rechazada.')
      cerrar()
    }
  }

  return (
    <Modal titulo={aprobar ? 'Aprobar solicitud' : 'Rechazar solicitud'} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{nombre}</strong>: {solicitud.tipo}, {textoDias(diasHabiles(solicitud.desde, solicitud.hasta))}. {solicitud.motivo}</p>
        <Campo etiqueta={aprobar ? 'Comentario (opcional)' : 'Motivo del rechazo'} error={falta}><textarea rows={3} maxLength={300} value={comentario} onChange={(e) => setComentario(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button disabled={enviando} className={aprobar ? 'boton' : 'boton peligro'}>{aprobar ? 'Confirmar aprobación' : 'Confirmar rechazo'}</button></div>
      </form>
    </Modal>
  )
}

export function Solicitudes({ modo }: { modo: Modo }) {
  const { empleados, solicitudes } = useSesion()
  const usuario = useUsuario()
  const gestion = modo === 'gestion'
  const [nueva, setNueva] = useState(false)
  const [accion, setAccion] = useState<{ solicitud: Solicitud; aprobar: boolean } | null>(null)
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState('')
  const [tipo, setTipo] = useState('')
  const nombre = (id: string) => empleados.find((e) => e.id === id)?.nombre ?? 'Sin nombre'

  const visibles = solicitudes
    .filter((s) => (gestion ? normalizar(nombre(s.empleadoId)).includes(normalizar(texto)) : s.empleadoId === usuario.id) && (!estado || s.estado === estado) && (!tipo || s.tipo === tipo))
    .sort((a, b) => b.creada.localeCompare(a.creada))

  return (
    <>
      <Encabezado titulo={gestion ? 'Permisos y vacaciones' : 'Mis permisos y vacaciones'} texto={gestion ? 'Revisa y responde las solicitudes del personal.' : `Tienes ${textoDias(usuario.diasVacaciones)} de vacaciones.`}>
        {!gestion && <button type="button" className="boton" onClick={() => setNueva(true)}><Plus size={18} aria-hidden />Nueva solicitud</button>}
      </Encabezado>
      <section className="tarjeta">
        <div className="filtros">
          {gestion && <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />}
          <Filtro nombre="Estado" todos="Todos los estados" opciones={['Pendiente', 'Aprobada', 'Rechazada']} valor={estado} cambiar={setEstado} />
          <Filtro nombre="Tipo" todos="Todos los tipos" opciones={TIPOS_SOLICITUD} valor={tipo} cambiar={setTipo} />
        </div>
        {visibles.length === 0 ? <Vacio titulo="Sin solicitudes" texto="No hay solicitudes que coincidan." /> : (
          <table>
            <thead><tr>{gestion && <th>Empleado</th>}<th>Tipo</th><th>Período</th><th>Motivo</th><th>Estado</th>{gestion && <th>Acciones</th>}</tr></thead>
            <tbody>{visibles.map((s) => (
              <tr key={s.id}>
                {gestion && <td data-etiqueta="Empleado"><Persona nombre={nombre(s.empleadoId)} /></td>}
                <td data-etiqueta="Tipo">{s.tipo}</td>
                <td data-etiqueta="Período"><div>{formatear(s.desde)} al {formatear(s.hasta)}<small>{textoDias(diasHabiles(s.desde, s.hasta))}</small></div></td>
                <td data-etiqueta="Motivo"><div>{s.motivo}{s.comentario && <small>RR. HH.: {s.comentario}</small>}</div></td>
                <td data-etiqueta="Estado"><Etiqueta valor={s.estado} /></td>
                {gestion && <td data-etiqueta="Acciones">{s.estado !== 'Pendiente' ? <span className="suave">Resuelta</span> : s.empleadoId === usuario.id ? <span className="suave">Solicitud propia</span> : (
                  <div className="botones">
                    <button type="button" className="icono" title="Aprobar" aria-label={`Aprobar solicitud de ${nombre(s.empleadoId)}`} onClick={() => setAccion({ solicitud: s, aprobar: true })}><Check size={18} /></button>
                    <button type="button" className="icono" title="Rechazar" aria-label={`Rechazar solicitud de ${nombre(s.empleadoId)}`} onClick={() => setAccion({ solicitud: s, aprobar: false })}><X size={18} /></button>
                  </div>)}</td>}
              </tr>))}
            </tbody>
          </table>)}
      </section>
      {nueva && !gestion && <Nueva cerrar={() => setNueva(false)} />}
      {accion && <Resolver {...accion} nombre={nombre(accion.solicitud.empleadoId)} cerrar={() => setAccion(null)} />}
    </>
  )
}
