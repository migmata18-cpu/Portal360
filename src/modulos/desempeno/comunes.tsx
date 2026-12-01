import { Calculator, MessageSquareReply, MessageSquareText, Route } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, ErrorFormulario, Etiqueta, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { ESCALA, PUNTOS_POR_NIVEL, definitiva } from '@/dominio/desempeno'
import { useNombreActor } from '@/modulos/induccion/useNombreActor'
import type { Calificacion, CopiaMatriz, Empleado, Evaluacion, Resultado } from '@/tipos'
import { formatear, formatearHora } from '@/utilidades/fechas'
import { metaDe, numero, useCiclo, valorDe } from './formato'

export function BarraCumplimiento({ valor, etiqueta }: { valor: number; etiqueta: string }) {
  const v = Math.min(Math.max(valor, 0), 100)
  return (
    <div className="progreso">
      <div className="progreso-texto"><span>Cumplimiento</span><strong>{numero(v)} %</strong></div>
      <div className="barra" role="progressbar" aria-label={etiqueta} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${v}%` }} /></div>
    </div>
  )
}

/** Desglose del cálculo: cada indicador con su regla, sus puntos y su aporte ponderado. */
export function TablaResultado({ matriz, calificaciones, resultado }: { matriz: CopiaMatriz; calificaciones: Calificacion[]; resultado: Resultado }) {
  return (
    <section className="tarjeta" aria-labelledby="titulo-calculo">
      <div className="titulo-tarjeta"><h2 id="titulo-calculo">Resultado por indicador</h2><Etiqueta valor={resultado.categoria} /></div>
      <table>
        <thead><tr><th>Indicador</th><th>Peso</th><th>Objetivo</th><th>Resultado</th><th>Cálculo</th><th>Puntos</th><th>Aporte</th></tr></thead>
        <tbody>{matriz.indicadores.map((i) => {
          const d = resultado.detalle.find((x) => x.indicadorId === i.id)
          const c = calificaciones.find((x) => x.indicadorId === i.id)
          return (
            <tr key={i.id}>
              <td data-etiqueta="Indicador"><div><strong>{i.nombre}</strong><small>{i.tipo}</small>{c?.comentario && <small>«{c.comentario}»</small>}</div></td>
              <td data-etiqueta="Peso">{numero(i.peso)} %</td>
              <td data-etiqueta="Objetivo">{metaDe(i)}</td>
              <td data-etiqueta="Resultado">{valorDe(i, c)}</td>
              <td data-etiqueta="Cálculo"><small>{d?.regla}</small></td>
              <td data-etiqueta="Puntos">{d ? numero(d.puntos) : '—'}</td>
              <td data-etiqueta="Aporte">{d ? numero(d.aporte) : '—'}</td>
            </tr>)
        })}</tbody>
      </table>
      <p className="total-resultado"><Calculator size={18} aria-hidden /><span>Puntuación final: <strong>{numero(resultado.puntuacion)} de 100</strong> · Categoría <strong>{resultado.categoria}</strong></span></p>
      <p className="suave pie-nota">Puntos: cualitativos = nivel × {PUNTOS_POR_NIVEL}; cuantitativos = porcentaje de cumplimiento (tope 100). Aporte = puntos × peso ÷ 100. La suma de los aportes es la puntuación final.</p>
    </section>
  )
}

export function Escala() {
  return (
    <details className="tarjeta escala">
      <summary>Escala de calificación de 1 a 5</summary>
      <dl className="detalle">{ESCALA.map((n) => <div key={n.nivel}><dt>Nivel {n.nivel}: {n.nombre}</dt><dd>{n.descripcion} ({n.nivel * PUNTOS_POR_NIVEL} puntos)</dd></div>)}</dl>
    </details>
  )
}

function Observar({ evaluacion, cerrar }: { evaluacion: Evaluacion; cerrar: () => void }) {
  const { observarEvaluacion, avisar } = useSesion()
  const [texto, setTexto] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (texto.trim().length < 10) return setFalta('Escribe al menos 10 caracteres.')
    setFalta('')
    if (await enviar(() => observarEvaluacion(evaluacion.id, texto))) { avisar('Observación enviada a Recursos Humanos.'); cerrar() }
  }
  return (
    <Modal titulo="Presentar una observación" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p className="nota secundaria">Tu observación queda registrada junto a la evaluación. Recursos Humanos la revisará y te responderá; las calificaciones no cambian automáticamente.</p>
        <Campo etiqueta="Observación" error={falta}><textarea rows={4} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Enviar observación</button></div>
      </form>
    </Modal>
  )
}

function Responder({ evaluacion, indice, cerrar }: { evaluacion: Evaluacion; indice: number; cerrar: () => void }) {
  const { responderObservacion, avisar } = useSesion()
  const [texto, setTexto] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (texto.trim().length < 5) return setFalta('Escribe una respuesta de al menos 5 caracteres.')
    setFalta('')
    if (await enviar(() => responderObservacion(evaluacion.id, indice, texto))) { avisar('Respuesta registrada.'); cerrar() }
  }
  return (
    <Modal titulo="Responder observación" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <blockquote className="cita">{evaluacion.observacionesTrabajador[indice].texto}</blockquote>
        <Campo etiqueta="Respuesta" error={falta}><textarea rows={3} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Responder</button></div>
      </form>
    </Modal>
  )
}

/** Vista completa de una evaluación. El contenido depende de lo que la persona puede ver. */
export function DetalleEvaluacion({ evaluacion: ev, empleado, vista }: { evaluacion: Evaluacion; empleado: Empleado; vista: 'personal' | 'supervisor' | 'gestion' }) {
  const usuario = useUsuario()
  const ciclo = useCiclo()(ev.cicloId)
  const nombre = useNombreActor(empleado)
  const [observar, setObservar] = useState(false)
  const [responder, setResponder] = useState<number | null>(null)
  const visible = vista !== 'personal' || definitiva(ev)
  const eventos = [...ev.historial].sort((a, b) => b.fecha.localeCompare(a.fecha))

  return (
    <>
      <section className="tarjeta">
        <dl className="detalle">
          <div><dt>Persona evaluada</dt><dd><Persona nombre={empleado.nombre} detalle={`${empleado.cargo} · ${empleado.departamento}`} /></dd></div>
          <div><dt>Ciclo</dt><dd>{ciclo ? `${ciclo.nombre} (${ciclo.periodicidad.toLowerCase()}, ${formatear(ciclo.inicio)} al ${formatear(ciclo.cierre)})` : '—'}</dd></div>
          <div><dt>Matriz aplicada</dt><dd>{ev.matriz.nombre}, versión {ev.matriz.version} (copia congelada al asignar)</dd></div>
          <div><dt>Estado</dt><dd><Etiqueta valor={ev.estado} /></dd></div>
          <div><dt>Evaluó</dt><dd>{nombre(ev.evaluadorId)}{ev.envios.at(-1) && `, enviada el ${formatearHora(ev.envios.at(-1)!.fecha)}`}</dd></div>
          <div><dt>Validó</dt><dd>{ev.validadaPor ? `${nombre(ev.validadaPor)}, el ${formatearHora(ev.validadaEn!)}` : 'Pendiente'}{ev.validadaPor && ev.validadaPor === ev.evaluadorId && <small>La misma persona evaluó y validó.</small>}</dd></div>
          {ev.cerradaEn && <div><dt>Cerrada</dt><dd>{formatearHora(ev.cerradaEn)}: resultado definitivo y congelado.</dd></div>}
        </dl>
      </section>

      {!visible && <section className="tarjeta separada"><Vacio titulo="Evaluación en proceso" texto="Verás tu resultado, por indicador, cuando Recursos Humanos valide la evaluación." /></section>}

      {visible && ev.resultado && <div className="separada"><TablaResultado matriz={ev.matriz} calificaciones={ev.envios.at(-1)?.calificaciones ?? ev.calificaciones} resultado={ev.resultado} /></div>}
      {visible && !ev.resultado && vista !== 'personal' && <p className="nota separada">Aún no hay resultado: se calcula cuando el evaluador envía la evaluación completa.</p>}

      {visible && (ev.fortalezas || ev.mejoras || ev.observaciones) && (
        <div className="dos-columnas separada">
          <section className="tarjeta"><h2 className="subtitulo">Fortalezas</h2><p>{ev.fortalezas || '—'}</p></section>
          <section className="tarjeta"><h2 className="subtitulo">Oportunidades de mejora</h2><p>{ev.mejoras || '—'}</p>{ev.observaciones && <><h2 className="subtitulo separada">Observaciones</h2><p>{ev.observaciones}</p></>}</section>
        </div>)}

      <div className="dos-columnas separada">
        <section className="tarjeta">
          <div className="titulo-tarjeta">
            <h2 className="subtitulo">Observaciones de la persona evaluada</h2>
            {vista === 'personal' && ev.empleadoId === usuario.id && definitiva(ev) && <button type="button" className="boton compacto secundario" onClick={() => setObservar(true)}><MessageSquareText size={16} aria-hidden />Presentar observación</button>}
          </div>
          {ev.observacionesTrabajador.length === 0 ? <p className="suave">Sin observaciones.</p> : (
            <ul className="lista">{ev.observacionesTrabajador.map((o, i) => (
              <li key={o.fecha}>
                <div>
                  <small>{formatearHora(o.fecha)}</small><p>{o.texto}</p>
                  {o.respuesta && <p className="respuesta"><MessageSquareReply size={14} aria-hidden /> {nombre(o.respuesta.actorId)}: {o.respuesta.texto}</p>}
                </div>
                {vista === 'gestion' && !o.respuesta && ev.empleadoId !== usuario.id && <button type="button" className="enlace-boton" onClick={() => setResponder(i)}>Responder</button>}
              </li>))}
            </ul>)}
        </section>
        <section className="tarjeta">
          <h2 className="subtitulo">Historial de la evaluación</h2>
          {vista !== 'personal' && ev.envios.length > 1 && (
            <p className="nota secundaria">Envíos: {ev.envios.map((e, i) => `${i + 1}.º ${formatear(e.fecha.slice(0, 10))}: ${numero(e.resultado.puntuacion)} puntos`).join(' · ')}. Las versiones anteriores se conservan.</p>)}
          <ol className="linea-tiempo">{eventos.map((e, i) => (
            <li key={`${e.fecha}-${i}`}><Route size={16} aria-hidden /><div><strong>{e.accion}</strong><small>{formatearHora(e.fecha)} · {nombre(e.actorId)}</small>{e.detalle && <p>{e.detalle}</p>}</div></li>))}
          </ol>
        </section>
      </div>
      {observar && <Observar evaluacion={ev} cerrar={() => setObservar(false)} />}
      {responder !== null && <Responder evaluacion={ev} indice={responder} cerrar={() => setResponder(null)} />}
    </>
  )
}
