import { CalendarClock, Lightbulb, TriangleAlert } from 'lucide-react'
import { Etiqueta } from '@/componentes/Basicos'
import type { Analisis } from '@/dominio/asistente'
import { aFecha, formatear, textoDias } from '@/utilidades/fechas'

const corta = (f: string) => aFecha(f).toLocaleDateString('es-VE', { weekday: 'short', day: 'numeric', month: 'short' })

/** Resultado del asistente: saldo, días, cobertura, advertencias y alternativas. */
export function PanelAnalisis({ analisis, usar }: { analisis: Analisis | null; usar?: (desde: string, hasta: string) => void }) {
  if (!analisis) return <div className="analisis vacio-analisis"><CalendarClock size={22} aria-hidden /><p>Elige las fechas para ver el análisis.</p></div>
  const { dias, saldo, porDia, nivel, advertencias, sugerencias } = analisis
  const visibles = porDia.slice(0, 14)
  return (
    <div className="analisis" aria-live="polite">
      <dl className="cifras">
        <div><dt>Días hábiles</dt><dd>{dias}</dd></div>
        {saldo && <>
          <div><dt>Disponibles</dt><dd>{saldo.disponible}</dd></div>
          <div><dt>En otras pendientes</dt><dd>{saldo.comprometido}</dd></div>
          <div><dt>Saldo posterior</dt><dd className={saldo.posterior < 0 ? 'negativo' : ''}>{saldo.posterior}</dd></div>
        </>}
      </dl>
      <div>
        <div className="titulo-tarjeta"><h3>Cobertura del departamento</h3>{nivel !== 'Sin datos' && <Etiqueta valor={nivel} />}</div>
        <ul className="dias-analisis">{visibles.map((d) => (
          <li key={d.fecha}>
            <span>{corta(d.fecha)}</span>
            {d.feriado ? <span className="suave">Feriado: {d.feriado}</span>
              : !d.laborable ? <span className="suave">No laborable</span>
              : d.cobertura && <span className="cob-texto"><Etiqueta valor={d.cobertura.nivel} /> {d.cobertura.disponibles} de {d.cobertura.total}</span>}
          </li>))}
        </ul>
        {porDia.length > visibles.length && <small>Y {porDia.length - visibles.length} días más.</small>}
      </div>
      {advertencias.map((a) => <p key={a} className="nota"><TriangleAlert size={18} aria-hidden />{a}</p>)}
      {sugerencias.length > 0 && usar && (
        <div>
          <h3><Lightbulb size={16} aria-hidden /> Fechas alternativas</h3>
          <div className="sugerencias">{sugerencias.map((s) => (
            <button type="button" key={s.desde} className="enlace-boton" onClick={() => usar(s.desde, s.hasta)}>
              {formatear(s.desde)} al {formatear(s.hasta)} ({textoDias(dias)})
            </button>))}
          </div>
        </div>)}
    </div>
  )
}
