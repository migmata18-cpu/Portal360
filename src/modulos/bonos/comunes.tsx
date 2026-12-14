import { Calculator, CircleAlert, Info } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, ErrorFormulario, Etiqueta } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { validarArchivo } from '@/dominio/documentos'
import { equipoDe, esGestor } from '@/dominio/permisos'
import type { Archivo, Calculo, Distincion, Moneda, Tasa } from '@/tipos'
import { desdeHoy, formatear, hoy } from '@/utilidades/fechas'
import { bs, porc, usd, type Relativo } from './formato'

export function AvisoIncentivos() {
  return (
    <p className="nota secundaria aviso-incentivos"><Info size={16} aria-hidden />
      <span>Información de referencia: no es una cuenta ni un saldo disponible. Los pagos se hacen por nómina, fuera de Portal360. Estos incentivos son distintos del bono vacacional y de las demás obligaciones laborales, y la conversión a bolívares no es una liquidación salarial validada legalmente.</span>
    </p>
  )
}

/** Desglose completo: variables ponderadas, condiciones obligatorias, fórmula y montos. */
export function Desglose({ calculo, moneda, tasa, montoMaximo }: { calculo: Calculo; moneda: Moneda; tasa: Tasa | null; montoMaximo?: number }) {
  return (
    <div className="desglose">
      <div className="botones">
        <Etiqueta valor={calculo.estado} />
        <Etiqueta valor={calculo.modo === 'Definitivo' && !calculo.provisional ? 'Definitivo' : 'Estimación'} />
        {calculo.provisional && <Etiqueta valor="Provisional" />}
        {calculo.metaMonetaria === 'Meta no alcanzada' && <Etiqueta valor="Meta no alcanzada" />}
      </div>
      <dl className="cifras">
        <div><dt>Cumplimiento ponderado</dt><dd>{porc(calculo.cumplimiento)}</dd></div>
        <div><dt>{moneda === 'USD' ? 'Monto (USD)' : 'Monto (Bs.)'}</dt><dd>{calculo.monto === null ? '—' : moneda === 'USD' ? usd(calculo.monto) : bs(calculo.monto)}</dd></div>
        <div><dt>{moneda === 'USD' ? 'Equivalente en Bs.' : 'Equivalente en USD'}</dt><dd className="unidad">{moneda === 'USD' ? bs(calculo.montoBs) : usd(calculo.montoUsd)}</dd></div>
        {montoMaximo !== undefined && <div><dt>Monto máximo del plan</dt><dd className="unidad">{moneda === 'USD' ? usd(montoMaximo) : bs(montoMaximo)}</dd></div>}
      </dl>
      <h3 className="subtitulo">Variables ponderadas</h3>
      <table>
        <thead><tr><th>Variable</th><th>Peso</th><th>Cumplimiento</th><th>Aporte</th><th>Detalle</th></tr></thead>
        <tbody>{calculo.variables.map((v) => (
          <tr key={v.variableId}>
            <td data-etiqueta="Variable"><strong>{v.tipo}</strong></td>
            <td data-etiqueta="Peso">{porc(v.peso)}</td>
            <td data-etiqueta="Cumplimiento">{v.cumplimiento === null ? <Etiqueta valor="Pendiente" /> : (
              <div className="progreso"><div className="barra" role="progressbar" aria-label={`Cumplimiento de ${v.tipo}`} aria-valuenow={Math.round(v.cumplimiento)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${v.cumplimiento}%` }} /></div><small>{porc(v.cumplimiento)}</small></div>)}</td>
            <td data-etiqueta="Aporte">{porc(v.aporte)}</td>
            <td data-etiqueta="Detalle"><small>{v.detalle}</small>{v.excluidos.length > 0 && <small className="excluidos">Excluidos por estar usados en otro bono del período: {v.excluidos.length}</small>}</td>
          </tr>))}
        </tbody>
      </table>
      <h3 className="subtitulo separada">Condiciones obligatorias</h3>
      {calculo.condiciones.length === 0 ? <p className="suave">El plan no tiene condiciones adicionales.</p> : (
        <ul className="lista">{calculo.condiciones.map((c) => (
          <li key={c.condicionId}><div><strong>{c.descripcion}</strong><small>{c.detalle}</small></div><Etiqueta valor={c.estado} /></li>))}
        </ul>)}
      <p className="suave pie-nota">Las variables suman puntos según su peso; las condiciones no suman: si una no se cumple, no hay bono aunque la puntuación sea alta. Ningún resultado aprueba un pago automáticamente.</p>
      <h3 className="subtitulo separada"><Calculator size={16} aria-hidden /> Cómo se calcula</h3>
      {calculo.formula.length ? <ol className="formula">{calculo.formula.map((f) => <li key={f}>{f}</li>)}</ol> : <p className="suave">Sin fórmula: faltan datos para calcular.</p>}
      {calculo.faltantes.length > 0 && <div className="nota pendientes"><CircleAlert size={18} aria-hidden /><div><strong>Datos pendientes</strong><ul className="lista-errores">{calculo.faltantes.map((f) => <li key={f}>{f}</li>)}</ul></div></div>}
      {tasa && <p className="suave pie-nota">Tasa usada: {tasa.valor.toLocaleString('es-VE')} Bs./USD del {formatear(tasa.fecha)}. Fuente: {tasa.fuente}.</p>}
    </div>
  )
}

/** Proponer (supervisor) o registrar (RR. HH.) un reconocimiento. */
export function NuevoReconocimiento({ cerrar }: { cerrar: () => void }) {
  const { empleados, proponerReconocimiento, avisar } = useSesion()
  const usuario = useUsuario()
  const rrhh = esGestor(usuario)
  const personas = (rrhh ? empleados.filter((e) => e.activo && e.id !== usuario.id) : equipoDe(usuario.id, empleados).filter((e) => e.activo))
  const [f, setF] = useState({ empleadoId: '', categoria: 'Trabajo en equipo' as Distincion['categoria'], titulo: '', motivo: '', fecha: hoy() })
  const [evidencia, setEvidencia] = useState<Archivo | null>(null)
  const [er, setEr] = useState<Record<string, string>>({})
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const n: Record<string, string> = {}
    if (!f.empleadoId) n.empleadoId = 'Selecciona a la persona.'
    if (f.titulo.trim().length < 4) n.titulo = 'Escribe un título de al menos 4 caracteres.'
    if (f.motivo.trim().length < 10) n.motivo = 'Describe el motivo con al menos 10 caracteres.'
    if (!f.fecha || f.fecha > hoy() || f.fecha < desdeHoy(-365)) n.fecha = 'La fecha debe estar dentro del último año y no ser futura.'
    const problema = evidencia && validarArchivo(evidencia)
    if (problema) n.evidencia = problema
    setEr(n)
    if (Object.keys(n).length) return
    if (await enviar(() => proponerReconocimiento({ ...f, evidencia }))) { avisar(rrhh ? 'Reconocimiento registrado.' : 'Reconocimiento propuesto a Recursos Humanos.'); cerrar() }
  }
  return (
    <Modal titulo={rrhh ? 'Registrar reconocimiento' : 'Proponer reconocimiento'} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <div className="campos">
          <Campo etiqueta="Persona" error={er.empleadoId}>
            <select value={f.empleadoId} onChange={(e) => setF({ ...f, empleadoId: e.target.value })}><option value="">Selecciona</option>{personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
          </Campo>
          <Campo etiqueta="Categoría">
            <select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value as Distincion['categoria'] })}>{(['Trabajo en equipo', 'Calidad', 'Objetivos', 'Ordinario'] as const).map((c) => <option key={c}>{c}</option>)}</select>
          </Campo>
        </div>
        <Campo etiqueta="Título" error={er.titulo}><input maxLength={80} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Campo>
        <Campo etiqueta="Motivo" error={er.motivo}><textarea rows={3} maxLength={500} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
        <div className="campos">
          <Campo etiqueta="Fecha del hecho" error={er.fecha}><input type="date" max={hoy()} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
          <Campo etiqueta="Evidencia (opcional)" error={er.evidencia}>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e) => { const x = e.target.files?.[0]; setEvidencia(x ? { nombre: x.name, tamano: x.size, tipo: x.type, contenido: x } : null) }} />
          </Campo>
        </div>
        <p className="nota secundaria">{rrhh ? 'Queda validado al registrarlo.' : 'Recursos Humanos lo validará o rechazará con una justificación.'} No describas datos médicos ni personales sensibles.</p>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>{rrhh ? 'Registrar' : 'Proponer'}</button></div>
      </form>
    </Modal>
  )
}

/** Activar exige una revisión humana: el filtro de palabras sensibles no basta. */
export function ConfirmarActivacion({ que, exito, accion, cerrar }: { que: string; exito: string; accion: () => Promise<void>; cerrar: () => void }) {
  const { avisar } = useSesion()
  const [ok, setOk] = useState(false)
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!ok) return setFalta('Confirma la revisión para activar.')
    setFalta('')
    if (await enviar(accion)) { avisar(exito); cerrar() }
  }
  return (
    <Modal titulo={`Activar ${que}`} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p>Portal360 bloquea algunas palabras sensibles, pero ese filtro no entiende el sentido del texto y puede fallar. Antes de activar, revisa cada elemento.</p>
        <label className="casilla confirmacion"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />Revisé que no mide, condiciona ni penaliza permisos médicos, reposos, maternidad, duelo, vacaciones, ausencias protegidas ni otros datos sensibles.</label>
        {falta && <p className="error" role="alert">{falta}</p>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Activar</button></div>
      </form>
    </Modal>
  )
}

export function SelectorRelativo({ valor, cambiar }: { valor: Relativo; cambiar: (v: Relativo) => void }) {
  return (
    <select aria-label="Período" value={valor} onChange={(e) => cambiar(Number(e.target.value) as Relativo)}>
      <option value={-1}>Período anterior (terminado)</option>
      <option value={0}>Período en curso</option>
    </select>
  )
}
