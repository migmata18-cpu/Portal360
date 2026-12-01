import { Archive, CircleCheck, Copy, FilePen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { sumaPesosPlan, TIPOS_CONDICION, TIPOS_VARIABLE, validarPlanBono } from '@/dominio/bonos'
import { alcanceDe } from '@/dominio/desempeno'
import type { AlcanceMatriz, CondicionPlan, Departamento, Modalidad, ModoRedondeo, Moneda, Periodicidad, PlanBono, Redondeo, TipoCondicion, TipoVariable, VariablePlan } from '@/tipos'
import { desdeHoy, formatear, hoy } from '@/utilidades/fechas'
import { SubnavBonos } from './BonosRRHH'
import { ConfirmarActivacion } from './comunes'
import { porc, usd } from './formato'

const uid = () => crypto.randomUUID().slice(0, 8)
const n = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
const necesitaMeta = (t: TipoVariable) => t.startsWith('Reconocimientos') || t === 'Puntualidad'
const necesitaValor = (t: TipoCondicion) => t === 'Puntuación mínima' || t === 'Objetivos cumplidos (%)' || t === 'Reconocimientos mínimos'

function Editor({ inicial, cerrar }: { inicial: PlanBono; cerrar: () => void }) {
  const { guardarPlan, avisar, empleados } = useSesion()
  const [p, setP] = useState(inicial)
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const total = sumaPesosPlan(p)
  const setVar = (i: number, v: Partial<VariablePlan>) => setP({ ...p, variables: p.variables.map((x, j) => (j === i ? { ...x, ...v } : x)) })
  const setCond = (i: number, c: Partial<CondicionPlan>) => setP({ ...p, condiciones: p.condiciones.map((x, j) => (j === i ? { ...x, ...c } : x)) })
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const lista = validarPlanBono(p)
    setErrores(lista)
    if (lista.length) return
    if (await enviar(() => guardarPlan(p))) { avisar('Plan guardado.'); cerrar() }
  }
  return (
    <Modal titulo={p.id ? `Editar plan (versión ${p.version})` : 'Nuevo plan de bonos'} cerrar={cerrar} ancho>
      <form noValidate onSubmit={guardar}>
        <div className="campos">
          <Campo etiqueta="Nombre"><input maxLength={80} value={p.nombre} onChange={(e) => setP({ ...p, nombre: e.target.value })} /></Campo>
          <Campo etiqueta="Descripción"><input maxLength={200} value={p.descripcion} onChange={(e) => setP({ ...p, descripcion: e.target.value })} /></Campo>
          <Campo etiqueta="Alcance">
            <select value={p.alcance} onChange={(e) => setP({ ...p, alcance: e.target.value as AlcanceMatriz })}><option value="General">General</option><option value="Departamento">Por departamento</option><option value="Cargo">Por cargo</option><option value="Empleado">Por empleado</option></select>
          </Campo>
          {(p.alcance === 'Departamento' || p.alcance === 'Cargo') && (
            <Campo etiqueta="Departamento"><select value={p.departamento ?? ''} onChange={(e) => setP({ ...p, departamento: (e.target.value || null) as Departamento | null })}><option value="">{p.alcance === 'Cargo' ? 'Cualquiera' : 'Selecciona'}</option>{DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}</select></Campo>)}
          {p.alcance === 'Cargo' && <Campo etiqueta="Cargo"><input maxLength={60} value={p.cargo ?? ''} onChange={(e) => setP({ ...p, cargo: e.target.value })} /></Campo>}
          {p.alcance === 'Empleado' && <Campo etiqueta="Empleado"><select value={p.empleadoId ?? ''} onChange={(e) => setP({ ...p, empleadoId: e.target.value || null })}><option value="">Selecciona</option>{empleados.filter((e) => e.activo).map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></Campo>}
          <Campo etiqueta="Periodicidad"><select value={p.periodicidad} onChange={(e) => setP({ ...p, periodicidad: e.target.value as Periodicidad })}>{(['Mensual', 'Trimestral', 'Semestral', 'Anual'] as const).map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo etiqueta="Vigente desde"><input type="date" value={p.vigenciaDesde} onChange={(e) => setP({ ...p, vigenciaDesde: e.target.value })} /></Campo>
          <Campo etiqueta="Vigente hasta"><input type="date" value={p.vigenciaHasta} onChange={(e) => setP({ ...p, vigenciaHasta: e.target.value })} /></Campo>
          <Campo etiqueta="Monto máximo"><input inputMode="decimal" value={Number.isFinite(p.montoMaximo) ? p.montoMaximo : ''} onChange={(e) => setP({ ...p, montoMaximo: n(e.target.value) ?? Number.NaN })} /></Campo>
          <Campo etiqueta="Moneda de referencia"><select value={p.moneda} onChange={(e) => setP({ ...p, moneda: e.target.value as Moneda })}><option>USD</option><option>Bs.</option></select></Campo>
        </div>

        <h3 className="subtitulo">Variables ponderadas</h3>
        <p className={total === 100 ? 'nota' : 'alerta'} aria-live="polite">Suma de ponderaciones: <strong>{porc(total)}</strong>{total === 100 ? ': correcta.' : '. Debe ser exactamente 100 % para activar el plan.'}</p>
        {p.variables.map((v, i) => (
          <div key={v.id} className="fila-editor">
            <Campo etiqueta={`Variable ${i + 1}`}><select value={v.tipo} onChange={(e) => setVar(i, { tipo: e.target.value as TipoVariable, meta: necesitaMeta(e.target.value as TipoVariable) ? 1 : null, penalizacion: e.target.value === 'Puntualidad' ? 25 : null })}>{TIPOS_VARIABLE.map((t) => <option key={t}>{t}</option>)}</select></Campo>
            <Campo etiqueta="Ponderación (%)"><input type="number" min={0} max={100} value={v.peso || ''} onChange={(e) => setVar(i, { peso: Number(e.target.value) })} /></Campo>
            {necesitaMeta(v.tipo) && <Campo etiqueta={v.tipo === 'Puntualidad' ? 'Retardos tolerados' : 'Cantidad para el 100 %'}><input type="number" min={0} max={50} value={v.meta ?? ''} onChange={(e) => setVar(i, { meta: n(e.target.value) })} /></Campo>}
            {v.tipo === 'Puntualidad' && <Campo etiqueta="Puntos que resta cada retardo"><input type="number" min={1} max={50} value={v.penalizacion ?? ''} onChange={(e) => setVar(i, { penalizacion: n(e.target.value) })} /></Campo>}
            {p.variables.length > 1 && <button type="button" className="icono alineado" aria-label={`Quitar variable ${i + 1}`} onClick={() => setP({ ...p, variables: p.variables.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>}
          </div>))}
        {p.variables.length < 6 && <button type="button" className="enlace-boton" onClick={() => setP({ ...p, variables: [...p.variables, { id: uid(), tipo: 'Desempeño', peso: 0, meta: null, penalizacion: null }] })}><Plus size={14} aria-hidden />Agregar variable</button>}
        <p className="nota secundaria">Puntualidad usa solo retardos registrados por RR. HH., cada uno una vez y en un solo bono del período. Nunca se leen reposos, permisos ni vacaciones, y ningún resultado descuenta remuneraciones ya devengadas.</p>

        <h3 className="subtitulo">Condiciones obligatorias</h3>
        {p.condiciones.map((c, i) => (
          <div key={c.id} className="fila-editor">
            <Campo etiqueta={`Condición ${i + 1}`}><select value={c.tipo} onChange={(e) => setCond(i, { tipo: e.target.value as TipoCondicion, valor: null, descripcion: e.target.value })}>{TIPOS_CONDICION.map((t) => <option key={t}>{t}</option>)}</select></Campo>
            {necesitaValor(c.tipo) && <Campo etiqueta="Valor mínimo"><input type="number" min={0} max={100} value={c.valor ?? ''} onChange={(e) => setCond(i, { valor: n(e.target.value) })} /></Campo>}
            <Campo etiqueta="Descripción"><input maxLength={120} value={c.descripcion} onChange={(e) => setCond(i, { descripcion: e.target.value })} /></Campo>
            <button type="button" className="icono alineado" aria-label={`Quitar condición ${i + 1}`} onClick={() => setP({ ...p, condiciones: p.condiciones.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>
          </div>))}
        <button type="button" className="enlace-boton" onClick={() => setP({ ...p, condiciones: [...p.condiciones, { id: uid(), tipo: 'Evaluación validada', valor: null, descripcion: 'Evaluación validada' }] })}><Plus size={14} aria-hidden />Agregar condición</button>

        <h3 className="subtitulo">Cálculo y redondeo</h3>
        <div className="campos">
          <Campo etiqueta="Modalidad"><select value={p.modalidad} onChange={(e) => setP({ ...p, modalidad: e.target.value as Modalidad, metaFija: e.target.value === 'Monto fijo' ? p.metaFija ?? 100 : null, escala: e.target.value === 'Escala' && !p.escala.length ? [{ desde: 80, porcentaje: 100 }, { desde: 60, porcentaje: 50 }] : p.escala })}><option>Proporcional</option><option>Monto fijo</option><option>Escala</option></select></Campo>
          {p.modalidad === 'Monto fijo' && <Campo etiqueta="Cumplimiento mínimo (%)"><input type="number" min={1} max={100} value={p.metaFija ?? ''} onChange={(e) => setP({ ...p, metaFija: n(e.target.value) })} /></Campo>}
          <Campo etiqueta="Redondear a"><select value={p.redondeo} onChange={(e) => setP({ ...p, redondeo: e.target.value as Redondeo })}><option value="Centavo">Centavo</option><option value="Unidad">Unidad</option><option value="Decena">Decena</option></select></Campo>
          <Campo etiqueta="Forma de redondeo"><select value={p.modoRedondeo} onChange={(e) => setP({ ...p, modoRedondeo: e.target.value as ModoRedondeo })}><option>Hacia abajo</option><option>Al más cercano</option></select></Campo>
        </div>
        {p.modalidad === 'Escala' && <>
          {p.escala.map((t, i) => (
            <div key={i} className="fila-editor">
              <Campo etiqueta={`Tramo ${i + 1}: desde (% de cumplimiento)`}><input type="number" min={0} max={100} value={t.desde} onChange={(e) => setP({ ...p, escala: p.escala.map((x, j) => (j === i ? { ...x, desde: Number(e.target.value) } : x)) })} /></Campo>
              <Campo etiqueta="Porcentaje del monto máximo"><input type="number" min={1} max={100} value={t.porcentaje} onChange={(e) => setP({ ...p, escala: p.escala.map((x, j) => (j === i ? { ...x, porcentaje: Number(e.target.value) } : x)) })} /></Campo>
              {p.escala.length > 1 && <button type="button" className="icono alineado" aria-label={`Quitar tramo ${i + 1}`} onClick={() => setP({ ...p, escala: p.escala.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>}
            </div>))}
          {p.escala.length < 6 && <button type="button" className="enlace-boton" onClick={() => setP({ ...p, escala: [...p.escala, { desde: 0, porcentaje: 10 }] })}><Plus size={14} aria-hidden />Agregar tramo</button>}
        </>}
        <p className="nota secundaria">Revisa: Recursos Humanos. Aprueba: otra persona de Recursos Humanos (obligatorio cuando hay más de una o si activas la separación estricta en Configuración). Nadie aprueba su propio bono.</p>
        {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.slice(0, 8).map((x) => <li key={x}>{x}</li>)}</ul>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar plan</button></div>
      </form>
    </Modal>
  )
}

export function PlanesBono() {
  const { planes, empleados, cambiarEstadoPlan, avisar } = useSesion()
  const [editar, setEditar] = useState<PlanBono | null>(null)
  const [activar, setActivar] = useState<PlanBono | null>(null)
  const [estado, setEstado] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const nombre = (id: string) => empleados.find((e) => e.id === id)?.nombre ?? 'Sin nombre'
  const nuevo = (): PlanBono => ({
    id: '', nombre: '', descripcion: '', alcance: 'General', departamento: null, cargo: null, empleadoId: null, periodicidad: 'Trimestral',
    vigenciaDesde: hoy(), vigenciaHasta: desdeHoy(365), montoMaximo: 100, moneda: 'USD', variables: [{ id: uid(), tipo: 'Desempeño', peso: 100, meta: null, penalizacion: null }],
    condiciones: [], modalidad: 'Proporcional', metaFija: null, escala: [], redondeo: 'Unidad', modoRedondeo: 'Hacia abajo',
    revisor: 'Recursos Humanos', aprobador: 'Recursos Humanos (otra persona)', estado: 'Borrador', version: 1, actualizada: hoy(),
  })
  const duplicar = (p: PlanBono): PlanBono => ({ ...structuredClone(p), id: '', nombre: `${p.nombre} (copia)`, estado: 'Borrador', version: 1, variables: p.variables.map((v) => ({ ...v, id: uid() })), condiciones: p.condiciones.map((c) => ({ ...c, id: uid() })) })
  const cambiar = (p: PlanBono, nuevoEstado: PlanBono['estado'], texto: string) => void enviar(() => cambiarEstadoPlan(p.id, nuevoEstado)).then((ok) => ok && avisar(texto))
  const lista = planes.filter((p) => !estado || p.estado === estado)

  return (
    <>
      <Encabezado titulo="Planes de bonos" texto="Variables, ponderaciones, condiciones, montos y política de redondeo.">
        <button type="button" className="boton" onClick={() => setEditar(nuevo())}><Plus size={18} aria-hidden />Nuevo plan</button>
      </Encabezado>
      <SubnavBonos />
      <div className="filtros"><Filtro nombre="Estado del plan" todos="Todos los estados" opciones={['Activa', 'Borrador', 'Archivada']} valor={estado} cambiar={setEstado} /></div>
      <ErrorFormulario mensaje={error} />
      {lista.length === 0 ? <section className="tarjeta"><Vacio titulo="Sin planes" texto="No hay planes con ese estado." /></section> : (
        <div className="rejilla-plantillas">{lista.map((p) => (
          <article key={p.id} className="tarjeta plantilla">
            <div className="titulo-tarjeta"><h2>{p.nombre}</h2><Etiqueta valor={p.estado} /></div>
            <p className="suave">{p.descripcion}</p>
            <small>{alcanceDe(p, nombre)} · {p.periodicidad} · vigente del {formatear(p.vigenciaDesde)} al {formatear(p.vigenciaHasta)} · versión {p.version}</small>
            <p><strong>Hasta {p.moneda === 'USD' ? usd(p.montoMaximo) : `${p.montoMaximo.toLocaleString('es-VE')} Bs.`}</strong> · {p.modalidad}{p.modalidad === 'Escala' ? ` (${p.escala.map((t) => `≥${t.desde} %: ${t.porcentaje} %`).join(', ')})` : p.modalidad === 'Monto fijo' ? ` desde ${p.metaFija} %` : ''} · redondeo a la {p.redondeo.toLowerCase()}, {p.modoRedondeo.toLowerCase()}</p>
            <ul className="plantilla-etapas">{p.variables.map((v) => <li key={v.id}><b>{porc(v.peso)}</b> {v.tipo}{v.meta !== null ? ` (${v.tipo === 'Puntualidad' ? `tolerancia ${v.meta}, −${v.penalizacion} por retardo` : `meta ${v.meta}`})` : ''}</li>)}</ul>
            {p.condiciones.length > 0 && <small>Condiciones: {p.condiciones.map((c) => c.descripcion).join(' · ')}</small>}
            <div className="botones">
              {p.estado !== 'Archivada' && <button type="button" className="boton compacto secundario" onClick={() => setEditar(structuredClone(p))}><Pencil size={16} aria-hidden />Editar</button>}
              <button type="button" className="boton compacto secundario" onClick={() => setEditar(duplicar(p))}><Copy size={16} aria-hidden />Duplicar</button>
              {p.estado !== 'Activa' && <button type="button" className="boton compacto secundario" onClick={() => setActivar(p)}><CircleCheck size={16} aria-hidden />Activar</button>}
              {p.estado === 'Activa' && <button type="button" className="boton compacto secundario" disabled={enviando} onClick={() => cambiar(p, 'Borrador', 'Plan pasado a borrador.')}><FilePen size={16} aria-hidden />Pasar a borrador</button>}
              {p.estado !== 'Archivada' && <button type="button" className="boton compacto secundario" disabled={enviando} onClick={() => cambiar(p, 'Archivada', 'Plan archivado.')}><Archive size={16} aria-hidden />Archivar</button>}
            </div>
          </article>))}
        </div>)}
      {editar && <Editor inicial={editar} cerrar={() => setEditar(null)} />}
      {activar && <ConfirmarActivacion que="el plan" exito="Plan activado." accion={() => cambiarEstadoPlan(activar.id, 'Activa', true)} cerrar={() => setActivar(null)} />}
    </>
  )
}
