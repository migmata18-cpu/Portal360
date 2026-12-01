import { Calculator, Scale, TriangleAlert } from 'lucide-react'
import { Etiqueta } from '@/componentes/Basicos'
import { textoAntiguedad, type Saldos } from '@/dominio/vacaciones'
import type { CalculoVacacional, Tasa } from '@/tipos'
import { formatear } from '@/utilidades/fechas'
import { dinero } from './formato'

export function AvisoReferencial() {
  return (
    <p className="nota aviso-referencial"><Scale size={16} aria-hidden />
      <span><strong>Cálculo referencial.</strong> Se basa en la LOTTT (G. O. Ext. N.º 6.076, 2012) y en interpretaciones pendientes de validación por un especialista laboral. No es una liquidación ni un pago, y la conversión a otra moneda es solo presupuestaria.</span>
    </p>
  )
}

export function TablaPeriodos({ saldos }: { saldos: Saldos }) {
  if (!saldos.periodos.length) return <p className="suave">Aún no hay períodos causados: el derecho nace al cumplir un año de servicio ininterrumpido (art. 190).</p>
  return (
    <table>
      <thead><tr><th>Período</th><th>Causado el</th><th>Derecho</th><th>Disfrutados</th><th>Programados</th><th>En solicitudes</th><th>Disponibles</th><th>Disfrute hasta</th></tr></thead>
      <tbody>{saldos.periodos.map((p) => (
        <tr key={p.numero}>
          <td data-etiqueta="Período"><div><strong>Año {p.numero}</strong><small>{formatear(p.desde)} al {formatear(p.hasta)}</small></div></td>
          <td data-etiqueta="Causado el">{formatear(p.causadoEl)}</td>
          <td data-etiqueta="Derecho">{p.derecho} días</td>
          <td data-etiqueta="Disfrutados">{p.disfrutados}</td>
          <td data-etiqueta="Programados">{p.programados}</td>
          <td data-etiqueta="En solicitudes">{p.comprometidos}</td>
          <td data-etiqueta="Disponibles"><strong>{p.disponibles}</strong></td>
          <td data-etiqueta="Disfrute hasta"><div>{formatear(p.limite)}{p.postergado && <small>Postergado (art. 199)</small>}{p.alertas.map((a) => <small key={a} className="texto-alerta">{a}</small>)}</div></td>
        </tr>))}
      </tbody>
    </table>
  )
}

/** Desglose completo: salario, días, conceptos, totales, tasa y lo que falta validar. */
export function DesgloseVacacional({ calculo: c, tasa }: { calculo: CalculoVacacional; tasa: Tasa | null }) {
  return (
    <div className="desglose">
      <div className="botones"><Etiqueta valor={c.estado} /></div>
      {c.faltantes.length > 0 && <div className="nota pendientes"><TriangleAlert size={18} aria-hidden /><div><strong>Pendiente de información</strong><ul className="lista-errores">{c.faltantes.map((f) => <li key={f}>{f}</li>)}</ul></div></div>}
      {c.advertencias.map((a) => <p key={a} className="alerta">{a}</p>)}
      <dl className="cifras">
        <div><dt>Antigüedad</dt><dd className="unidad">{textoAntiguedad(c.antiguedad)}</dd></div>
        <div><dt>Período causado</dt><dd className="unidad">{c.periodo ? `Año ${c.periodo.numero} (causado el ${formatear(c.periodo.causadoEl)})` : '—'}</dd></div>
        <div><dt>Días de disfrute</dt><dd>{c.dias.vacaciones}<small>{c.dias.vacacionesLegales} legales + {c.dias.vacacionesAdicionales} contractuales</small></dd></div>
        <div><dt>Días de bono vacacional</dt><dd>{c.dias.bono}<small>{c.dias.bonoLegal} legales + {c.dias.bonoAdicional} contractuales</small></dd></div>
      </dl>
      {c.disfrute && (
        <dl className="cifras">
          <div><dt>Inicio</dt><dd className="unidad">{formatear(c.disfrute.inicio)}</dd></div>
          <div><dt>Último día</dt><dd className="unidad">{formatear(c.disfrute.fin)}</dd></div>
          <div><dt>Reintegro estimado</dt><dd className="unidad">{formatear(c.disfrute.reintegro)}</dd></div>
          <div><dt>Días remunerables</dt><dd>{c.disfrute.remunerables}<small>{c.disfrute.dias} hábiles + {c.disfrute.descansos} descanso + {c.disfrute.feriados} feriados</small></dd></div>
        </dl>)}
      {c.salario && (
        <dl className="detalle">
          <div><dt>Salario normal utilizado</dt><dd>{dinero(c.salario.mensual, c.moneda)} · {c.salario.metodo}<small>{c.salario.meses.map((m) => `${m.mes}: ${dinero(m.monto, c.moneda)}`).join(' · ')}</small></dd></div>
          <div><dt>Salario diario de referencia</dt><dd>{dinero(c.salario.diario, c.moneda)}</dd></div>
        </dl>)}
      {c.conceptos.length > 0 && (
        <table>
          <thead><tr><th>Concepto</th><th>Base de cálculo</th><th>Monto</th></tr></thead>
          <tbody>{c.conceptos.map((x) => (
            <tr key={x.concepto}><td data-etiqueta="Concepto"><strong>{x.concepto}</strong></td><td data-etiqueta="Base"><small>{x.base}</small></td><td data-etiqueta="Monto">{dinero(x.monto, c.moneda)}</td></tr>))}
          </tbody>
        </table>)}
      <dl className="cifras">
        <div><dt>Total estimado</dt><dd>{dinero(c.total, c.moneda)}</dd></div>
        <div><dt>Costo adicional</dt><dd>{dinero(c.costoAdicional, c.moneda)}<small>lo que no sustituye salario</small></dd></div>
        <div><dt>{c.moneda === 'Bs.' ? 'Equivalente en USD' : 'Equivalente en Bs.'}</dt><dd className="unidad">{c.total === null ? '—' : c.moneda === 'Bs.' ? (c.totalUsd === null ? 'Sin tasa registrada' : dinero(c.totalUsd, 'USD')) : (c.totalBs === null ? 'Sin tasa registrada' : dinero(c.totalBs, 'Bs.'))}</dd></div>
      </dl>
      <p className="suave"><strong>Alimentación:</strong> {c.alimentacion}</p>
      {tasa && <p className="suave pie-nota">Tasa usada: {tasa.valor.toLocaleString('es-VE')} Bs./USD, vigente desde el {formatear(tasa.fecha)}. Fuente: {tasa.fuente}. Conversión presupuestaria: no es una liquidación salarial validada.</p>}
      <details>
        <summary><Calculator size={16} aria-hidden /> Fórmula y conceptos pendientes de validación</summary>
        <ol className="formula">{c.formula.map((f) => <li key={f}>{f}</li>)}</ol>
        <h3 className="subtitulo">Pendiente de validación por un especialista laboral</h3>
        <ul className="formula">{c.pendientesValidacion.map((f) => <li key={f}>{f}</li>)}</ul>
      </details>
    </div>
  )
}

/** Resumen compacto para el asistente de solicitudes. */
export function EstimacionBreve({ calculo: c, tramo }: { calculo: CalculoVacacional; tramo: number }) {
  const bono = c.conceptos.find((x) => x.concepto === 'Bono vacacional')
  return (
    <div className="estimacion-breve">
      <h4>Estimación referencial{tramo > 0 ? ` del período ${tramo}` : ''}</h4>
      {c.disfrute && <p>Reintegro estimado: <strong>{formatear(c.disfrute.reintegro)}</strong> · {c.disfrute.remunerables} días remunerables ({c.disfrute.dias} hábiles + {c.disfrute.descansos + c.disfrute.feriados} de descanso o feriado)</p>}
      {c.estado === 'Calculado'
        ? <p>Remuneración {dinero(c.conceptos[0]?.monto ?? null, c.moneda)} · bono vacacional {dinero(bono?.monto ?? null, c.moneda)}{bono && bono.monto === 0 ? ' (se paga una sola vez por período, con la primera fracción)' : ''}</p>
        : <p className="suave">Montos: pendiente de información ({c.faltantes[0]})</p>}
      {c.advertencias.map((a) => <p key={a} className="suave">{a}</p>)}
    </div>
  )
}
