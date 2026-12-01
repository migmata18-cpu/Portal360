import { ArrowLeft, CalendarClock, CalendarPlus, ClipboardCheck, Hourglass, ListTodo, Palette, Route } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Campo, Encabezado, ErrorFormulario, Etiqueta, Indicador, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { Personaje } from '@/componentes/Personaje'
import { avatarDe, COLORES, ESTILOS, NOMBRES_COLOR } from '@/componentes/personajes'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DURACION, nombreCohorte, resumenRuta } from '@/dominio/induccion'
import type { Atribuible, Empleado, Reconocimiento, RutaInduccion } from '@/tipos'
import { formatear, formatearHora, hoy } from '@/utilidades/fechas'
import { Etapas, type Vista } from './Etapas'
import { reconocimientosCon } from './reconocimientos'
import { useNombreActor } from './useNombreActor'
import { BotonMovimiento, Pista } from './Pista'

export function IndicadoresRuta({ ruta }: { ruta: RutaInduccion }) {
  const r = resumenRuta(ruta, hoy())
  return (
    <section className="indicadores" aria-label="Indicadores de la inducción">
      <Indicador titulo="Progreso" valor={`${r.progreso} %`} detalle={`${r.validadas} de ${r.total} tareas validadas`} icono={ClipboardCheck} />
      <Indicador titulo="Día del recorrido" valor={r.estado === 'Por iniciar' ? '—' : `${r.dia} de ${DURACION}`} detalle={`Inició el ${formatear(ruta.inicio)}`} icono={CalendarClock} />
      <Indicador titulo="Tiempo restante" valor={r.estado === 'Completada' ? 'Completada' : `${r.diasRestantes} días`} detalle={`Cierre: ${formatear(r.fin)}`} icono={Hourglass} />
      <Indicador titulo="Tareas pendientes" valor={r.pendientes} detalle={`${r.porValidar} por validar · ${r.vencidas} ${r.vencidas === 1 ? 'vencida' : 'vencidas'}`} icono={ListTodo} />
    </section>
  )
}

export function HistorialRuta({ ruta, empleado }: { ruta: RutaInduccion; empleado: Empleado }) {
  const nombre = useNombreActor(empleado)
  const eventos = [...ruta.historial].sort((a, b) => b.fecha.localeCompare(a.fecha))
  return (
    <section className="tarjeta">
      <h2 className="subtitulo">Historial de acciones</h2>
      {eventos.length === 0 ? <Vacio titulo="Sin acciones" texto="Las acciones de la inducción aparecerán aquí." /> : (
        <ol className="linea-tiempo historial-ruta">{eventos.map((e, i) => (
          <li key={`${e.fecha}-${i}`}><Route size={16} aria-hidden />
            <div><strong>{e.accion}</strong><small>{formatearHora(e.fecha)} · {nombre(e.actorId)}</small>{e.detalle && <p>{e.detalle}</p>}</div>
          </li>))}
        </ol>)}
    </section>
  )
}

export function Extensiones({ ruta, empleado }: { ruta: RutaInduccion; empleado: Empleado }) {
  const nombre = useNombreActor(empleado)
  if (!ruta.extensiones.length) return null
  return (
    <section className="tarjeta">
      <h2 className="subtitulo">Extensiones de plazo</h2>
      <ul className="lista">{ruta.extensiones.map((x, i) => (
        <li key={`${x.fecha}-${i}`}>
          <div><strong>+{x.dias} {x.dias === 1 ? 'día' : 'días'} · {x.atribuible}</strong><small>{x.motivo}</small><small>{formatearHora(x.fecha)} · {nombre(x.actorId)}</small></div>
        </li>))}
      </ul>
      <p className="suave pie-nota">Las extensiones desplazan todos los plazos: el retraso no se atribuye a la persona.</p>
    </section>
  )
}

/** Logros obtenidos y los que aún faltan, con su criterio. */
export function Logros({ reconocimientos }: { reconocimientos: Reconocimiento[] }) {
  const { configuracion } = useSesion()
  return (
    <section className="tarjeta">
      <h2 className="subtitulo">Reconocimientos</h2>
      <ul className="logros">{reconocimientosCon(configuracion.induccion.maxCorrecciones).map(({ tipo, icono: Icono, criterio }) => {
        const r = reconocimientos.find((x) => x.tipo === tipo && !x.anulado)
        return (
          <li key={tipo} className={r ? 'obtenido' : ''}>
            <span className="logro-icono"><Icono size={22} aria-hidden /></span>
            <div><strong>{tipo}</strong><small>{r ? `Obtenido el ${formatearHora(r.fecha)}. ${r.detalle}` : criterio}</small></div>
            <Etiqueta valor={r ? 'Obtenido' : 'Por obtener'} />
          </li>)
      })}</ul>
      <p className="suave pie-nota">Los reconocimientos se registran una sola vez en tu historial y se conectarán con los bonos de desempeño en la fase 2F. No se calcula ningún pago.</p>
    </section>
  )
}

function Extender({ ruta, cerrar }: { ruta: RutaInduccion; cerrar: () => void }) {
  const { extenderPlazo, avisar } = useSesion()
  const [f, setF] = useState({ dias: '3', atribuible: 'Recursos Humanos' as Atribuible, motivo: '' })
  const [er, setEr] = useState<Record<string, string>>({})
  const { enviando, error, enviar } = useEnvio()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const n: Record<string, string> = {}
    const dias = Number(f.dias)
    if (!Number.isInteger(dias) || dias < 1 || dias > 30) n.dias = 'Indica de 1 a 30 días.'
    if (f.motivo.trim().length < 10) n.motivo = 'Justifica la extensión con al menos 10 caracteres.'
    setEr(n)
    if (Object.keys(n).length) return
    if (await enviar(() => extenderPlazo(ruta.id, { dias, atribuible: f.atribuible, motivo: f.motivo }))) { avisar('Plazo extendido.'); cerrar() }
  }

  return (
    <Modal titulo="Extender plazo" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p className="nota">La extensión desplaza todas las fechas límite y queda registrada en el historial de auditoría.</p>
        <div className="campos">
          <Campo etiqueta="Días" error={er.dias}><input type="number" min={1} max={30} value={f.dias} onChange={(e) => setF({ ...f, dias: e.target.value })} /></Campo>
          <Campo etiqueta="Retraso atribuible a">
            <select value={f.atribuible} onChange={(e) => setF({ ...f, atribuible: e.target.value as Atribuible })}>
              {(['Recursos Humanos', 'Supervisor', 'Ausencia protegida', 'Otro'] as const).map((a) => <option key={a}>{a}</option>)}
            </select>
          </Campo>
        </div>
        <Campo etiqueta="Justificación" error={er.motivo}><textarea rows={3} maxLength={300} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
        {f.atribuible === 'Ausencia protegida' && <p className="nota secundaria">No escribas diagnósticos ni detalles médicos. El supervisor no ve esta justificación.</p>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Extender plazo</button></div>
      </form>
    </Modal>
  )
}

function ElegirPersonaje({ empleado, cerrar }: { empleado: Empleado; cerrar: () => void }) {
  const { guardarAvatar, avisar } = useSesion()
  const [avatar, setAvatar] = useState(avatarDe(empleado.id, empleado.avatar))
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (await enviar(() => guardarAvatar(avatar))) { avisar('Personaje actualizado.'); cerrar() }
  }
  return (
    <Modal titulo="Personalizar personaje" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <div className="vista-personaje"><Personaje avatar={avatar} tamano={88} titulo="Vista previa del personaje" /></div>
        <fieldset className="opciones">
          <legend>Color</legend>
          {COLORES.map((c, i) => (
            <label key={c} className="muestra-color" style={{ background: c }} title={NOMBRES_COLOR[i]}>
              <input type="radio" name="color" aria-label={NOMBRES_COLOR[i]} checked={avatar.color === i} onChange={() => setAvatar({ ...avatar, color: i })} />
            </label>))}
        </fieldset>
        <fieldset className="opciones">
          <legend>Estilo</legend>
          {ESTILOS.map((s, i) => (
            <label key={s} className="casilla"><input type="radio" name="estilo" checked={avatar.estilo === i} onChange={() => setAvatar({ ...avatar, estilo: i })} />{s}</label>))}
        </fieldset>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar</button></div>
      </form>
    </Modal>
  )
}

/** Contenido común de una ruta: pista, extensiones, etapas, logros e historial. */
function CuerpoRuta({ ruta, empleado, vista }: { ruta: RutaInduccion; empleado: Empleado; vista: Vista }) {
  const { reconocimientos } = useSesion()
  const r = resumenRuta(ruta, hoy())
  return (
    <>
      <IndicadoresRuta ruta={ruta} />
      {r.correcciones > 0 && vista === 'personal' && <p className="alerta">Recursos Humanos pidió corregir {r.correcciones === 1 ? '1 tarea' : `${r.correcciones} tareas`}. Revisa las observaciones y vuelve a entregarlas.</p>}
      {r.vencidas > 0 && vista !== 'personal' && <p className="alerta">{r.vencidas === 1 ? '1 tarea vencida' : `${r.vencidas} tareas vencidas`} sin entregar.</p>}
      <section className="tarjeta separada" aria-label="Recorrido">
        <div className="titulo-tarjeta"><h2>Recorrido de {DURACION} días</h2><BotonMovimiento /></div>
        <Pista ruta={ruta} empleado={empleado} hoy={hoy()} />
      </section>
      <div className="ruta-cuerpo separada">
        <Etapas ruta={ruta} empleado={empleado} vista={vista} />
        <aside className="pila">
          <Logros reconocimientos={reconocimientos.filter((x) => x.rutaId === ruta.id)} />
          <Extensiones ruta={ruta} empleado={empleado} />
          <HistorialRuta ruta={ruta} empleado={empleado} />
        </aside>
      </div>
    </>
  )
}

/** Portal del trabajador: su propia ruta, sin comparaciones con otras personas. */
export function MiInduccion() {
  const { inducciones } = useSesion()
  const usuario = useUsuario()
  const [personalizar, setPersonalizar] = useState(false)
  const mias = inducciones.filter((r) => r.empleadoId === usuario.id).sort((a, b) => b.inicio.localeCompare(a.inicio))
  const ruta = mias[0]

  return (
    <>
      <Encabezado titulo="Mi ruta de inducción" texto="Completa cada etapa; tu avance aumenta cuando Recursos Humanos valida tus tareas.">
        <button type="button" className="boton secundario" onClick={() => setPersonalizar(true)}><Palette size={18} aria-hidden />Personalizar personaje</button>
      </Encabezado>
      {!ruta
        ? <section className="tarjeta"><Vacio titulo="Sin ruta de inducción" texto="Recursos Humanos te asignará una ruta al incorporarte." /></section>
        : <CuerpoRuta ruta={ruta} empleado={usuario} vista="personal" />}
      {personalizar && <ElegirPersonaje empleado={usuario} cerrar={() => setPersonalizar(false)} />}
    </>
  )
}

/** Ficha de una ruta para el supervisor o RR. HH. */
export function DetalleRuta({ vista }: { vista: 'supervisor' | 'gestion' }) {
  const { id } = useParams()
  const { inducciones, empleados } = useSesion()
  const [extender, setExtender] = useState(false)
  const ruta = inducciones.find((r) => r.id === id)
  const empleado = empleados.find((e) => e.id === ruta?.empleadoId)
  const volver = vista === 'gestion' ? '/rrhh/induccion' : '/equipo/induccion'

  if (!ruta || !empleado) return (
    <section className="tarjeta"><Vacio titulo="Ruta no disponible" texto="La ruta no existe o no tienes acceso a ella." /><p className="centrado"><Link to={volver}>Volver</Link></p></section>)

  const completa = resumenRuta(ruta, hoy()).estado === 'Completada'
  return (
    <>
      <Link className="volver" to={volver}><ArrowLeft size={16} aria-hidden />Volver a inducción</Link>
      <Encabezado titulo={`Inducción de ${empleado.nombre}`} texto={`${ruta.plantillaNombre} · Cohorte ${nombreCohorte(ruta.cohorte)} · ${empleado.cargo}, ${empleado.departamento}`}>
        <div className="botones">
          <Persona nombre={empleado.nombre} detalle={empleado.cargo} />
          {vista === 'gestion' && !completa && <button type="button" className="boton secundario" onClick={() => setExtender(true)}><CalendarPlus size={18} aria-hidden />Extender plazo</button>}
        </div>
      </Encabezado>
      {vista === 'supervisor' && <p className="nota secundaria separada-abajo">Puedes aportar observaciones y tu conformidad. Los documentos personales solo los revisa Recursos Humanos.</p>}
      <CuerpoRuta ruta={ruta} empleado={empleado} vista={vista} />
      {extender && <Extender ruta={ruta} cerrar={() => setExtender(false)} />}
    </>
  )
}
