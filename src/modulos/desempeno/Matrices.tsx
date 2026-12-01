import { Archive, CircleCheck, Copy, FilePen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { alcanceDe, sumaPesos, validarMatriz } from '@/dominio/desempeno'
import type { AlcanceMatriz, Departamento, Indicador, Matriz, Responsable, Sentido, TipoIndicador } from '@/tipos'
import { formatear, hoy } from '@/utilidades/fechas'
import { ConfirmarActivacion } from '@/modulos/bonos/comunes'
import { SubnavDesempenoRRHH } from './DesempenoRRHH'
import { numero } from './formato'

const uid = () => crypto.randomUUID().slice(0, 8)
const indicadorVacio = (): Indicador => ({
  id: uid(), nombre: '', descripcion: '', objetivo: '', tipo: 'Cualitativo', unidad: 'nivel', meta: null, sentido: 'Mayor es mejor',
  peso: 0, criterio: '', evidencia: '', responsable: 'Supervisor directo',
})

function EditorIndicador({ i, n, cambiar, quitar }: { i: Indicador; n: number; cambiar: (i: Indicador) => void; quitar?: () => void }) {
  const set = <K extends keyof Indicador>(k: K, v: Indicador[K]) => cambiar({ ...i, [k]: v })
  return (
    <fieldset className="editor-etapa">
      <legend>Indicador {n}{i.nombre && `: ${i.nombre}`}</legend>
      <div className="campos tres-col">
        <Campo etiqueta="Nombre del indicador"><input maxLength={80} value={i.nombre} onChange={(e) => set('nombre', e.target.value)} /></Campo>
        <Campo etiqueta="Tipo">
          <select value={i.tipo} onChange={(e) => {
            const tipo = e.target.value as TipoIndicador
            cambiar({ ...i, tipo, unidad: tipo === 'Cualitativo' ? 'nivel' : '', meta: tipo === 'Cualitativo' ? null : i.meta })
          }}><option>Cualitativo</option><option>Cuantitativo</option></select>
        </Campo>
        <Campo etiqueta="Ponderación (%)"><input type="number" min={0} max={100} step="0.5" value={i.peso || ''} onChange={(e) => set('peso', Number(e.target.value))} /></Campo>
      </div>
      {i.tipo === 'Cuantitativo' && (
        <div className="campos tres-col">
          <Campo etiqueta="Valor objetivo"><input inputMode="decimal" value={i.meta ?? ''} onChange={(e) => set('meta', e.target.value === '' ? null : Number(e.target.value.replace(',', '.')))} /></Campo>
          <Campo etiqueta="Unidad de medida"><input maxLength={30} value={i.unidad} onChange={(e) => set('unidad', e.target.value)} /></Campo>
          <Campo etiqueta="Sentido"><select value={i.sentido} onChange={(e) => set('sentido', e.target.value as Sentido)}><option>Mayor es mejor</option><option>Menor es mejor</option></select></Campo>
        </div>)}
      <Campo etiqueta="Objetivo"><input maxLength={160} value={i.objetivo} onChange={(e) => set('objetivo', e.target.value)} /></Campo>
      <Campo etiqueta="Descripción"><input maxLength={240} value={i.descripcion} onChange={(e) => set('descripcion', e.target.value)} /></Campo>
      <Campo etiqueta="Criterio de cumplimiento"><textarea rows={2} maxLength={400} value={i.criterio} onChange={(e) => set('criterio', e.target.value)} /></Campo>
      <div className="campos">
        <Campo etiqueta="Evidencia requerida"><input maxLength={120} value={i.evidencia} onChange={(e) => set('evidencia', e.target.value)} /></Campo>
        <Campo etiqueta="Responsable del dato"><select value={i.responsable} onChange={(e) => set('responsable', e.target.value as Responsable)}><option>Supervisor directo</option><option>Recursos Humanos</option></select></Campo>
      </div>
      {quitar && <div className="botones"><button type="button" className="enlace-boton" onClick={quitar}><Trash2 size={14} aria-hidden />Quitar indicador</button></div>}
    </fieldset>
  )
}

function Editor({ inicial, cerrar }: { inicial: Matriz; cerrar: () => void }) {
  const { guardarMatriz, avisar, empleados } = useSesion()
  const [m, setM] = useState(inicial)
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const total = sumaPesos(m.indicadores)

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const lista = validarMatriz(m)
    setErrores(lista)
    if (lista.length) return
    if (await enviar(() => guardarMatriz(m))) { avisar('Matriz guardada.'); cerrar() }
  }
  return (
    <Modal titulo={m.id ? `Editar matriz (versión ${m.version})` : 'Nueva matriz'} cerrar={cerrar} ancho>
      <form noValidate onSubmit={guardar}>
        <div className="campos">
          <Campo etiqueta="Nombre"><input maxLength={80} value={m.nombre} onChange={(e) => setM({ ...m, nombre: e.target.value })} /></Campo>
          <Campo etiqueta="Descripción"><input maxLength={200} value={m.descripcion} onChange={(e) => setM({ ...m, descripcion: e.target.value })} /></Campo>
          <Campo etiqueta="Alcance">
            <select value={m.alcance} onChange={(e) => setM({ ...m, alcance: e.target.value as AlcanceMatriz })}>
              <option value="General">General</option><option value="Departamento">Por departamento</option><option value="Cargo">Por cargo</option><option value="Empleado">Por empleado</option>
            </select>
          </Campo>
          {(m.alcance === 'Departamento' || m.alcance === 'Cargo') && (
            <Campo etiqueta={m.alcance === 'Cargo' ? 'Departamento (opcional)' : 'Departamento'}>
              <select value={m.departamento ?? ''} onChange={(e) => setM({ ...m, departamento: (e.target.value || null) as Departamento | null })}>
                <option value="">{m.alcance === 'Cargo' ? 'Cualquiera' : 'Selecciona'}</option>{DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}
              </select>
            </Campo>)}
          {m.alcance === 'Cargo' && <Campo etiqueta="Cargo"><input maxLength={60} value={m.cargo ?? ''} onChange={(e) => setM({ ...m, cargo: e.target.value })} /></Campo>}
          {m.alcance === 'Empleado' && (
            <Campo etiqueta="Empleado">
              <select value={m.empleadoId ?? ''} onChange={(e) => setM({ ...m, empleadoId: e.target.value || null })}>
                <option value="">Selecciona</option>{empleados.filter((e) => e.activo).map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </Campo>)}
        </div>
        <p className={total === 100 ? 'nota' : 'alerta'} aria-live="polite">Suma de ponderaciones: <strong>{numero(total)} %</strong>{total === 100 ? ': correcta.' : '. Debe ser exactamente 100 % para activar la matriz.'}</p>
        {m.indicadores.map((i, k) => (
          <EditorIndicador key={i.id} i={i} n={k + 1} cambiar={(n) => setM({ ...m, indicadores: m.indicadores.map((x, j) => (j === k ? n : x)) })}
            quitar={m.indicadores.length > 1 ? () => setM({ ...m, indicadores: m.indicadores.filter((_, j) => j !== k) }) : undefined} />))}
        {m.indicadores.length < 12 && <button type="button" className="boton secundario" onClick={() => setM({ ...m, indicadores: [...m.indicadores, indicadorVacio()] })}><Plus size={18} aria-hidden />Agregar indicador</button>}
        <p className="nota secundaria">{m.estado === 'Activa' ? 'La matriz está activa: debe quedar completa. ' : 'Un borrador puede guardarse incompleto. '}Las evaluaciones ya asignadas conservan su propia copia.</p>
        <p className="nota secundaria">El filtro de palabras sensibles es solo una ayuda: no entiende el sentido del texto. Revisa que ningún indicador mida o penalice permisos, ausencias protegidas ni datos personales.</p>
        {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.slice(0, 8).map((x) => <li key={x}>{x}</li>)}</ul>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar matriz</button></div>
      </form>
    </Modal>
  )
}

export function MatricesRRHH() {
  const { matrices, empleados, cambiarEstadoMatriz, avisar } = useSesion()
  const [editar, setEditar] = useState<Matriz | null>(null)
  const [estado, setEstado] = useState('')
  const [activar, setActivar] = useState<Matriz | null>(null)
  const { enviando, error, enviar } = useEnvio()
  const nombre = (id: string) => empleados.find((e) => e.id === id)?.nombre ?? 'Sin nombre'
  const nueva = (): Matriz => ({ id: '', nombre: '', descripcion: '', alcance: 'General', departamento: null, cargo: null, empleadoId: null, estado: 'Borrador', version: 1, actualizada: hoy(), indicadores: [indicadorVacio()] })
  const duplicar = (m: Matriz): Matriz => ({ ...structuredClone(m), id: '', nombre: `${m.nombre} (copia)`, estado: 'Borrador', version: 1, indicadores: m.indicadores.map((i) => ({ ...i, id: uid() })) })
  const cambiar = (m: Matriz, nuevo: Matriz['estado'], texto: string) => void enviar(() => cambiarEstadoMatriz(m.id, nuevo)).then((ok) => ok && avisar(texto))
  const lista = matrices.filter((m) => !estado || m.estado === estado)

  return (
    <>
      <Encabezado titulo="Matrices de evaluación" texto="Indicadores, ponderaciones y criterios por área, cargo o persona.">
        <button type="button" className="boton" onClick={() => setEditar(nueva())}><Plus size={18} aria-hidden />Nueva matriz</button>
      </Encabezado>
      <SubnavDesempenoRRHH />
      <div className="filtros"><Filtro nombre="Estado de la matriz" todos="Todos los estados" opciones={['Activa', 'Borrador', 'Archivada']} valor={estado} cambiar={setEstado} /></div>
      <ErrorFormulario mensaje={error} />
      {lista.length === 0 ? <section className="tarjeta"><Vacio titulo="Sin matrices" texto="No hay matrices con ese estado." /></section> : (
        <div className="rejilla-plantillas">{lista.map((m) => {
          const total = sumaPesos(m.indicadores)
          return (
            <article key={m.id} className="tarjeta plantilla">
              <div className="titulo-tarjeta"><h2>{m.nombre}</h2><Etiqueta valor={m.estado} /></div>
              <p className="suave">{m.descripcion}</p>
              <small>{alcanceDe(m, nombre)} · Versión {m.version} · Actualizada el {formatear(m.actualizada)}</small>
              <ul className="plantilla-etapas">{m.indicadores.map((i) => <li key={i.id}><b>{numero(i.peso)} %</b> {i.nombre} <span className="suave">({i.tipo.toLowerCase()})</span></li>)}</ul>
              <p className={total === 100 ? 'suma ok' : 'suma'}>Suma: {numero(total)} %</p>
              <div className="botones">
                {m.estado !== 'Archivada' && <button type="button" className="boton compacto secundario" onClick={() => setEditar(structuredClone(m))}><Pencil size={16} aria-hidden />Editar</button>}
                <button type="button" className="boton compacto secundario" onClick={() => setEditar(duplicar(m))}><Copy size={16} aria-hidden />Duplicar</button>
                {m.estado !== 'Activa' && <button type="button" className="boton compacto secundario" disabled={enviando} onClick={() => setActivar(m)}><CircleCheck size={16} aria-hidden />Activar</button>}
                {m.estado === 'Activa' && <button type="button" className="boton compacto secundario" disabled={enviando} onClick={() => cambiar(m, 'Borrador', 'Matriz pasada a borrador.')}><FilePen size={16} aria-hidden />Pasar a borrador</button>}
                {m.estado !== 'Archivada' && <button type="button" className="boton compacto secundario" disabled={enviando} onClick={() => cambiar(m, 'Archivada', 'Matriz archivada.')}><Archive size={16} aria-hidden />Archivar</button>}
              </div>
            </article>)
        })}</div>)}
      {editar && <Editor inicial={editar} cerrar={() => setEditar(null)} />}
      {activar && <ConfirmarActivacion que="la matriz" exito="Matriz activada." accion={() => cambiarEstadoMatriz(activar.id, 'Activa', true)} cerrar={() => setActivar(null)} />}
    </>
  )
}
