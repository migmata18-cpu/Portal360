import { Award, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { TIPOS_INCIDENCIA } from '@/datos/catalogos'
import type { Modo, TipoIncidencia } from '@/tipos'
import { formatear, hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'

function Registrar({ cerrar }: { cerrar: () => void }) {
  const { empleados, registrarIncidencia, avisar } = useSesion()
  const usuario = useUsuario()
  const [f, setF] = useState({ empleadoId: '', tipo: 'Retardo' as TipoIncidencia, fecha: hoy(), descripcion: '' })
  const [er, setEr] = useState<Record<string, string>>({})
  const { enviando, error, enviar } = useEnvio()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const n: Record<string, string> = {}
    if (!f.empleadoId) n.empleadoId = 'Selecciona un empleado.'
    if (!f.fecha) n.fecha = 'Indica la fecha.'
    else if (f.fecha > hoy()) n.fecha = 'La fecha no puede ser futura.'
    if (f.descripcion.trim().length < 10) n.descripcion = 'Describe la incidencia con al menos 10 caracteres.'
    setEr(n)
    if (Object.keys(n).length) return
    if (await enviar(() => registrarIncidencia(f))) { avisar('Incidencia registrada.'); cerrar() }
  }

  return (
    <Modal titulo="Registrar incidencia" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <Campo etiqueta="Empleado" error={er.empleadoId}>
          <select value={f.empleadoId} onChange={(e) => setF({ ...f, empleadoId: e.target.value })}>
            <option value="">Selecciona</option>
            {empleados.filter((e) => e.activo && e.id !== usuario.id).map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
        </Campo>
        <div className="campos">
          <Campo etiqueta="Tipo"><select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoIncidencia })}>{TIPOS_INCIDENCIA.map((t) => <option key={t}>{t}</option>)}</select></Campo>
          <Campo etiqueta="Fecha" error={er.fecha}><input type="date" max={hoy()} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
        </div>
        <Campo etiqueta="Descripción" error={er.descripcion}><textarea rows={3} maxLength={300} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></Campo>
        {f.tipo === 'Reposo' && <p className="nota">No incluyas diagnósticos ni detalles médicos.</p>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Registrar</button></div>
      </form>
    </Modal>
  )
}

export function Incidencias({ modo }: { modo: Modo }) {
  const { empleados, incidencias, reconocimientos } = useSesion()
  const usuario = useUsuario()
  const gestion = modo === 'gestion'
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [tipo, setTipo] = useState('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const rangoInvalido = !!desde && !!hasta && hasta < desde
  const nombre = (id: string) => empleados.find((e) => e.id === id)?.nombre ?? 'Sin nombre'

  const visibles = rangoInvalido ? [] : incidencias
    .filter((i) => (gestion ? normalizar(nombre(i.empleadoId)).includes(normalizar(texto)) : i.empleadoId === usuario.id) && (!tipo || i.tipo === tipo) && (!desde || i.fecha >= desde) && (!hasta || i.fecha <= hasta))
    .sort((a, b) => b.fecha.localeCompare(a.fecha))

  return (
    <>
      <Encabezado titulo={gestion ? 'Histórico de incidencias' : 'Mi historial'} texto={gestion ? 'Registra y consulta retardos, reposos y reconocimientos.' : 'Consulta tus retardos, reposos y reconocimientos.'}>
        {gestion && <button type="button" className="boton" onClick={() => setAbierto(true)}><Plus size={18} aria-hidden />Registrar incidencia</button>}
      </Encabezado>
      <section className="tarjeta">
        <div className="filtros">
          {gestion && <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />}
          <Filtro nombre="Tipo" todos="Todos los tipos" opciones={TIPOS_INCIDENCIA} valor={tipo} cambiar={setTipo} />
          <label className="rango">Desde<input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
          <label className="rango">Hasta<input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
        </div>
        {rangoInvalido && <p className="error" role="alert">La fecha final debe ser igual o posterior a la inicial.</p>}
        {visibles.length === 0 ? <Vacio titulo="Sin incidencias" texto="No hay registros que coincidan con los filtros." /> : (
          <table>
            <thead><tr>{gestion && <th>Empleado</th>}<th>Tipo</th><th>Fecha</th><th>Descripción</th></tr></thead>
            <tbody>{visibles.map((i) => (
              <tr key={i.id}>
                {gestion && <td data-etiqueta="Empleado"><Persona nombre={nombre(i.empleadoId)} /></td>}
                <td data-etiqueta="Tipo"><Etiqueta valor={i.tipo} /></td>
                <td data-etiqueta="Fecha">{formatear(i.fecha)}</td>
                <td data-etiqueta="Descripción">{i.descripcion}</td>
              </tr>))}
            </tbody>
          </table>)}
      </section>
      {!gestion && (
        <section className="tarjeta separada" aria-labelledby="titulo-reconocimientos">
          <h2 id="titulo-reconocimientos" className="subtitulo">Reconocimientos positivos</h2>
          {reconocimientos.filter((x) => x.empleadoId === usuario.id && !x.anulado).length === 0
            ? <Vacio titulo="Sin reconocimientos" texto="Los reconocimientos de tu inducción aparecerán aquí." icono={Award} />
            : <ul className="lista">{reconocimientos.filter((x) => x.empleadoId === usuario.id && !x.anulado).map((x) => (
                <li key={x.id}><div><strong>{x.tipo}</strong><small>{x.detalle} {formatear(x.fecha.slice(0, 10))}.</small></div><Etiqueta valor={x.tipo} /></li>))}
              </ul>}
        </section>)}
      {abierto && gestion && <Registrar cerrar={() => setAbierto(false)} />}
    </>
  )
}
