import { Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, ErrorFormulario } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { TIPOS_PERMISO } from '@/datos/catalogos'
import { analizarSolicitud, type Contexto } from '@/dominio/asistente'
import { configDe } from '@/dominio/configuracion'
import type { DatosSolicitud, Errores } from '@/dominio/solicitudes'
import type { Periodo, Solicitud, TipoPermiso } from '@/tipos'
import { hoy, sumarDias } from '@/utilidades/fechas'
import { calcularVacaciones } from '@/dominio/vacaciones'
import { AvisoReferencial, EstimacionBreve } from '@/modulos/vacaciones/comunes'
import { useFicha } from '@/modulos/vacaciones/formato'
import { PanelAnalisis } from './PanelAnalisis'

function useContexto(): Contexto {
  const { solicitudes, ausencias, plantilla, configuracion } = useSesion()
  const usuario = useUsuario()
  return { empleado: usuario, propias: solicitudes.filter((s) => s.empleadoId === usuario.id), ausencias, plantilla, config: configuracion }
}

const listas = (d: { desde: string; hasta: string }) => !!d.desde && !!d.hasta && d.desde <= d.hasta


export function AsistentePermiso({ cerrar }: { cerrar: () => void }) {
  const { crearSolicitud, avisar, configuracion } = useSesion()
  const ctx = useContexto()
  const [f, setF] = useState<DatosSolicitud>({ tipo: 'Permiso personal', desde: '', hasta: '', motivo: '', urgente: false })
  // Tras el primer intento de envío, los errores se recalculan mientras se escribe.
  const [intentado, setIntentado] = useState(false)
  const { enviando, error, enviar } = useEnvio()
  const cfg = configDe(f.tipo, configuracion)
  const analisis = listas(f) ? analizarSolicitud(f, ctx) : null
  const errores: Errores<DatosSolicitud> = intentado ? analizarSolicitud(f, ctx).errores : {}
  const minimo = sumarDias(hoy(), -(cfg?.retroactivoDias ?? 0))

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setIntentado(true)
    if (Object.keys(analizarSolicitud(f, ctx).errores).length) return
    if (await enviar(() => crearSolicitud(f))) { avisar('Permiso enviado a Recursos Humanos.'); cerrar() }
  }

  return (
    <Modal titulo="Asistente de permisos" cerrar={cerrar} ancho>
      <form noValidate onSubmit={guardar} className="asistente">
        <div className="asistente-campos">
          <Campo etiqueta="Tipo de permiso">
            <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoPermiso })}>{TIPOS_PERMISO.map((t) => <option key={t}>{t}</option>)}</select>
          </Campo>
          {cfg?.requiereSoporte && <p className="nota">Requiere: {cfg.documento}. Podrás cargarlo cuando se apruebe, hasta {cfg.plazoDias} días después de terminar el permiso.</p>}
          {cfg?.protegido && <p className="nota">Permiso protegido: admite hasta {cfg.retroactivoDias} días hacia atrás y la cobertura no lo bloquea.</p>}
          <div className="campos">
            <Campo etiqueta="Desde" error={errores.desde}><input type="date" min={minimo} value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></Campo>
            <Campo etiqueta="Hasta" error={errores.hasta}><input type="date" min={f.desde || minimo} value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
          </div>
          <Campo etiqueta="Motivo" error={errores.motivo}><textarea rows={3} maxLength={300} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
          {f.tipo === 'Permiso médico' && <p className="suave">No escribas diagnósticos: basta con indicar que es una consulta o reposo médico.</p>}
          <label className="casilla"><input type="checkbox" checked={f.urgente} onChange={(e) => setF({ ...f, urgente: e.target.checked })} />Es urgente</label>
        </div>
        <PanelAnalisis analisis={analisis} usar={(desde, hasta) => setF({ ...f, desde, hasta })} />
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Enviar permiso</button></div>
      </form>
    </Modal>
  )
}

export function AsistenteVacaciones({ cerrar }: { cerrar: () => void }) {
  const { planificarVacaciones, avisar, configuracion, tasas } = useSesion()
  const usuario = useUsuario()
  const ficha = useFicha(usuario)
  const ctx = useContexto()
  const [modalidad, setModalidad] = useState<'continua' | 'periodos'>('continua')
  const [periodos, setPeriodos] = useState<Periodo[]>([{ desde: '', hasta: '' }])
  const [motivo, setMotivo] = useState('')
  const [intentado, setIntentado] = useState(false)
  const { enviando, error, enviar } = useEnvio()
  const activos = modalidad === 'continua' ? periodos.slice(0, 1) : periodos

  // Cada período se analiza contando los anteriores como pendientes.
  const analisis = activos.map((p, i) => {
    if (!listas(p)) return null
    const previos: Solicitud[] = activos.slice(0, i).filter(listas).map((q, j) => ({
      id: `p${j}`, empleadoId: ctx.empleado.id, tipo: 'Vacaciones', estado: 'Pendiente', motivo, creada: hoy(), urgente: false, historial: [], ...q,
    }))
    return analizarSolicitud({ tipo: 'Vacaciones', ...p, motivo, urgente: false }, { ...ctx, propias: [...ctx.propias, ...previos] })
  })
  // Estimación referencial por tramo: el bono vacacional solo acompaña al primero.
  const estimaciones = activos.map((p, i) => (analisis[i] && ficha && analisis[i]!.dias > 0 ? calcularVacaciones(
    { periodo: ficha.periodo, inicio: p.desde, dias: analisis[i]!.dias, incluyeBono: i === 0 },
    { empleado: usuario, compensacion: ficha.compensacion, parametros: configuracion.vacaciones, calendario: ficha.cal, tasas, hoy: hoy(), bonoYaIncluido: false },
  ) : null))
  const cambiar = (i: number, p: Partial<Periodo>) => setPeriodos(periodos.map((x, j) => (j === i ? { ...x, ...p } : x)))

  const errorPeriodo = analisis.findIndex((a, i) => !a || Object.keys(a.errores).length > 0 || !listas(activos[i]))
  const falta = !intentado ? ''
    : errorPeriodo >= 0
      ? `Período ${errorPeriodo + 1}: ${analisis[errorPeriodo] ? Object.values(analisis[errorPeriodo]!.errores)[0] ?? 'revisa las fechas.' : 'indica las fechas.'}`
      : motivo.trim().length < 10 ? 'Describe el motivo con al menos 10 caracteres.' : ''

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setIntentado(true)
    if (errorPeriodo >= 0 || motivo.trim().length < 10) return
    if (await enviar(() => planificarVacaciones(activos, motivo))) {
      avisar(activos.length > 1 ? 'Plan de vacaciones enviado.' : 'Vacaciones enviadas a Recursos Humanos.')
      cerrar()
    }
  }

  return (
    <Modal titulo="Planificar vacaciones" cerrar={cerrar} ancho>
      <form noValidate onSubmit={guardar} className="asistente">
        <div className="asistente-campos">
          <fieldset className="opciones">
            <legend>Modalidad</legend>
            <label className="casilla"><input type="radio" name="modalidad" checked={modalidad === 'continua'} onChange={() => setModalidad('continua')} />Continua</label>
            <label className="casilla"><input type="radio" name="modalidad" checked={modalidad === 'periodos'} onChange={() => setModalidad('periodos')} />Por períodos</label>
          </fieldset>
          {modalidad === 'periodos' && <p className="nota">Disfrutar en varios tramos durante la relación laboral está pendiente de validación jurídica (arts. 197 y 200) y requiere la aprobación de RR. HH. No es la «fracción» del art. 196, que solo aplica al terminar la relación.</p>}
          {activos.map((p, i) => (
            <div className="periodo" key={i}>
              <div className="campos">
                <Campo etiqueta={modalidad === 'periodos' ? `Período ${i + 1}: desde` : 'Desde'}><input type="date" min={hoy()} value={p.desde} onChange={(e) => cambiar(i, { desde: e.target.value })} /></Campo>
                <Campo etiqueta="Hasta"><input type="date" min={p.desde || hoy()} value={p.hasta} onChange={(e) => cambiar(i, { hasta: e.target.value })} /></Campo>
              </div>
              {modalidad === 'periodos' && periodos.length > 1 && (
                <button type="button" className="enlace-boton" onClick={() => setPeriodos(periodos.filter((_, j) => j !== i))}><Trash2 size={16} aria-hidden />Quitar período {i + 1}</button>)}
            </div>))}
          {modalidad === 'periodos' && periodos.length < 3 && (
            <button type="button" className="enlace-boton" onClick={() => setPeriodos([...periodos, { desde: '', hasta: '' }])}><Plus size={16} aria-hidden />Agregar período</button>)}
          <Campo etiqueta="Motivo o comentario"><textarea rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
          <AvisoReferencial />
        </div>
        <div className="analisis-lista">{activos.map((_, i) => (
          <div key={i}>
            {activos.length > 1 && <h3 className="subtitulo">Período {i + 1}</h3>}
            <PanelAnalisis analisis={analisis[i]} usar={(desde, hasta) => cambiar(i, { desde, hasta })} />
            {estimaciones[i] && <EstimacionBreve calculo={estimaciones[i]!} tramo={activos.length > 1 ? i + 1 : 0} />}
          </div>))}
        </div>
        <ErrorFormulario mensaje={falta || error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Enviar vacaciones</button></div>
      </form>
    </Modal>
  )
}
