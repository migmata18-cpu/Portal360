import { Award, BadgeCheck, CalendarRange, Medal, Star, Trophy } from 'lucide-react'
import { useState } from 'react'
import { Encabezado, Etiqueta, Indicador, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { conMonto, reconocimientosDe, tasaVigente } from '@/dominio/bonos'
import { formatear, hoy } from '@/utilidades/fechas'
import { AvisoIncentivos, Desglose } from './comunes'
import { bs, cicloPredeterminado, porc, useFilas, usd } from './formato'

const INSIGNIAS = [
  { tipo: 'Inducción completada', icono: Medal },
  { tipo: 'Onboarding Estrella', icono: Star },
  { tipo: 'Campeón de inducción', icono: Trophy },
]

/** Mis reconocimientos y bonos: solo datos propios, solo informativo. */
export function Billetera() {
  const d = useSesion()
  const usuario = useUsuario()
  const [cicloId, setCicloId] = useState(() => cicloPredeterminado(d.ciclos))
  const filas = useFilas(cicloId, [usuario])
  const reconocimientos = reconocimientosDe(usuario.id, d).filter((r) => r.estado === 'Validado')
  const mes = hoy().slice(0, 7)
  const anio = hoy().slice(0, 4)
  const propios = d.bonos.filter((b) => b.empleadoId === usuario.id)
  const aprobado = propios.filter(conMonto).reduce((s, b) => s + (b.calculo.montoUsd ?? 0), 0)
  const estimado = filas.filter((f) => !f.bono && f.estimacion.estado === 'Elegible').reduce((s, f) => s + (f.estimacion.montoUsd ?? 0), 0)
  const tasa = tasaVigente(d.tasas, hoy())
  const ciclo = (id: string) => d.ciclos.find((c) => c.id === id)

  return (
    <>
      <Encabezado titulo="Mis reconocimientos y bonos" texto="Tus reconocimientos, tus metas y cómo se calcula cada incentivo." />
      <AvisoIncentivos />
      <section className="indicadores" aria-label="Resumen">
        <Indicador titulo="Reconocimientos del mes" valor={reconocimientos.filter((r) => r.fecha.startsWith(mes)).length} detalle="validados" icono={Award} />
        <Indicador titulo="Reconocimientos del año" valor={reconocimientos.filter((r) => r.fecha.startsWith(anio)).length} detalle={`${reconocimientos.length} en total`} icono={CalendarRange} />
        <Indicador titulo="Bono estimado" valor={usd(estimado)} detalle="provisional, del período elegido" icono={BadgeCheck} />
        <Indicador titulo="Bono aprobado" valor={usd(aprobado)} detalle="aprobado o con pago registrado" icono={Trophy} />
      </section>

      <section className="tarjeta" aria-labelledby="titulo-insignias">
        <h2 id="titulo-insignias" className="subtitulo">Insignias de inducción</h2>
        <ul className="insignias">{INSIGNIAS.map(({ tipo, icono: Icono }) => {
          const r = d.reconocimientos.find((x) => x.empleadoId === usuario.id && x.tipo === tipo && !x.anulado)
          return <li key={tipo} className={r ? 'obtenida' : ''}><span className="logro-icono"><Icono size={22} aria-hidden /></span><strong>{tipo}</strong><small>{r ? `Obtenida el ${formatear(r.fecha.slice(0, 10))}` : 'Aún no obtenida'}</small></li>
        })}</ul>
      </section>

      <section className="tarjeta separada" aria-labelledby="titulo-metas">
        <div className="titulo-tarjeta">
          <h2 id="titulo-metas" className="subtitulo">Mis metas por plan</h2>
          <select aria-label="Período" value={cicloId} onChange={(e) => setCicloId(e.target.value)}>{d.ciclos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        </div>
        {!tasa && <p className="nota">Recursos Humanos aún no registra una tasa BCV: los montos se muestran solo en la moneda del plan.</p>}
        {filas.length === 0 ? <Vacio titulo="Sin planes" texto="No hay planes de bonos que te apliquen en este período." /> : (
          <div className="pila">{filas.map((f) => (
            <article key={f.plan.id} className="plan-billetera">
              <div className="titulo-tarjeta"><h3>{f.plan.nombre}</h3><Etiqueta valor={f.estado} /></div>
              <p className="suave">{f.plan.descripcion}</p>
              <ul className="metas">{(f.bono?.calculo ?? f.estimacion).variables.map((v) => (
                <li key={v.variableId}>
                  <span>{v.tipo} <small>({porc(v.peso)})</small></span>
                  {v.cumplimiento === null ? <small className="suave">Pendiente de datos</small> : (
                    <div className="barra" role="progressbar" aria-label={`Progreso en ${v.tipo}`} aria-valuenow={Math.round(v.cumplimiento)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${v.cumplimiento}%` }} /></div>)}
                  <strong>{porc(v.cumplimiento)}</strong>
                </li>))}
              </ul>
              <ul className="condiciones">{(f.bono?.calculo ?? f.estimacion).condiciones.map((c) => <li key={c.condicionId}><Etiqueta valor={c.estado} /> {c.descripcion}</li>)}</ul>
              <p><strong>{f.bono ? 'Resultado definitivo' : 'Estimación'}:</strong> {usd((f.bono?.calculo ?? f.estimacion).montoUsd)} · {bs((f.bono?.calculo ?? f.estimacion).montoBs)}</p>
              <details>
                <summary>Cómo se calcula</summary>
                <Desglose calculo={f.bono?.calculo ?? f.estimacion} moneda={f.plan.moneda} tasa={f.bono ? f.bono.tasa : tasa} montoMaximo={f.plan.montoMaximo} />
              </details>
            </article>))}
          </div>)}
      </section>

      <div className="dos-columnas separada">
        <section className="tarjeta">
          <h2 className="subtitulo">Historial de incentivos</h2>
          {propios.length === 0 ? <Vacio titulo="Sin incentivos" texto="Tus cálculos definitivos aparecerán aquí." /> : (
            <ul className="lista">{propios.map((b) => (
              <li key={b.id}>
                <div><strong>{b.plan.nombre}</strong><small>{ciclo(b.cicloId)?.nombre} · {usd(b.calculo.montoUsd)} · {bs(b.calculo.montoBs)}</small>{b.pago && <small>Pago registrado el {formatear(b.pago.fecha)}</small>}</div>
                <Etiqueta valor={b.estado} />
              </li>))}
            </ul>)}
        </section>
        <section className="tarjeta">
          <h2 className="subtitulo">Historial de reconocimientos</h2>
          {reconocimientos.length === 0 ? <Vacio titulo="Sin reconocimientos" texto="Tus reconocimientos validados aparecerán aquí." /> : (
            <ul className="lista">{reconocimientos.map((r) => (
              <li key={r.clave}><div><strong>{r.titulo}</strong><small>{formatear(r.fecha)} · {r.origen}</small></div><Etiqueta valor={r.categoria} /></li>))}
            </ul>)}
        </section>
      </div>
    </>
  )
}
