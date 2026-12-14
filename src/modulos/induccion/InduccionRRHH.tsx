import { Award, CircleCheck, ClipboardCheck, ListChecks, Plus, RotateCcw, ShieldCheck, TimerOff, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, NavLink } from 'react-router'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Indicador, Persona, Progreso, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import {
  entregaATiempo, etiquetaAlcance, faltaConformidad, indicadoresInduccion, nombreCohorte, plantillaSugerida, resumenRuta, rutaCompleta,
} from '@/dominio/induccion'
import type { EtapaRuta, Reconocimiento, RutaInduccion, TareaRuta } from '@/tipos'
import { desdeHoy, formatear, formatearHora, hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { Revisar } from './Etapas'
import { BotonMovimiento, Carrera } from './Pista'
import { reconocimientosCon } from './reconocimientos'
import { VerArchivo } from '@/componentes/VerArchivo'

export function SubnavInduccion() {
  const { inducciones } = useSesion()
  const porValidar = inducciones.reduce((n, r) => n + resumenRuta(r, hoy()).porValidar, 0)
  return (
    <nav className="subnav" aria-label="Secciones de inducción">
      <NavLink to="/rrhh/induccion" end>Rutas</NavLink>
      <NavLink to="/rrhh/induccion/validacion" end>Validación ({porValidar})</NavLink>
      <NavLink to="/rrhh/induccion/plantillas" end>Plantillas</NavLink>
      <NavLink to="/rrhh/induccion/reconocimientos" end>Reconocimientos</NavLink>
    </nav>
  )
}

function Asignar({ cerrar }: { cerrar: () => void }) {
  const { empleados, plantillas, inducciones, asignarInduccion, avisar } = useSesion()
  const usuario = useUsuario()
  const [f, setF] = useState({ empleadoId: '', plantillaId: '', inicio: hoy() })
  const [er, setEr] = useState<Record<string, string>>({})
  const { enviando, error, enviar } = useEnvio()
  const disponibles = empleados.filter((e) => e.activo && e.id !== usuario.id && !inducciones.some((r) => r.empleadoId === e.id && !rutaCompleta(r)))

  const elegirEmpleado = (empleadoId: string) => {
    const e = empleados.find((x) => x.id === empleadoId)
    setF({ ...f, empleadoId, plantillaId: (e && plantillaSugerida(e, plantillas)?.id) ?? f.plantillaId })
  }
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const n: Record<string, string> = {}
    if (!f.empleadoId) n.empleadoId = 'Selecciona un empleado.'
    if (!f.plantillaId) n.plantillaId = 'Selecciona una plantilla.'
    if (!f.inicio || f.inicio < desdeHoy(-30) || f.inicio > desdeHoy(90)) n.inicio = 'El inicio debe estar entre hace 30 días y dentro de 90 días.'
    setEr(n)
    if (Object.keys(n).length) return
    if (await enviar(() => asignarInduccion(f))) { avisar('Inducción asignada.'); cerrar() }
  }

  return (
    <Modal titulo="Asignar inducción" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <Campo etiqueta="Empleado" error={er.empleadoId}>
          <select value={f.empleadoId} onChange={(e) => elegirEmpleado(e.target.value)}>
            <option value="">Selecciona</option>
            {disponibles.map((e) => <option key={e.id} value={e.id}>{e.nombre}, {e.cargo}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Plantilla" error={er.plantillaId}>
          <select value={f.plantillaId} onChange={(e) => setF({ ...f, plantillaId: e.target.value })}>
            <option value="">Selecciona</option>
            {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({etiquetaAlcance(p)})</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Fecha de inicio" error={er.inicio}><input type="date" min={desdeHoy(-30)} max={desdeHoy(90)} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></Campo>
        <p className="nota secundaria">Se sugiere la plantilla más específica para el cargo y el departamento. La cohorte es el mes de inicio; la ruta copia la plantilla, así que cambios posteriores no la alteran.</p>
        {disponibles.length === 0 && <p className="nota">Todas las personas activas ya tienen una inducción en curso.</p>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Asignar</button></div>
      </form>
    </Modal>
  )
}

const ESTADOS_RUTA = ['En curso', 'Vencida', 'Completada', 'Por iniciar']

/** Vista general: indicadores, carrera por cohorte y tabla con filtros. */
export function InduccionRRHH() {
  const { empleados, inducciones, reconocimientos } = useSesion()
  const [asignar, setAsignar] = useState(false)
  const [texto, setTexto] = useState('')
  const [depto, setDepto] = useState('')
  const [cohorte, setCohorte] = useState('')
  const [estado, setEstado] = useState('')
  const empleado = (id: string) => empleados.find((e) => e.id === id)
  const cohortes = [...new Set(inducciones.map((r) => r.cohorte))].sort().reverse()
  const ind = indicadoresInduccion(inducciones, hoy())

  const filtradas = inducciones.filter((r) => {
    const e = empleado(r.empleadoId)
    return e && normalizar(e.nombre).includes(normalizar(texto)) && (!depto || e.departamento === depto)
      && (!cohorte || r.cohorte === cohorte) && (!estado || resumenRuta(r, hoy()).estado === estado)
  })
  const grupos = cohortes.filter((c) => filtradas.some((r) => r.cohorte === c))

  return (
    <>
      <Encabezado titulo="Inducción" texto="Rutas de 30 días, doble validación y reconocimientos.">
        <button type="button" className="boton" onClick={() => setAsignar(true)}><Plus size={18} aria-hidden />Asignar inducción</button>
      </Encabezado>
      <SubnavInduccion />
      <section className="indicadores" aria-label="Indicadores de inducción">
        <Indicador titulo="Rutas en curso" valor={ind.enCurso} detalle={`${ind.completadas} completadas`} icono={Users} />
        <Indicador titulo="Cumplimiento de plazos" valor={`${ind.cumplimiento} %`} detalle="entregas dentro del plazo" icono={ClipboardCheck} />
        <Indicador titulo="Por validar" valor={ind.porValidar} detalle="tareas marcadas como realizadas" icono={ListChecks} />
        <Indicador titulo="Tareas vencidas" valor={ind.vencidas} detalle="sin entregar fuera de plazo" icono={TimerOff} />
        <Indicador titulo="Reconocimientos" valor={reconocimientos.filter((x) => !x.anulado).length} detalle="vigentes" icono={Award} />
      </section>
      <section className="tarjeta">
        <div className="filtros">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />
          <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={[...DEPARTAMENTOS]} valor={depto} cambiar={setDepto} />
          <select aria-label="Cohorte" value={cohorte} onChange={(e) => setCohorte(e.target.value)}>
            <option value="">Todas las cohortes</option>
            {cohortes.map((c) => <option key={c} value={c}>{nombreCohorte(c)}</option>)}
          </select>
          <Filtro nombre="Estado" todos="Todos los estados" opciones={ESTADOS_RUTA} valor={estado} cambiar={setEstado} />
        </div>
        <p className="conteo">{filtradas.length === 1 ? '1 ruta' : `${filtradas.length} rutas`}</p>
        {filtradas.length === 0 ? <Vacio titulo="Sin rutas" texto="No hay rutas que coincidan con los filtros." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Cohorte</th><th>Progreso</th><th>Seguimiento</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{filtradas.map((r) => {
              const e = empleado(r.empleadoId)!
              const s = resumenRuta(r, hoy())
              return (
                <tr key={r.id}>
                  <td data-etiqueta="Persona"><Persona nombre={e.nombre} detalle={`${e.departamento} · ${r.plantillaNombre}`} /></td>
                  <td data-etiqueta="Cohorte">{nombreCohorte(r.cohorte)}</td>
                  <td data-etiqueta="Progreso"><Progreso nombre={e.nombre} hechas={s.validadas} total={s.total} /></td>
                  <td data-etiqueta="Seguimiento">{s.estado === 'Completada' ? 'Recorrido cerrado' : `Día ${s.dia} · ${s.porValidar} por validar · ${s.vencidas} ${s.vencidas === 1 ? 'vencida' : 'vencidas'}`}</td>
                  <td data-etiqueta="Estado"><Etiqueta valor={s.estado} /></td>
                  <td data-etiqueta="Acciones"><Link className="enlace-boton" to={`/rrhh/induccion/${r.id}`}>Ver ruta</Link></td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      {grupos.map((c) => (
        <section key={c} className="tarjeta separada" aria-label={`Carrera de la cohorte ${nombreCohorte(c)}`}>
          <div className="titulo-tarjeta"><h2>Carrera · Cohorte {nombreCohorte(c)}</h2><BotonMovimiento /></div>
          <p className="suave pie-nota sin-margen">Posición según tareas con doble validación. Visible solo para Recursos Humanos.</p>
          <Carrera rutas={filtradas.filter((r) => r.cohorte === c)} empleados={empleados} hoy={hoy()} enlace={(r) => `/rrhh/induccion/${r.id}`} />
        </section>))}
      {asignar && <Asignar cerrar={() => setAsignar(false)} />}
    </>
  )
}

type Pendiente = { ruta: RutaInduccion; etapa: EtapaRuta; tarea: TareaRuta }

/** Cola de la segunda validación: todas las tareas marcadas como realizadas. */
export function ValidacionInduccion() {
  const { empleados, inducciones } = useSesion()
  const usuario = useUsuario()
  const [revisar, setRevisar] = useState<(Pendiente & { aprobar: boolean }) | null>(null)
  const cola: Pendiente[] = inducciones.flatMap((ruta) => ruta.etapas.flatMap((etapa) => etapa.tareas.filter((t) => t.estado === 'Realizada').map((tarea) => ({ ruta, etapa, tarea }))))
    .sort((a, b) => (a.tarea.entregadaEn ?? '').localeCompare(b.tarea.entregadaEn ?? ''))

  return (
    <>
      <Encabezado titulo="Validación de tareas" texto="Segunda validación: confirma el cumplimiento o solicita correcciones." />
      <SubnavInduccion />
      <section className="tarjeta">
        {cola.length === 0 ? <Vacio titulo="Sin tareas por validar" texto="Las tareas que marquen las personas aparecerán aquí." icono={CircleCheck} /> : (
          <table>
            <thead><tr><th>Persona</th><th>Tarea</th><th>Entrega</th><th>Supervisor</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{cola.map(({ ruta, etapa, tarea }) => {
              const e = empleados.find((x) => x.id === ruta.empleadoId)!
              const supervisor = empleados.find((x) => x.id === e.supervisorId)
              const falta = faltaConformidad(etapa, tarea, supervisor, usuario.id)
              const propia = ruta.empleadoId === usuario.id
              return (
                <tr key={`${ruta.id}-${tarea.id}`}>
                  <td data-etiqueta="Persona"><Link to={`/rrhh/induccion/${ruta.id}`}><Persona nombre={e.nombre} detalle={e.departamento} /></Link></td>
                  <td data-etiqueta="Tarea"><div><strong>{tarea.titulo}</strong><small>{etapa.nombre}{tarea.archivo ? ` · ${tarea.archivo.nombre}` : ''}<VerArchivo archivo={tarea.archivo} /></small></div></td>
                  <td data-etiqueta="Entrega"><div>{formatearHora(tarea.entregadaEn!)}<small>{entregaATiempo(ruta, etapa, tarea) ? 'Dentro del plazo' : 'Fuera del plazo'}</small></div></td>
                  <td data-etiqueta="Supervisor">{etapa.revisor === 'Recursos Humanos' ? <span className="suave">No requerida</span> : falta ? <Etiqueta valor="Pendiente" /> : <Etiqueta valor="Conformidad" />}</td>
                  <td data-etiqueta="Acciones">
                    {propia ? <span className="suave">Otra persona de RR. HH. debe validarla</span> : (
                      <div className="botones">
                        <button type="button" className="boton compacto" disabled={falta} title={falta ? 'Falta la conformidad del supervisor' : undefined} onClick={() => setRevisar({ ruta, etapa, tarea, aprobar: true })}><CircleCheck size={16} aria-hidden />Validar</button>
                        <button type="button" className="boton compacto secundario" onClick={() => setRevisar({ ruta, etapa, tarea, aprobar: false })}><RotateCcw size={16} aria-hidden />Corrección</button>
                      </div>)}
                  </td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      <p className="suave pie-nota"><ShieldCheck size={14} aria-hidden /> El avance solo aumenta con la validación. Las demoras de revisión no penalizan a la persona: los plazos se juzgan por la fecha de su entrega.</p>
      {revisar && <Revisar {...revisar} cerrar={() => setRevisar(null)} />}
    </>
  )
}

function Anular({ reconocimiento, cerrar }: { reconocimiento: Reconocimiento; cerrar: () => void }) {
  const { anularReconocimiento, avisar } = useSesion()
  const [motivo, setMotivo] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (motivo.trim().length < 10) return setFalta('Justifica la anulación con al menos 10 caracteres.')
    setFalta('')
    if (await enviar(() => anularReconocimiento(reconocimiento.id, motivo))) { avisar('Reconocimiento anulado.'); cerrar() }
  }
  return (
    <Modal titulo="Anular reconocimiento" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p>{reconocimiento.tipo}. La anulación queda registrada y el reconocimiento no se vuelve a otorgar automáticamente.</p>
        <Campo etiqueta="Motivo" error={falta}><textarea rows={3} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton peligro" disabled={enviando}>Anular</button></div>
      </form>
    </Modal>
  )
}

export function ReconocimientosRRHH() {
  const { empleados, reconocimientos, configuracion } = useSesion()
  const RECONOCIMIENTOS = reconocimientosCon(configuracion.induccion.maxCorrecciones)
  const [tipo, setTipo] = useState('')
  const [anular, setAnular] = useState<Reconocimiento | null>(null)
  const lista = reconocimientos.filter((x) => !tipo || x.tipo === tipo).sort((a, b) => b.fecha.localeCompare(a.fecha))
  const nombre = (id: string) => empleados.find((e) => e.id === id)?.nombre ?? 'Sin nombre'

  return (
    <>
      <Encabezado titulo="Reconocimientos de inducción" texto="Se otorgan automáticamente una sola vez, según criterios verificables." />
      <SubnavInduccion />
      <section className="indicadores" aria-label="Criterios">
        {RECONOCIMIENTOS.map(({ tipo: t, icono, criterio }) => (
          <Indicador key={t} titulo={t} valor={reconocimientos.filter((x) => x.tipo === t && !x.anulado).length} detalle={criterio} icono={icono} />))}
      </section>
      <section className="tarjeta">
        <div className="filtros"><Filtro nombre="Reconocimiento" todos="Todos los reconocimientos" opciones={RECONOCIMIENTOS.map((r) => r.tipo)} valor={tipo} cambiar={setTipo} /></div>
        {lista.length === 0 ? <Vacio titulo="Sin reconocimientos" texto="Aún no hay reconocimientos registrados." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Reconocimiento</th><th>Cohorte</th><th>Fecha</th><th>Bono</th><th>Estado</th></tr></thead>
            <tbody>{lista.map((x) => (
              <tr key={x.id}>
                <td data-etiqueta="Persona"><Persona nombre={nombre(x.empleadoId)} /></td>
                <td data-etiqueta="Reconocimiento"><div><Etiqueta valor={x.tipo} /><small>{x.detalle}</small></div></td>
                <td data-etiqueta="Cohorte">{nombreCohorte(x.cohorte)}</td>
                <td data-etiqueta="Fecha">{formatear(x.fecha.slice(0, 10))}</td>
                <td data-etiqueta="Bono"><span className="suave">{x.bono}</span></td>
                <td data-etiqueta="Estado">{x.anulado
                  ? <div><Etiqueta valor="Anulado" /><small>{x.anulado.motivo}</small></div>
                  : <div className="botones"><Etiqueta valor="Vigente" /><button type="button" className="enlace-boton" onClick={() => setAnular(x)}>Anular</button></div>}</td>
              </tr>))}
            </tbody>
          </table>)}
      </section>
      <p className="suave pie-nota">Preparado para el módulo de bonos de desempeño (fase 2F). No se calcula ningún pago.</p>
      {anular && <Anular reconocimiento={anular} cerrar={() => setAnular(null)} />}
    </>
  )
}
