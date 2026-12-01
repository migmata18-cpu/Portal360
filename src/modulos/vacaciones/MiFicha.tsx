import { CalendarClock, CalendarDays, Hourglass, Palmtree, UserRound } from 'lucide-react'
import { Indicador } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { esLaborable } from '@/dominio/calendario'
import { tasaVigente } from '@/dominio/bonos'
import { calendarioDe, textoAntiguedad, antiguedad } from '@/dominio/vacaciones'
import { formatear, hoy, sumarDias } from '@/utilidades/fechas'
import { AvisoReferencial, DesgloseVacacional, TablaPeriodos } from './comunes'
import { dinero, useFicha } from './formato'

/** Ficha vacacional del propio trabajador, dentro de «Mis vacaciones». */
export function MiFichaVacacional() {
  const d = useSesion()
  const usuario = useUsuario()
  const ficha = useFicha(usuario)
  if (!ficha) return null
  const { saldos, estimacion, periodo } = ficha
  const cal = calendarioDe(d.configuracion)
  const proxima = d.solicitudes.filter((s) => s.empleadoId === usuario.id && s.tipo === 'Vacaciones' && s.estado === 'Aprobada' && s.hasta >= hoy()).sort((a, b) => a.desde.localeCompare(b.desde))[0]
  let reintegro = proxima ? sumarDias(proxima.hasta, 1) : null
  for (let i = 0; reintegro && i < 15 && !esLaborable(reintegro, cal); i++) reintegro = sumarDias(reintegro, 1)
  const revisadas = d.estimaciones.filter((x) => x.entrada.empleadoId === usuario.id)

  return (
    <section className="tarjeta separada-abajo ficha-vacacional" aria-labelledby="titulo-ficha">
      <h2 id="titulo-ficha">Mi ficha vacacional</h2>
      <AvisoReferencial />
      <section className="indicadores" aria-label="Resumen vacacional">
        <Indicador titulo="Antigüedad" valor={antiguedad(usuario.ingreso, hoy()).anios} detalle={textoAntiguedad(antiguedad(usuario.ingreso, hoy()))} icono={UserRound} />
        <Indicador titulo="Períodos causados" valor={saldos.periodos.length} detalle={`${saldos.causados} días de derecho`} icono={CalendarDays} />
        <Indicador titulo="Disponibles según la LOTTT" valor={saldos.disponibles} detalle={`${saldos.disfrutados} disfrutados · ${saldos.programados} programados · ${saldos.comprometidos} en solicitudes`} icono={Palmtree} />
        <Indicador titulo="Próximo reintegro" valor={reintegro ? formatear(reintegro) : '—'} detalle={proxima ? `Vacaciones del ${formatear(proxima.desde)} al ${formatear(proxima.hasta)}` : 'Sin vacaciones aprobadas por disfrutar'} icono={CalendarClock} />
        <Indicador titulo="Bono vacacional estimado" valor={dinero(estimacion.conceptos.find((c) => c.concepto === 'Bono vacacional')?.monto ?? null, estimacion.moneda)} detalle={`Período ${periodo}, referencial`} icono={Hourglass} />
      </section>
      {saldos.disponibles !== usuario.diasVacaciones && (
        <p className="nota">Tu saldo operativo registrado es de {usuario.diasVacaciones} días y el calculado por períodos causados es de {saldos.disponibles}. Recursos Humanos debe conciliarlo.</p>)}
      {saldos.alertas.map((a) => <p key={a} className="alerta">{a}</p>)}
      <h3 className="subtitulo">Períodos causados</h3>
      <TablaPeriodos saldos={saldos} />
      <details className="separada">
        <summary>Estimación del período {periodo} y cómo se calcula</summary>
        <DesgloseVacacional calculo={estimacion} tasa={tasaVigente(d.tasas, hoy())} />
      </details>
      {revisadas.length > 0 && <>
        <h3 className="subtitulo separada">Estimaciones revisadas por Recursos Humanos</h3>
        <ul className="lista">{revisadas.map((x) => (
          <li key={x.id}><div><strong>Período {x.entrada.periodo}: {x.entrada.dias} días desde el {formatear(x.entrada.inicio)}</strong><small>Total {dinero(x.calculo.total, x.calculo.moneda)} · bono {dinero(x.calculo.conceptos.find((c) => c.concepto === 'Bono vacacional')?.monto ?? null, x.calculo.moneda)} · tasa {x.tasa ? `${x.tasa.valor.toLocaleString('es-VE')} Bs./USD` : 'sin tasa'}</small></div></li>))}
        </ul>
      </>}
    </section>
  )
}
