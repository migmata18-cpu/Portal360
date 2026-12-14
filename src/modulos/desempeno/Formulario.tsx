import { Calculator, Save, Send } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Campo, ErrorFormulario, Etiqueta } from '@/componentes/Basicos'
import { useSesion } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { aplicaA, calcular, cumplimientoObjetivo, ESCALA, puntosIndicador, validarEnvio } from '@/dominio/desempeno'
import { validarArchivo } from '@/dominio/documentos'
import type { Borrador, Calificacion, Empleado, Evaluacion, Indicador } from '@/tipos'
import { Escala } from './comunes'
import { numero } from './formato'
import { VerArchivo } from '@/componentes/VerArchivo'

const vacia = (i: Indicador): Calificacion => ({ indicadorId: i.id, nota: null, alcanzado: null, comentario: '' })

function CampoIndicador({ indicador: i, valor, cambiar, numeroIndicador }: { indicador: Indicador; valor: Calificacion; cambiar: (c: Calificacion) => void; numeroIndicador: number }) {
  const [texto, setTexto] = useState(valor.alcanzado === null ? '' : String(valor.alcanzado))
  const puntos = puntosIndicador(i, valor)
  return (
    <fieldset className="indicador-form">
      <legend><span>{numeroIndicador}. {i.nombre}</span><Etiqueta valor={i.tipo} /><span className="peso">{numero(i.peso)} %</span></legend>
      <dl className="detalle compacto">
        <div><dt>Objetivo</dt><dd>{i.objetivo}</dd></div>
        <div><dt>Criterio de cumplimiento</dt><dd>{i.criterio}</dd></div>
        {i.tipo === 'Cuantitativo' && <div><dt>Valor objetivo</dt><dd>{numero(i.meta ?? 0)} {i.unidad} ({i.sentido.toLowerCase()})</dd></div>}
        <div><dt>Evidencia requerida</dt><dd>{i.evidencia || 'Ninguna'} · Responsable del dato: {i.responsable}</dd></div>
      </dl>
      {i.tipo === 'Cualitativo' ? (
        <div className="niveles" role="radiogroup" aria-label={`Nivel de ${i.nombre}`}>
          {ESCALA.map((n) => (
            <label key={n.nivel} className={valor.nota === n.nivel ? 'nivel elegido' : 'nivel'} title={n.descripcion}>
              <input type="radio" aria-label={`Nivel ${n.nivel}: ${n.nombre}`} name={`nivel-${i.id}`} checked={valor.nota === n.nivel} onChange={() => cambiar({ ...valor, nota: n.nivel })} />
              <b>{n.nivel}</b><small>{n.nombre}</small>
            </label>))}
        </div>
      ) : (
        <Campo etiqueta={`Valor alcanzado (${i.unidad})`}>
          <input inputMode="decimal" value={texto} onChange={(e) => {
            setTexto(e.target.value)
            const v = Number(e.target.value.replace(',', '.'))
            cambiar({ ...valor, alcanzado: e.target.value.trim() === '' || !Number.isFinite(v) ? null : v })
          }} />
        </Campo>)}
      <p className={puntos ? 'calculo' : 'calculo suave'}><Calculator size={14} aria-hidden />{puntos ? `${puntos.regla} · aporta ${numero((puntos.puntos * i.peso) / 100)} de ${numero(i.peso)}` : 'Sin calificar'}</p>
      <Campo etiqueta={valor.nota === 1 || valor.nota === 5 ? 'Justificación (obligatoria para los niveles 1 y 5)' : 'Comentario (opcional)'}>
        <textarea rows={2} maxLength={500} value={valor.comentario} onChange={(e) => cambiar({ ...valor, comentario: e.target.value })} />
      </Campo>
      <Campo etiqueta="Evidencia (opcional)">
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e) => {
          const f = e.target.files?.[0]
          const { archivo: _anterior, ...resto } = valor
          cambiar(f ? { ...resto, archivo: { nombre: f.name, tamano: f.size, tipo: f.type, contenido: f } } : resto)
        }} />
      </Campo>
      {valor.archivo && <small>Adjunto: {valor.archivo.nombre}{validarArchivo(valor.archivo) ? ` (${validarArchivo(valor.archivo)})` : ''}<VerArchivo archivo={valor.archivo} /></small>}
    </fieldset>
  )
}

/** Formulario dinámico: se construye con la copia de la matriz guardada en la evaluación. */
export function FormularioEvaluacion({ evaluacion: ev, empleado, volver }: { evaluacion: Evaluacion; empleado: Empleado; volver: string }) {
  const { guardarEvaluacion, enviarEvaluacion, avisar, configuracion, objetivos } = useSesion()
  const navegar = useNavigate()
  const [b, setB] = useState<Borrador>(() => ({
    calificaciones: ev.matriz.indicadores.map((i) => ev.calificaciones.find((c) => c.indicadorId === i.id) ?? vacia(i)),
    fortalezas: ev.fortalezas, mejoras: ev.mejoras, observaciones: ev.observaciones,
  }))
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const { resultado, faltantes } = calcular(ev.matriz, b.calificaciones, configuracion.desempeno.categorias)
  const devolucion = ev.estado === 'Devuelta' ? [...ev.historial].reverse().find((h) => h.accion === 'Evaluación devuelta') : undefined
  const relacionados = objetivos.filter((o) => aplicaA(o, empleado))
  const cambiar = (c: Calificacion) => setB({ ...b, calificaciones: b.calificaciones.map((x) => (x.indicadorId === c.indicadorId ? c : x)) })

  const guardar = async () => {
    setErrores([])
    if (await enviar(() => guardarEvaluacion(ev.id, b))) avisar('Borrador guardado.')
  }
  const enviarRRHH = async () => {
    const lista = validarEnvio(ev.matriz, b, configuracion.desempeno.categorias)
    setErrores(lista)
    if (lista.length) return
    if (await enviar(() => enviarEvaluacion(ev.id, b))) { avisar('Evaluación enviada a Recursos Humanos.'); navegar(volver) }
  }

  return (
    <div className="formulario-evaluacion">
      {devolucion && <p className="alerta">Recursos Humanos devolvió la evaluación: {devolucion.detalle}</p>}
      <Escala />
      <div className="evaluacion-cuerpo">
        <div className="pila">
          {ev.matriz.indicadores.map((i, k) => <CampoIndicador key={i.id} indicador={i} numeroIndicador={k + 1} valor={b.calificaciones.find((c) => c.indicadorId === i.id)!} cambiar={cambiar} />)}
          <section className="tarjeta pila">
            <Campo etiqueta="Fortalezas"><textarea rows={3} maxLength={1000} value={b.fortalezas} onChange={(e) => setB({ ...b, fortalezas: e.target.value })} /></Campo>
            <Campo etiqueta="Oportunidades de mejora"><textarea rows={3} maxLength={1000} value={b.mejoras} onChange={(e) => setB({ ...b, mejoras: e.target.value })} /></Campo>
            <Campo etiqueta="Observaciones generales (opcional)"><textarea rows={2} maxLength={1000} value={b.observaciones} onChange={(e) => setB({ ...b, observaciones: e.target.value })} /></Campo>
          </section>
        </div>
        <aside className="pila resumen-evaluacion">
          <section className="tarjeta" aria-live="polite">
            <h2 className="subtitulo">Resultado calculado</h2>
            {resultado
              ? <><p className="puntuacion">{numero(resultado.puntuacion)}<small> de 100</small></p><Etiqueta valor={resultado.categoria} /></>
              : <p className="suave">Sin resultado: faltan {faltantes.length} {faltantes.length === 1 ? 'indicador' : 'indicadores'}. No se muestra un total parcial para evitar conclusiones engañosas.</p>}
            <p className="suave pie-nota">El sistema recalcula el resultado al enviar; nadie puede escribirlo a mano.</p>
          </section>
          {relacionados.length > 0 && (
            <section className="tarjeta">
              <h2 className="subtitulo">Objetivos de referencia</h2>
              <ul className="lista">{relacionados.map((o) => <li key={o.id}><div><strong>{o.titulo}</strong><small>{numero(o.alcanzado)} de {numero(o.meta)} {o.unidad}</small></div><span>{numero(cumplimientoObjetivo(o))} %</span></li>)}</ul>
            </section>)}
          <p className="nota secundaria">Esta evaluación no recibe permisos, reposos, ausencias protegidas ni incidencias: no pueden restar puntos.</p>
          {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
          <ErrorFormulario mensaje={error} />
          <div className="botones">
            <button type="button" className="boton secundario" disabled={enviando} onClick={() => void guardar()}><Save size={18} aria-hidden />Guardar borrador</button>
            <button type="button" className="boton" disabled={enviando} onClick={() => void enviarRRHH()}><Send size={18} aria-hidden />Enviar a RR. HH.</button>
          </div>
        </aside>
      </div>
    </div>
  )
}
