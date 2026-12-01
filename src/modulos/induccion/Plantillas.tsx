import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, Encabezado, ErrorFormulario, Etiqueta, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { DURACION, etapasBase, etiquetaAlcance, validarPlantilla } from '@/dominio/induccion'
import type { Departamento, EtapaPlantilla, PlantillaInduccion, Revisor, TareaPlantilla } from '@/tipos'
import { formatear, hoy } from '@/utilidades/fechas'
import { SubnavInduccion } from './InduccionRRHH'

const uid = () => crypto.randomUUID().slice(0, 8)
const tareaVacia = (): TareaPlantilla => ({ id: uid(), titulo: '', descripcion: '', evidencia: '', restringida: false })
const etapaVacia = (dia: number): EtapaPlantilla => ({ id: uid(), dia, nombre: '', objetivo: '', explicacion: '', instrucciones: '', criterios: [''], revisor: 'Recursos Humanos', tareas: [tareaVacia()] })

function EditorEtapa({ etapa, numero, cambiar, quitar }: { etapa: EtapaPlantilla; numero: number; cambiar: (e: EtapaPlantilla) => void; quitar?: () => void }) {
  const set = <K extends keyof EtapaPlantilla>(k: K, v: EtapaPlantilla[K]) => cambiar({ ...etapa, [k]: v })
  const setTarea = (i: number, t: TareaPlantilla) => set('tareas', etapa.tareas.map((x, j) => (j === i ? t : x)))
  return (
    <fieldset className="editor-etapa">
      <legend>Etapa {numero}{etapa.nombre && `: ${etapa.nombre}`}</legend>
      <div className="campos tres-col">
        <Campo etiqueta="Día límite"><input type="number" min={1} max={DURACION} value={etapa.dia} onChange={(e) => set('dia', Number(e.target.value))} /></Campo>
        <Campo etiqueta="Nombre"><input maxLength={60} value={etapa.nombre} onChange={(e) => set('nombre', e.target.value)} /></Campo>
        <Campo etiqueta="Revisión">
          <select value={etapa.revisor} onChange={(e) => set('revisor', e.target.value as Revisor)}>
            <option>Recursos Humanos</option><option>Supervisor y RR. HH.</option>
          </select>
        </Campo>
      </div>
      <Campo etiqueta="Objetivo"><input maxLength={160} value={etapa.objetivo} onChange={(e) => set('objetivo', e.target.value)} /></Campo>
      <Campo etiqueta="Explicación detallada"><textarea rows={3} maxLength={800} value={etapa.explicacion} onChange={(e) => set('explicacion', e.target.value)} /></Campo>
      <Campo etiqueta="Instrucciones para completarla"><textarea rows={2} maxLength={600} value={etapa.instrucciones} onChange={(e) => set('instrucciones', e.target.value)} /></Campo>
      <Campo etiqueta="Criterios de cumplimiento (uno por línea)"><textarea rows={3} maxLength={800} value={etapa.criterios.join('\n')} onChange={(e) => set('criterios', e.target.value.split('\n'))} /></Campo>
      <h3 className="subtitulo">Tareas y evidencias</h3>
      {etapa.tareas.map((t, i) => (
        <div key={t.id} className="editor-tarea">
          <Campo etiqueta={`Tarea ${i + 1}`}><input maxLength={80} value={t.titulo} onChange={(e) => setTarea(i, { ...t, titulo: e.target.value })} /></Campo>
          <Campo etiqueta="Descripción"><input maxLength={160} value={t.descripcion} onChange={(e) => setTarea(i, { ...t, descripcion: e.target.value })} /></Campo>
          <Campo etiqueta="Evidencia requerida (vacío: ninguna)"><input maxLength={80} value={t.evidencia} onChange={(e) => setTarea(i, { ...t, evidencia: e.target.value })} /></Campo>
          <div className="botones">
            <label className="casilla"><input type="checkbox" checked={t.restringida} onChange={(e) => setTarea(i, { ...t, restringida: e.target.checked })} />Documento personal (oculto al supervisor)</label>
            {etapa.tareas.length > 1 && <button type="button" className="enlace-boton" onClick={() => set('tareas', etapa.tareas.filter((_, j) => j !== i))}><Trash2 size={14} aria-hidden />Quitar tarea</button>}
          </div>
        </div>))}
      <div className="botones">
        <button type="button" className="enlace-boton" onClick={() => set('tareas', [...etapa.tareas, tareaVacia()])}><Plus size={14} aria-hidden />Agregar tarea</button>
        {quitar && <button type="button" className="enlace-boton" onClick={quitar}><Trash2 size={14} aria-hidden />Quitar etapa</button>}
      </div>
    </fieldset>
  )
}

function Editor({ inicial, cerrar }: { inicial: PlantillaInduccion; cerrar: () => void }) {
  const { guardarPlantilla, avisar } = useSesion()
  const [p, setP] = useState(inicial)
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const lista = validarPlantilla(p)
    setErrores(lista)
    if (lista.length) return
    if (await enviar(() => guardarPlantilla(p))) { avisar('Plantilla guardada.'); cerrar() }
  }
  const ultimoDia = p.etapas.at(-1)?.dia ?? 0

  return (
    <Modal titulo={inicial.id ? 'Editar plantilla' : 'Nueva plantilla'} cerrar={cerrar} ancho>
      <form noValidate onSubmit={guardar}>
        <div className="campos">
          <Campo etiqueta="Nombre"><input maxLength={60} value={p.nombre} onChange={(e) => setP({ ...p, nombre: e.target.value })} /></Campo>
          <Campo etiqueta="Descripción"><input maxLength={160} value={p.descripcion} onChange={(e) => setP({ ...p, descripcion: e.target.value })} /></Campo>
          <Campo etiqueta="Departamento">
            <select value={p.departamento ?? ''} onChange={(e) => setP({ ...p, departamento: (e.target.value || null) as Departamento | null })}>
              <option value="">Todos los departamentos</option>
              {DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Cargo (vacío: todos)"><input maxLength={60} value={p.cargo ?? ''} onChange={(e) => setP({ ...p, cargo: e.target.value || null })} /></Campo>
        </div>
        <p className="nota secundaria">Los cambios se aplican a las rutas que se asignen después. Las rutas en curso conservan la versión con la que empezaron.</p>
        {p.etapas.map((et, i) => (
          <EditorEtapa key={et.id} etapa={et} numero={i + 1}
            cambiar={(n) => setP({ ...p, etapas: p.etapas.map((x, j) => (j === i ? n : x)) })}
            quitar={p.etapas.length > 1 ? () => setP({ ...p, etapas: p.etapas.filter((_, j) => j !== i) }) : undefined} />))}
        {p.etapas.length < 10 && ultimoDia < DURACION && (
          <button type="button" className="boton secundario" onClick={() => setP({ ...p, etapas: [...p.etapas, etapaVacia(Math.min(ultimoDia + 1, DURACION))] })}><Plus size={18} aria-hidden />Agregar etapa</button>)}
        {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.slice(0, 6).map((x) => <li key={x}>{x}</li>)}</ul>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar plantilla</button></div>
      </form>
    </Modal>
  )
}

export function PlantillasInduccion() {
  const { plantillas } = useSesion()
  const [editando, setEditando] = useState<PlantillaInduccion | null>(null)
  const nueva = (): PlantillaInduccion => ({ id: '', nombre: '', descripcion: '', departamento: null, cargo: null, etapas: etapasBase(), actualizada: hoy() })

  return (
    <>
      <Encabezado titulo="Plantillas de inducción" texto="Define etapas, plazos, criterios y evidencias por cargo y departamento.">
        <button type="button" className="boton" onClick={() => setEditando(nueva())}><Plus size={18} aria-hidden />Nueva plantilla</button>
      </Encabezado>
      <SubnavInduccion />
      {plantillas.length === 0 ? <section className="tarjeta"><Vacio titulo="Sin plantillas" texto="Crea la primera plantilla de inducción." /></section> : (
        <div className="rejilla-plantillas">{plantillas.map((p) => (
          <article key={p.id} className="tarjeta plantilla">
            <div className="titulo-tarjeta"><h2>{p.nombre}</h2><Etiqueta valor={p.departamento ?? 'General'} /></div>
            <p className="suave">{p.descripcion}</p>
            <small>{etiquetaAlcance(p)} · Actualizada el {formatear(p.actualizada)}</small>
            <ol className="plantilla-etapas">{p.etapas.map((e) => <li key={e.id}><b>Día {e.dia}</b> {e.nombre} <span className="suave">({e.tareas.length} tareas)</span></li>)}</ol>
            <div className="botones">
              <button type="button" className="boton compacto secundario" onClick={() => setEditando(structuredClone(p))}><Pencil size={16} aria-hidden />Editar</button>
              <button type="button" className="boton compacto secundario" onClick={() => setEditando({ ...structuredClone(p), id: '', nombre: `${p.nombre} (copia)` })}><Copy size={16} aria-hidden />Duplicar</button>
            </div>
          </article>))}
        </div>)}
      {editando && <Editor inicial={editando} cerrar={() => setEditando(null)} />}
    </>
  )
}
