import { CircleCheck, FileText, Lock, MessageSquarePlus, Paperclip, RotateCcw, Send, ShieldCheck, UserCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, ErrorFormulario, Etiqueta } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { validarArchivo } from '@/dominio/documentos'
import { entregaATiempo, estadoEtapa, faltaConformidad, limiteEtapa, tareaVencida } from '@/dominio/induccion'
import type { Archivo, Empleado, EtapaRuta, RutaInduccion, TareaRuta } from '@/tipos'
import { formatear, formatearHora, hoy } from '@/utilidades/fechas'
import { tamanoLegible } from '@/utilidades/texto'
import { useNombreActor } from './useNombreActor'
import { VerArchivo } from '@/componentes/VerArchivo'

export type Vista = 'personal' | 'supervisor' | 'gestion'

function SelectorArchivo({ etiqueta, error, cambiar }: { etiqueta: string; error?: string; cambiar: (a: Archivo | null) => void }) {
  return (
    <Campo etiqueta={etiqueta} error={error}>
      <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        onChange={(e) => { const f = e.target.files?.[0]; cambiar(f ? { nombre: f.name, tamano: f.size, tipo: f.type, contenido: f } : null) }} />
    </Campo>
  )
}

const AVISO_SIMULADO = 'Demostración: el archivo no se sube a ningún servidor; solo se registran su nombre, tipo y tamaño.'

function Entregar({ ruta, etapa, tarea, cerrar }: { ruta: RutaInduccion; etapa: EtapaRuta; tarea: TareaRuta; cerrar: () => void }) {
  const { entregarTarea, avisar } = useSesion()
  const [nota, setNota] = useState('')
  const [archivo, setArchivo] = useState<Archivo | null>(null)
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const limite = limiteEtapa(ruta, etapa)

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const problema = tarea.evidencia && !archivo ? 'Adjunta la evidencia solicitada.' : archivo ? validarArchivo(archivo) : undefined
    setFalta(problema ?? '')
    if (problema) return
    if (await enviar(() => entregarTarea(ruta.id, tarea.id, { nota, archivo }))) {
      avisar('Tarea enviada a Recursos Humanos para su validación.')
      cerrar()
    }
  }

  return (
    <Modal titulo={tarea.estado === 'Corrección' ? 'Entregar corrección' : 'Marcar como realizada'} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{tarea.titulo}</strong></p>
        {tarea.estado === 'Corrección' && tarea.observacion && <p className="alerta">Corrección solicitada: {tarea.observacion}</p>}
        <p className={hoy() > limite ? 'alerta' : 'nota'}>{hoy() > limite ? `El plazo de la etapa venció el ${formatear(limite)}. Aún puedes entregarla.` : `Plazo de la etapa: ${formatear(limite)}.`}</p>
        {tarea.evidencia && <SelectorArchivo etiqueta={`Evidencia: ${tarea.evidencia} (PDF, JPG o PNG, máximo 5 MB)`} error={falta} cambiar={setArchivo} />}
        {archivo && <p className="suave"><Paperclip size={16} aria-hidden /> {archivo.nombre}, {tamanoLegible(archivo.tamano)}</p>}
        <Campo etiqueta="Nota para Recursos Humanos (opcional)"><textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
        {tarea.evidencia && <p className="nota secundaria">{AVISO_SIMULADO}</p>}
        <p className="nota secundaria">Tu avance aumentará cuando Recursos Humanos valide la tarea.</p>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}><Send size={18} aria-hidden />Enviar</button></div>
      </form>
    </Modal>
  )
}

export function Revisar({ ruta, etapa, tarea, aprobar, cerrar }: { ruta: RutaInduccion; etapa: EtapaRuta; tarea: TareaRuta; aprobar: boolean; cerrar: () => void }) {
  const { revisarTarea, avisar } = useSesion()
  const [observacion, setObservacion] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const titulo = aprobar ? 'Validar tarea' : 'Solicitar corrección'

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!aprobar && observacion.trim().length < 5) return setFalta('Explica qué debe corregir la persona.')
    setFalta('')
    if (await enviar(() => revisarTarea(ruta.id, tarea.id, aprobar, observacion))) {
      avisar(aprobar ? 'Tarea validada.' : 'Corrección solicitada.')
      cerrar()
    }
  }

  return (
    <Modal titulo={titulo} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{tarea.titulo}</strong> ({etapa.nombre})</p>
        <div>
          <h3 className="subtitulo">Criterios de cumplimiento</h3>
          <ul className="criterios">{etapa.criterios.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
        {tarea.archivo && <p className="suave"><Paperclip size={16} aria-hidden /> {tarea.archivo.nombre}, {tamanoLegible(tarea.archivo.tamano)}<VerArchivo archivo={tarea.archivo} /></p>}
        {tarea.entregadaEn && !entregaATiempo(ruta, etapa, tarea) && <p className="nota">Entregada después del plazo de la etapa.</p>}
        <Campo etiqueta={aprobar ? 'Observación (opcional)' : 'Qué debe corregir'} error={falta}>
          <textarea rows={3} maxLength={300} value={observacion} onChange={(e) => setObservacion(e.target.value)} />
        </Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className={aprobar ? 'boton' : 'boton peligro'} disabled={enviando}>{titulo}</button></div>
      </form>
    </Modal>
  )
}

function Observar({ ruta, etapa, tarea, cerrar }: { ruta: RutaInduccion; etapa: EtapaRuta; tarea: TareaRuta; cerrar: () => void }) {
  const { observarTarea, avisar } = useSesion()
  const [texto, setTexto] = useState('')
  const [conformidad, setConformidad] = useState(false)
  const [archivo, setArchivo] = useState<Archivo | null>(null)
  const [er, setEr] = useState<Record<string, string>>({})
  const { enviando, error, enviar } = useEnvio()
  const pideConformidad = etapa.revisor === 'Supervisor y RR. HH.' && tarea.estado !== 'Validada'

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const n: Record<string, string> = {}
    if (texto.trim().length < 5) n.texto = 'Escribe una observación de al menos 5 caracteres.'
    const problema = archivo && validarArchivo(archivo)
    if (problema) n.archivo = problema
    setEr(n)
    if (Object.keys(n).length) return
    if (await enviar(() => observarTarea(ruta.id, tarea.id, { texto, conformidad: pideConformidad && conformidad, archivo }))) {
      avisar(conformidad ? 'Conformidad registrada.' : 'Observación registrada.')
      cerrar()
    }
  }

  return (
    <Modal titulo="Observación del supervisor" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{tarea.titulo}</strong> ({etapa.nombre})</p>
        <Campo etiqueta="Observación" error={er.texto}><textarea rows={3} maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
        {pideConformidad && (
          <label className="casilla"><input type="checkbox" checked={conformidad} onChange={(e) => setConformidad(e.target.checked)} />Confirmo que la tarea se cumplió</label>)}
        <SelectorArchivo etiqueta="Evidencia del supervisor (opcional)" error={er.archivo} cambiar={setArchivo} />
        <p className="nota secundaria">{AVISO_SIMULADO} Recursos Humanos valida la tarea; tu observación la acompaña.</p>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Registrar</button></div>
      </form>
    </Modal>
  )
}

type Dialogo = { tipo: 'entregar' | 'validar' | 'rechazar' | 'observar'; etapa: EtapaRuta; tarea: TareaRuta } | null

const ESTADO_VISIBLE: Record<TareaRuta['estado'], string> = { Pendiente: 'Pendiente', Realizada: 'Por validar', Validada: 'Validada', Corrección: 'Corrección' }

function Tarea({ ruta, etapa, tarea, empleado, vista, abrir }: { ruta: RutaInduccion; etapa: EtapaRuta; tarea: TareaRuta; empleado: Empleado; vista: Vista; abrir: (d: Dialogo) => void }) {
  const { empleados } = useSesion()
  const usuario = useUsuario()
  const nombre = useNombreActor(empleado)
  const vencida = tareaVencida(ruta, etapa, tarea, hoy())
  const supervisor = empleados.find((e) => e.id === empleado.supervisorId)
  const esperaConformidad = vista === 'gestion' && tarea.estado === 'Realizada' && faltaConformidad(etapa, tarea, supervisor, usuario.id)
  const oculto = vista === 'supervisor' && tarea.restringida

  return (
    <li className="tarea">
      <div className="tarea-cabeza">
        <div>
          <strong>{tarea.titulo}</strong>
          <small>{tarea.descripcion}</small>
          <small className="tarea-evidencia">
            {tarea.restringida ? <Lock size={13} aria-hidden /> : <FileText size={13} aria-hidden />}
            {tarea.evidencia ? `Evidencia requerida: ${tarea.evidencia}` : 'Sin evidencia documental'}
            {tarea.restringida && ' (documento personal, solo RR. HH.)'}
          </small>
        </div>
        <div className="botones">
          {vencida && <Etiqueta valor="Vencida" />}
          <Etiqueta valor={ESTADO_VISIBLE[tarea.estado]} />
        </div>
      </div>

      {(tarea.entregadaEn || tarea.observacion || tarea.observaciones.length > 0) && (
        <ul className="tarea-detalle">
          {tarea.entregadaEn && (
            <li><Send size={14} aria-hidden />Entregada el {formatearHora(tarea.entregadaEn)}{!entregaATiempo(ruta, etapa, tarea) && ', fuera del plazo'}
              {tarea.archivo && !oculto && <> · <Paperclip size={13} aria-hidden /> {tarea.archivo.nombre}<VerArchivo archivo={tarea.archivo} /></>}
              {oculto && tarea.evidencia && <> · <Lock size={13} aria-hidden /> Documento reservado a RR. HH.</>}
            </li>)}
          {tarea.nota && !oculto && <li className="suave">Nota: {tarea.nota}</li>}
          {tarea.observacion && (
            <li className={tarea.estado === 'Corrección' ? 'tarea-correccion' : ''}>
              {tarea.estado === 'Corrección' ? <RotateCcw size={14} aria-hidden /> : <ShieldCheck size={14} aria-hidden />}
              {tarea.estado === 'Corrección' ? 'Corrección solicitada por Recursos Humanos' : 'Recursos Humanos'}: {tarea.observacion}
            </li>)}
          {tarea.estado === 'Validada' && tarea.validadaEn && <li><CircleCheck size={14} aria-hidden />Validada por {nombre(tarea.validadaPor ?? '')} el {formatearHora(tarea.validadaEn)}</li>}
          {tarea.observaciones.map((o, i) => (
            <li key={`${o.fecha}-${i}`}><UserCheck size={14} aria-hidden />
              <span>{nombre(o.actorId) === 'Tu supervisor' ? 'Tu supervisor' : `${nombre(o.actorId)} (supervisor)`}{o.conformidad && <> · <Etiqueta valor="Conformidad" /></>}: {o.texto}{o.archivo && <> · <Paperclip size={13} aria-hidden /> {o.archivo.nombre}<VerArchivo archivo={o.archivo} /></>}</span>
            </li>))}
        </ul>)}

      {esperaConformidad && <p className="nota">Esperando la conformidad del supervisor ({supervisor?.nombre}) antes de validar.</p>}
      <div className="botones">
        {vista === 'personal' && (tarea.estado === 'Pendiente' || tarea.estado === 'Corrección') && (
          <button type="button" className="boton compacto" disabled={hoy() < ruta.inicio} onClick={() => abrir({ tipo: 'entregar', etapa, tarea })}>
            <Send size={16} aria-hidden />{tarea.estado === 'Corrección' ? 'Entregar corrección' : 'Marcar como realizada'}
          </button>)}
        {vista === 'gestion' && tarea.estado === 'Realizada' && <>
          <button type="button" className="boton compacto" disabled={esperaConformidad} onClick={() => abrir({ tipo: 'validar', etapa, tarea })}><CircleCheck size={16} aria-hidden />Validar</button>
          <button type="button" className="boton compacto secundario" onClick={() => abrir({ tipo: 'rechazar', etapa, tarea })}><RotateCcw size={16} aria-hidden />Solicitar corrección</button>
        </>}
        {vista === 'supervisor' && (
          <button type="button" className="boton compacto secundario" onClick={() => abrir({ tipo: 'observar', etapa, tarea })}><MessageSquarePlus size={16} aria-hidden />Agregar observación</button>)}
      </div>
    </li>
  )
}

/** Etapas con su explicación, criterios, plazos, responsables, tareas y acciones según quién mira. */
export function Etapas({ ruta, empleado, vista }: { ruta: RutaInduccion; empleado: Empleado; vista: Vista }) {
  const [dialogo, setDialogo] = useState<Dialogo>(null)
  const cerrar = () => setDialogo(null)
  const actual = ruta.etapas.find((e) => !e.tareas.every((t) => t.estado === 'Validada'))

  return (
    <div className="pila">
      {ruta.etapas.map((etapa, i) => {
        const estado = estadoEtapa(ruta, etapa, hoy())
        const validadas = etapa.tareas.filter((t) => t.estado === 'Validada').length
        return (
          <section key={etapa.id} id={`etapa-${etapa.id}`} className={`tarjeta etapa${etapa === actual ? ' etapa-actual' : ''}`} aria-labelledby={`titulo-${etapa.id}`}>
            <header className="etapa-cabeza">
              <span className={`etapa-numero ${estado === 'Completada' ? 'hecha' : estado === 'Vencida' ? 'vencida' : ''}`} aria-hidden>{estado === 'Completada' ? <CircleCheck size={20} /> : i + 1}</span>
              <div>
                <small>Etapa {i + 1} · Día {etapa.dia}</small>
                <h2 id={`titulo-${etapa.id}`}>{etapa.nombre}</h2>
              </div>
              <Etiqueta valor={estado} />
            </header>
            <p className="etapa-objetivo"><strong>Objetivo:</strong> {etapa.objetivo}</p>
            <dl className="etapa-datos">
              <div><dt>Fecha límite</dt><dd>{formatear(limiteEtapa(ruta, etapa))}</dd></div>
              <div><dt>Revisión</dt><dd>{etapa.revisor}</dd></div>
              <div><dt>Tareas validadas</dt><dd>{validadas} de {etapa.tareas.length}</dd></div>
            </dl>
            <details open={etapa === actual}>
              <summary>Explicación, instrucciones y criterios</summary>
              <div className="etapa-texto">
                <p>{etapa.explicacion}</p>
                <h3 className="subtitulo">Cómo completarla</h3>
                <p>{etapa.instrucciones}</p>
                <h3 className="subtitulo">Criterios de cumplimiento</h3>
                <ul className="criterios">{etapa.criterios.map((c) => <li key={c}>{c}</li>)}</ul>
              </div>
            </details>
            <ul className="tareas-ruta">{etapa.tareas.map((t) => <Tarea key={t.id} ruta={ruta} etapa={etapa} tarea={t} empleado={empleado} vista={vista} abrir={setDialogo} />)}</ul>
          </section>)
      })}
      {dialogo?.tipo === 'entregar' && <Entregar ruta={ruta} etapa={dialogo.etapa} tarea={dialogo.tarea} cerrar={cerrar} />}
      {(dialogo?.tipo === 'validar' || dialogo?.tipo === 'rechazar') && <Revisar ruta={ruta} etapa={dialogo.etapa} tarea={dialogo.tarea} aprobar={dialogo.tipo === 'validar'} cerrar={cerrar} />}
      {dialogo?.tipo === 'observar' && <Observar ruta={ruta} etapa={dialogo.etapa} tarea={dialogo.tarea} cerrar={cerrar} />}
    </div>
  )
}
