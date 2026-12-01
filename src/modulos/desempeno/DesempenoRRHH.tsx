import { ArrowLeft, CalendarPlus, CircleCheck, ClipboardList, Gauge, Lock, RotateCcw, Scale, Send, UserCog, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, NavLink, useParams } from 'react-router'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Indicador, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { cierreSugerido, definitiva, distribucion, ESTADOS_EVALUACION, matrizSugerida, validarCiclo } from '@/dominio/desempeno'
import type { Ciclo, Evaluacion, Periodicidad } from '@/tipos'
import { formatear, hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { DetalleEvaluacion } from './comunes'
import { numero, useCiclo } from './formato'
import { PaginaObjetivos } from './Objetivos'

export function SubnavDesempenoRRHH() {
  const { evaluaciones } = useSesion()
  return (
    <nav className="subnav" aria-label="Secciones de desempeño">
      <NavLink to="/rrhh/desempeno" end>Resultados</NavLink>
      <NavLink to="/rrhh/desempeno/validacion" end>Validación ({evaluaciones.filter((e) => e.estado === 'Enviada').length})</NavLink>
      <NavLink to="/rrhh/desempeno/ciclos" end>Ciclos</NavLink>
      <NavLink to="/rrhh/desempeno/matrices" end>Matrices</NavLink>
      <NavLink to="/rrhh/desempeno/objetivos" end>Objetivos</NavLink>
    </nav>
  )
}

const promedio = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null)

function TablaEvaluaciones({ lista }: { lista: Evaluacion[] }) {
  const { empleados } = useSesion()
  const ciclo = useCiclo()
  if (!lista.length) return <Vacio titulo="Sin evaluaciones" texto="No hay evaluaciones que coincidan con los filtros." />
  return (
    <table>
      <thead><tr><th>Persona</th><th>Ciclo</th><th>Matriz</th><th>Estado</th><th>Resultado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
      <tbody>{lista.map((e) => {
        const p = empleados.find((x) => x.id === e.empleadoId)
        return (
          <tr key={e.id}>
            <td data-etiqueta="Persona"><Persona nombre={p?.nombre ?? ''} detalle={`${p?.cargo} · ${p?.departamento}`} /></td>
            <td data-etiqueta="Ciclo">{ciclo(e.cicloId)?.nombre}</td>
            <td data-etiqueta="Matriz">{e.matriz.nombre}</td>
            <td data-etiqueta="Estado"><Etiqueta valor={e.estado} /></td>
            <td data-etiqueta="Resultado">{e.resultado ? <div><strong>{numero(e.resultado.puntuacion)}</strong><small>{e.resultado.categoria}</small></div> : <span className="suave">Sin resultado</span>}</td>
            <td data-etiqueta="Acciones"><Link className="enlace-boton" to={`/rrhh/desempeno/evaluaciones/${e.id}`}>{e.estado === 'Enviada' ? 'Revisar' : 'Ver'}</Link></td>
          </tr>)
      })}</tbody>
    </table>
  )
}

/** Resultados individuales y por departamento, con filtros y distribución por categoría. */
export function ResultadosRRHH() {
  const { evaluaciones, empleados, ciclos, configuracion } = useSesion()
  const [texto, setTexto] = useState('')
  const [depto, setDepto] = useState('')
  const [cargo, setCargo] = useState('')
  const [ciclo, setCiclo] = useState('')
  const [estado, setEstado] = useState('')
  const persona = (id: string) => empleados.find((e) => e.id === id)
  const cargos = [...new Set(empleados.map((e) => e.cargo))].sort()
  const lista = evaluaciones.filter((e) => {
    const p = persona(e.empleadoId)
    return p && normalizar(p.nombre).includes(normalizar(texto)) && (!depto || p.departamento === depto) && (!cargo || p.cargo === cargo)
      && (!ciclo || e.cicloId === ciclo) && (!estado || e.estado === estado)
  })
  const definitivas = lista.filter((e) => definitiva(e) && e.resultado)
  const dist = distribucion(definitivas, configuracion.desempeno.categorias)
  const maximo = Math.max(1, ...dist.map((d) => d.cantidad))
  const umbral = configuracion.desempeno.umbralBono
  const porDepto = DEPARTAMENTOS.map((d) => {
    const ps = definitivas.filter((e) => persona(e.empleadoId)?.departamento === d).map((e) => e.resultado!.puntuacion)
    return { d, n: ps.length, prom: promedio(ps), min: ps.length ? Math.min(...ps) : null, max: ps.length ? Math.max(...ps) : null }
  }).filter((x) => x.n > 0)

  return (
    <>
      <Encabezado titulo="Desempeño" texto="Matrices, ciclos, evaluaciones y resultados." />
      <SubnavDesempenoRRHH />
      <section className="tarjeta separada-abajo">
        <div className="filtros sin-margen">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />
          <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={[...DEPARTAMENTOS]} valor={depto} cambiar={setDepto} />
          <Filtro nombre="Cargo" todos="Todos los cargos" opciones={cargos} valor={cargo} cambiar={setCargo} />
          <select aria-label="Ciclo" value={ciclo} onChange={(e) => setCiclo(e.target.value)}>
            <option value="">Todos los ciclos</option>{ciclos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
          <Filtro nombre="Estado" todos="Todos los estados" opciones={ESTADOS_EVALUACION} valor={estado} cambiar={setEstado} />
        </div>
      </section>
      <section className="indicadores" aria-label="Indicadores de desempeño">
        <Indicador titulo="Evaluaciones" valor={lista.length} detalle={`${definitivas.length} validadas o cerradas`} icono={ClipboardList} />
        <Indicador titulo="Avance de validación" valor={`${lista.length ? Math.round((definitivas.length / lista.length) * 100) : 0} %`} detalle={`${lista.filter((e) => e.estado === 'Enviada').length} por validar`} icono={CircleCheck} />
        <Indicador titulo="Puntuación promedio" valor={definitivas.length ? numero(promedio(definitivas.map((e) => e.resultado!.puntuacion))!) : '—'} detalle="solo resultados validados" icono={Gauge} />
        <Indicador titulo="Requisito para bonos" valor={definitivas.filter((e) => e.resultado!.puntuacion >= umbral).length} detalle={`de ${definitivas.length} alcanzan ${umbral} puntos (preliminar)`} icono={Scale} />
      </section>
      <div className="dos-columnas">
        <section className="tarjeta" aria-labelledby="titulo-dist">
          <h2 id="titulo-dist" className="subtitulo">Distribución por categoría</h2>
          {definitivas.length === 0 ? <p className="suave">Sin resultados validados para los filtros elegidos.</p> : (
            <ul className="distribucion">{dist.map((d) => (
              <li key={d.categoria} title={`${d.categoria}: ${d.cantidad} de ${definitivas.length}`}>
                <span className="dist-nombre">{d.categoria}<small>desde {d.minimo}</small></span>
                <span className="dist-barra"><span style={{ width: `${(d.cantidad / maximo) * 100}%` }} /></span>
                <span className="dist-valor">{d.cantidad} <small>({Math.round((d.cantidad / definitivas.length) * 100)} %)</small></span>
              </li>))}
            </ul>)}
        </section>
        <section className="tarjeta">
          <h2 className="subtitulo">Resultados por departamento</h2>
          {porDepto.length === 0 ? <p className="suave">Sin resultados validados.</p> : (
            <ul className="lista">{porDepto.map((x) => (
              <li key={x.d}>
                <div><strong>{x.d}</strong><small>{x.n === 1 ? '1 evaluación' : `${x.n} evaluaciones`} · rango {numero(x.min!)} a {numero(x.max!)}</small></div>
                <span className="promedio-depto">{numero(x.prom!)}<small> promedio</small></span>
              </li>))}
            </ul>)}
        </section>
      </div>
      <section className="tarjeta separada"><p className="conteo">{lista.length === 1 ? '1 evaluación' : `${lista.length} evaluaciones`}</p><TablaEvaluaciones lista={lista} /></section>
      <p className="suave pie-nota">Los resultados no usan permisos médicos, reposos, ausencias protegidas ni incidencias. La elegibilidad para bonos es preliminar; montos y aprobación corresponden a la fase 2F.</p>
    </>
  )
}

export function ValidacionDesempeno() {
  const { evaluaciones } = useSesion()
  return (
    <>
      <Encabezado titulo="Validación de evaluaciones" texto="Revisa las evaluaciones enviadas por los supervisores." />
      <SubnavDesempenoRRHH />
      <section className="tarjeta"><TablaEvaluaciones lista={evaluaciones.filter((e) => e.estado === 'Enviada')} /></section>
      <p className="suave pie-nota">Recursos Humanos no modifica calificaciones: valida o devuelve con observaciones, y cada envío queda guardado.</p>
    </>
  )
}

function Revisar({ ev, aprobar, cerrar }: { ev: Evaluacion; aprobar: boolean; cerrar: () => void }) {
  const { revisarEvaluacion, avisar } = useSesion()
  const usuario = useUsuario()
  const [obs, setObs] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!aprobar && obs.trim().length < 10) return setFalta('Explica qué debe revisar el evaluador (al menos 10 caracteres).')
    setFalta('')
    if (await enviar(() => revisarEvaluacion(ev.id, aprobar, obs))) { avisar(aprobar ? 'Evaluación validada.' : 'Evaluación devuelta al evaluador.'); cerrar() }
  }
  return (
    <Modal titulo={aprobar ? 'Validar evaluación' : 'Devolver evaluación'} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p>{aprobar ? `Puntuación: ${numero(ev.resultado?.puntuacion ?? 0)} (${ev.resultado?.categoria}). Las calificaciones del evaluador se conservan tal como se enviaron.` : 'El evaluador podrá corregir y reenviar. El envío actual se conserva en el historial.'}</p>
        {aprobar && ev.evaluadorId === usuario.id && <p className="nota">Tú también eres el evaluador: quedará registrado que la misma persona evaluó y validó.</p>}
        <Campo etiqueta={aprobar ? 'Observación (opcional)' : 'Observaciones para el evaluador'} error={falta}><textarea rows={3} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className={aprobar ? 'boton' : 'boton peligro'} disabled={enviando}>{aprobar ? 'Validar' : 'Devolver'}</button></div>
      </form>
    </Modal>
  )
}

export function EvaluacionRRHH() {
  const { id } = useParams()
  const { evaluaciones, empleados, cerrarEvaluacion, reasignarEvaluador, avisar } = useSesion()
  const usuario = useUsuario()
  const ciclo = useCiclo()
  const [revisar, setRevisar] = useState<boolean | null>(null)
  const { enviando, error, enviar } = useEnvio()
  const ev = evaluaciones.find((e) => e.id === id)
  const empleado = empleados.find((e) => e.id === ev?.empleadoId)
  const volver = <Link className="volver" to="/rrhh/desempeno"><ArrowLeft size={16} aria-hidden />Volver a desempeño</Link>
  if (!ev || !empleado) return <>{volver}<section className="tarjeta"><Vacio titulo="Evaluación no disponible" texto="La evaluación no existe." /></section></>
  const propia = ev.empleadoId === usuario.id
  const abierto = ciclo(ev.cicloId)?.estado === 'Abierto'
  const cambioSupervisor = !definitiva(ev) && empleado.supervisorId && empleado.supervisorId !== ev.evaluadorId

  return (
    <>
      {volver}
      <Encabezado titulo={`Evaluación de ${empleado.nombre}`} texto={`${ciclo(ev.cicloId)?.nombre} · ${ev.matriz.nombre}`}>
        <div className="botones">
          {!propia && abierto && ev.estado === 'Enviada' && <>
            <button type="button" className="boton" onClick={() => setRevisar(true)}><CircleCheck size={18} aria-hidden />Validar</button>
            <button type="button" className="boton secundario" onClick={() => setRevisar(false)}><RotateCcw size={18} aria-hidden />Devolver</button>
          </>}
          {!propia && ev.estado === 'Validada' && <button type="button" className="boton secundario" disabled={enviando} onClick={() => void enviar(() => cerrarEvaluacion(ev.id)).then((ok) => ok && avisar('Evaluación cerrada y congelada.'))}><Lock size={18} aria-hidden />Cerrar y congelar</button>}
          {cambioSupervisor && abierto && ev.estado !== 'Enviada' && <button type="button" className="boton secundario" disabled={enviando} onClick={() => void enviar(() => reasignarEvaluador(ev.id)).then((ok) => ok && avisar('Evaluador reasignado.'))}><UserCog size={18} aria-hidden />Reasignar al supervisor actual</button>}
        </div>
      </Encabezado>
      {propia && <p className="nota separada-abajo">Es tu propia evaluación: otra persona de Recursos Humanos debe validarla.</p>}
      {cambioSupervisor && <p className="nota separada-abajo">El supervisor directo de {empleado.nombre} cambió; el evaluador asignado ya no puede editar esta evaluación.</p>}
      <ErrorFormulario mensaje={error} />
      <DetalleEvaluacion evaluacion={ev} empleado={empleado} vista="gestion" />
      {revisar !== null && <Revisar ev={ev} aprobar={revisar} cerrar={() => setRevisar(null)} />}
    </>
  )
}

function NuevoCiclo({ cerrar }: { cerrar: () => void }) {
  const { guardarCiclo, avisar } = useSesion()
  const [f, setF] = useState({ nombre: '', periodicidad: 'Trimestral' as Periodicidad, inicio: hoy(), cierre: cierreSugerido(hoy(), 'Trimestral') })
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const cambiar = (c: Partial<typeof f>) => {
    const n = { ...f, ...c }
    if (c.periodicidad || c.inicio) n.cierre = cierreSugerido(n.inicio, n.periodicidad)
    setF(n)
  }
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const lista = validarCiclo(f)
    setErrores(lista)
    if (lista.length) return
    if (await enviar(() => guardarCiclo(f))) { avisar('Ciclo creado.'); cerrar() }
  }
  return (
    <Modal titulo="Nuevo ciclo de evaluación" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <Campo etiqueta="Nombre"><input maxLength={80} value={f.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} /></Campo>
        <div className="campos">
          <Campo etiqueta="Periodicidad">
            <select value={f.periodicidad} onChange={(e) => cambiar({ periodicidad: e.target.value as Periodicidad })}>{(['Mensual', 'Trimestral', 'Semestral', 'Anual'] as const).map((p) => <option key={p}>{p}</option>)}</select>
          </Campo>
          <Campo etiqueta="Inicio"><input type="date" value={f.inicio} onChange={(e) => cambiar({ inicio: e.target.value })} /></Campo>
          <Campo etiqueta="Cierre"><input type="date" value={f.cierre} onChange={(e) => setF({ ...f, cierre: e.target.value })} /></Campo>
        </div>
        <p className="nota secundaria">Responsables: evalúa el supervisor directo de cada persona y valida Recursos Humanos.</p>
        {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Crear ciclo</button></div>
      </form>
    </Modal>
  )
}

function Asignar({ ciclo, cerrar }: { ciclo: Ciclo; cerrar: () => void }) {
  const { empleados, evaluaciones, matrices, asignarEvaluaciones, avisar } = useSesion()
  const usuario = useUsuario()
  const [elegidos, setElegidos] = useState<string[]>([])
  const [matrizId, setMatrizId] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const candidatos = empleados.filter((e) => e.activo && e.id !== usuario.id)
  const ya = (id: string) => evaluaciones.some((x) => x.cicloId === ciclo.id && x.empleadoId === id)
  const disponibles = candidatos.filter((e) => !ya(e.id) && e.supervisorId)
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!elegidos.length) return setFalta('Selecciona al menos una persona.')
    setFalta('')
    if (await enviar(() => asignarEvaluaciones(ciclo.id, elegidos, matrizId || null))) { avisar(`${elegidos.length === 1 ? 'Evaluación asignada' : `${elegidos.length} evaluaciones asignadas`}.`); cerrar() }
  }
  return (
    <Modal titulo={`Asignar evaluaciones: ${ciclo.nombre}`} cerrar={cerrar} ancho>
      <form noValidate onSubmit={guardar}>
        <Campo etiqueta="Matriz">
          <select value={matrizId} onChange={(e) => setMatrizId(e.target.value)}>
            <option value="">La más específica para cada persona (recomendado)</option>
            {matrices.filter((m) => m.estado === 'Activa').map((m) => <option key={m.id} value={m.id}>{m.nombre} (versión {m.version})</option>)}
          </select>
        </Campo>
        <fieldset className="opciones">
          <legend>Personas ({elegidos.length} seleccionadas) <button type="button" className="enlace-boton" onClick={() => setElegidos(elegidos.length === disponibles.length ? [] : disponibles.map((e) => e.id))}>{elegidos.length === disponibles.length ? 'Quitar todas' : 'Seleccionar todas'}</button></legend>
          <ul className="lista seleccion">{candidatos.map((p) => {
            const m = matrizId ? matrices.find((x) => x.id === matrizId) : matrizSugerida(p, matrices)
            const motivo = ya(p.id) ? 'Ya tiene evaluación en este ciclo' : !p.supervisorId ? 'Sin supervisor directo' : ''
            return (
              <li key={p.id}>
                <label className="casilla">
                  <input type="checkbox" disabled={!!motivo} checked={elegidos.includes(p.id)} onChange={(e) => setElegidos(e.target.checked ? [...elegidos, p.id] : elegidos.filter((x) => x !== p.id))} />
                  <span><strong>{p.nombre}</strong><small>{p.cargo} · {p.departamento}</small></span>
                </label>
                <small>{motivo || `Matriz: ${m?.nombre ?? 'sin matriz activa'}`}</small>
              </li>)
          })}</ul>
        </fieldset>
        <p className="nota secundaria">Cada evaluación guarda una copia de la matriz: los cambios posteriores no alteran evaluaciones asignadas ni el historial.</p>
        {falta && <p className="error" role="alert">{falta}</p>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}><Send size={18} aria-hidden />Asignar</button></div>
      </form>
    </Modal>
  )
}

export function CiclosRRHH() {
  const { ciclos, evaluaciones, cerrarCiclo, avisar } = useSesion()
  const [nuevo, setNuevo] = useState(false)
  const [asignar, setAsignar] = useState<Ciclo | null>(null)
  const { enviando, error, enviar } = useEnvio()
  const ordenados = [...ciclos].sort((a, b) => b.inicio.localeCompare(a.inicio))
  return (
    <>
      <Encabezado titulo="Ciclos de evaluación" texto="Períodos mensuales, trimestrales, semestrales o anuales.">
        <button type="button" className="boton" onClick={() => setNuevo(true)}><CalendarPlus size={18} aria-hidden />Nuevo ciclo</button>
      </Encabezado>
      <SubnavDesempenoRRHH />
      <ErrorFormulario mensaje={error} />
      <div className="pila">{ordenados.map((c) => {
        const delCiclo = evaluaciones.filter((e) => e.cicloId === c.id)
        return (
          <section key={c.id} className="tarjeta ciclo">
            <div className="titulo-tarjeta"><h2>{c.nombre}</h2><Etiqueta valor={c.estado} /></div>
            <small>{c.periodicidad} · {formatear(c.inicio)} al {formatear(c.cierre)} · Evalúa: {c.evaluador.toLowerCase()} · Valida: {c.validador}</small>
            <ul className="conteos">{ESTADOS_EVALUACION.map((s) => <li key={s}><Etiqueta valor={s} /> {delCiclo.filter((e) => e.estado === s).length}</li>)}</ul>
            {c.estado === 'Abierto' && (
              <div className="botones">
                <button type="button" className="boton compacto" onClick={() => setAsignar(c)}><Users size={16} aria-hidden />Asignar evaluaciones</button>
                <button type="button" className="boton compacto secundario" disabled={enviando} onClick={() => void enviar(() => cerrarCiclo(c.id)).then((ok) => ok && avisar('Ciclo cerrado: sus evaluaciones quedaron congeladas.'))}><Lock size={16} aria-hidden />Cerrar ciclo</button>
              </div>)}
          </section>)
      })}</div>
      {nuevo && <NuevoCiclo cerrar={() => setNuevo(false)} />}
      {asignar && <Asignar ciclo={asignar} cerrar={() => setAsignar(null)} />}
    </>
  )
}

export function ObjetivosRRHH() {
  return <PaginaObjetivos vista="gestion" subnav={<SubnavDesempenoRRHH />} />
}
