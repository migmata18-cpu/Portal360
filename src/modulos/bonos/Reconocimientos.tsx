import { Ban, CircleCheck, Plus, XCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { reconocimientosDe, type ReconocimientoUnificado } from '@/dominio/bonos'
import { formatear } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { SubnavBonos } from './BonosRRHH'
import { NuevoReconocimiento } from './comunes'
import { VerArchivo } from '@/componentes/VerArchivo'

type Accion = { tipo: 'validar' | 'rechazar' | 'anular'; r: ReconocimientoUnificado }

function Revisar({ accion, cerrar }: { accion: Accion; cerrar: () => void }) {
  const { revisarReconocimiento, anularDistincion, anularReconocimiento, avisar } = useSesion()
  const [texto, setTexto] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const id = accion.r.clave.split(':')[1]
  const titulo = { validar: 'Validar reconocimiento', rechazar: 'Rechazar reconocimiento', anular: 'Anular reconocimiento' }[accion.tipo]
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (accion.tipo !== 'validar' && texto.trim().length < 10) return setFalta('Justifica con al menos 10 caracteres.')
    setFalta('')
    const hacer = () => accion.tipo === 'anular'
      ? (accion.r.origen === 'Inducción' ? anularReconocimiento(induccionId(accion.r), texto) : anularDistincion(id, texto))
      : revisarReconocimiento(id, accion.tipo === 'validar', texto)
    if (await enviar(hacer)) { avisar({ validar: 'Reconocimiento validado.', rechazar: 'Reconocimiento rechazado.', anular: 'Reconocimiento anulado.' }[accion.tipo]); cerrar() }
  }
  const { reconocimientos } = useSesion()
  const induccionId = (r: ReconocimientoUnificado) => reconocimientos.find((x) => `induccion:${x.rutaId}:${x.tipo}` === r.clave)!.id
  return (
    <Modal titulo={titulo} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{accion.r.titulo}</strong> ({accion.r.categoria}, {formatear(accion.r.fecha)})</p>
        {accion.tipo === 'anular' && <p className="nota">Un reconocimiento anulado deja de contar para bonos y no se vuelve a otorgar automáticamente.</p>}
        <Campo etiqueta={accion.tipo === 'validar' ? 'Observación (opcional)' : 'Justificación'} error={falta}><textarea rows={3} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className={accion.tipo === 'validar' ? 'boton' : 'boton peligro'} disabled={enviando}>{titulo}</button></div>
      </form>
    </Modal>
  )
}

function Tabla({ filas, accionar }: { filas: ReconocimientoUnificado[]; accionar: (a: Accion) => void }) {
  const d = useSesion()
  const usuario = useUsuario()
  const persona = (id: string) => d.empleados.find((e) => e.id === id)
  const distincion = (r: ReconocimientoUnificado) => (r.origen === 'Propuesta' ? d.distinciones.find((x) => `distincion:${x.id}` === r.clave) : undefined)
  return (
    <table>
      <thead><tr><th>Persona</th><th>Reconocimiento</th><th>Período</th><th>Responsable</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
      <tbody>{filas.map((r) => {
        const x = distincion(r)
        const propio = r.empleadoId === usuario.id
        return (
          <tr key={r.clave}>
            <td data-etiqueta="Persona"><Persona nombre={persona(r.empleadoId)?.nombre ?? ''} detalle={persona(r.empleadoId)?.departamento} /></td>
            <td data-etiqueta="Reconocimiento"><div><strong>{r.titulo}</strong><small><Etiqueta valor={r.categoria} /> {x?.motivo}</small>{x?.evidencia && <small>Evidencia: {x.evidencia.nombre}<VerArchivo archivo={x.evidencia} /></small>}{x?.justificacion && <small>Justificación: {x.justificacion}</small>}</div></td>
            <td data-etiqueta="Período"><div>{formatear(r.fecha)}<small>{r.origen}</small></div></td>
            <td data-etiqueta="Responsable">{x ? `${persona(x.propuestoPor)?.nombre ?? ''}${x.revisadoPor ? ` · revisó ${persona(x.revisadoPor)?.nombre ?? ''}` : ''}` : r.origen === 'Inducción' ? 'Automático (inducción)' : 'Recursos Humanos'}</td>
            <td data-etiqueta="Estado"><Etiqueta valor={r.estado} /></td>
            <td data-etiqueta="Acciones">{propio ? <span className="suave">Lo gestiona otra persona</span> : (
              <div className="botones">
                {r.estado === 'Propuesto' && <>
                  <button type="button" className="boton compacto" onClick={() => accionar({ tipo: 'validar', r })}><CircleCheck size={16} aria-hidden />Validar</button>
                  <button type="button" className="boton compacto secundario" onClick={() => accionar({ tipo: 'rechazar', r })}><XCircle size={16} aria-hidden />Rechazar</button>
                </>}
                {r.estado === 'Validado' && r.origen !== 'Historial de incidencias' && <button type="button" className="enlace-boton" onClick={() => accionar({ tipo: 'anular', r })}><Ban size={14} aria-hidden />Anular</button>}
                {r.estado === 'Validado' && r.origen === 'Historial de incidencias' && <small className="suave">Se gestiona en Incidencias</small>}
              </div>)}
            </td>
          </tr>)
      })}</tbody>
    </table>
  )
}

/** Gestión de todos los reconocimientos: ordinarios, de inducción, por objetivos, trabajo en equipo y calidad. */
export function ReconocimientosGestion() {
  const d = useSesion()
  const [texto, setTexto] = useState('')
  const [categoria, setCategoria] = useState('')
  const [estado, setEstado] = useState('')
  const [accion, setAccion] = useState<Accion | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const todos = reconocimientosDe(null, d)
  const persona = (id: string) => d.empleados.find((e) => e.id === id)
  const pendientes = todos.filter((r) => r.estado === 'Propuesto')
  const lista = todos.filter((r) => normalizar(persona(r.empleadoId)?.nombre ?? '').includes(normalizar(texto)) && (!categoria || r.categoria === categoria) && (!estado || r.estado === estado))

  return (
    <>
      <Encabezado titulo="Gestión de reconocimientos" texto="Valida las propuestas de los supervisores y gestiona todos los reconocimientos.">
        <button type="button" className="boton" onClick={() => setNuevo(true)}><Plus size={18} aria-hidden />Registrar reconocimiento</button>
      </Encabezado>
      <SubnavBonos />
      <section className="tarjeta separada-abajo">
        <h2 className="subtitulo">Por validar ({pendientes.length})</h2>
        {pendientes.length === 0 ? <p className="suave">No hay propuestas pendientes.</p> : <Tabla filas={pendientes} accionar={setAccion} />}
      </section>
      <section className="tarjeta">
        <div className="filtros">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />
          <Filtro nombre="Categoría" todos="Todas las categorías" opciones={['Ordinario', 'Inducción', 'Objetivos', 'Trabajo en equipo', 'Calidad']} valor={categoria} cambiar={setCategoria} />
          <Filtro nombre="Estado" todos="Todos los estados" opciones={['Validado', 'Propuesto', 'Rechazado', 'Anulado']} valor={estado} cambiar={setEstado} />
        </div>
        <p className="conteo">{lista.length} reconocimientos · solo los validados cuentan para bonos, una vez cada uno</p>
        {lista.length === 0 ? <Vacio titulo="Sin reconocimientos" texto="No hay registros con esos filtros." /> : <Tabla filas={lista} accionar={setAccion} />}
      </section>
      {accion && <Revisar accion={accion} cerrar={() => setAccion(null)} />}
      {nuevo && <NuevoReconocimiento cerrar={() => setNuevo(false)} />}
    </>
  )
}
