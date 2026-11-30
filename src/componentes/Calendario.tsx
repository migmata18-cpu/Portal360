import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { esLaborable, feriadoEn, semanasDelMes } from '@/dominio/calendario'
import { coberturaDia } from '@/dominio/cobertura'
import type { Ausencia, Configuracion, Datos, Departamento } from '@/tipos'
import { aFecha, formatear, hoy } from '@/utilidades/fechas'
import { Etiqueta, Vacio } from './Basicos'

interface Props {
  ausencias: Ausencia[]
  config: Configuracion
  plantilla: Datos['plantilla']
  /** Departamento cuya cobertura se muestra; null = no mostrar cobertura. */
  departamento: Departamento | null
  nombre: (a: Ausencia) => string
  /** Ruta de la ficha, solo cuando la persona puede abrirla. */
  enlace?: (a: Ausencia) => string | null
}

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const clase = (a: Ausencia) => (a.estado === 'Pendiente' ? 'pendiente' : a.categoria === 'Vacaciones' ? 'vacaciones' : 'permiso')

function moverMes(mes: string, n: number) {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function CalendarioMensual({ ausencias, config, plantilla, departamento, nombre, enlace }: Props) {
  const [mes, setMes] = useState(hoy().slice(0, 7))
  const [dia, setDia] = useState<string>(hoy())
  const titulo = aFecha(`${mes}-01`).toLocaleDateString('es-VE', { month: 'long', year: 'numeric' })
  const del = (f: string) => ausencias.filter((a) => a.desde <= f && f <= a.hasta)
  const cobertura = (f: string) => (departamento && esLaborable(f, config)
    ? coberturaDia(departamento, f, ausencias, plantilla[departamento] ?? 0, config.umbrales[departamento])
    : null)
  const elegidas = del(dia)
  const cobElegida = cobertura(dia)
  const feriado = feriadoEn(dia, config)

  return (
    <div className="calendario">
      <div className="cal-cabecera">
        <button type="button" className="icono" aria-label="Mes anterior" onClick={() => setMes(moverMes(mes, -1))}><ChevronLeft size={20} /></button>
        <h2 aria-live="polite">{titulo}</h2>
        <button type="button" className="icono" aria-label="Mes siguiente" onClick={() => setMes(moverMes(mes, 1))}><ChevronRight size={20} /></button>
        <button type="button" className="enlace-boton" onClick={() => { setMes(hoy().slice(0, 7)); setDia(hoy()) }}>Hoy</button>
      </div>
      <ul className="leyenda" aria-label="Leyenda">
        <li><span className="muestra vacaciones" />Vacaciones aprobadas</li>
        <li><span className="muestra permiso" />Permisos aprobados</li>
        <li><span className="muestra pendiente" />Pendientes</li>
        <li><span className="muestra feriado" />Feriado o no laborable</li>
        {departamento && <li><span className="muestra critica" />Cobertura crítica</li>}
      </ul>
      <div className="cal-rejilla" role="grid" aria-label={`Calendario de ${titulo}`}>
        <div className="cal-fila" role="row">{DIAS.map((d) => <div key={d} role="columnheader" className="cal-dia-semana">{d}</div>)}</div>
        {semanasDelMes(mes).map((semana, i) => (
          <div className="cal-fila" role="row" key={i}>{semana.map((f, j) => {
            if (!f) return <div key={j} role="gridcell" className="cal-celda vacia" />
            const lista = del(f)
            const cob = cobertura(f)
            const fer = feriadoEn(f, config)
            const etiqueta = [formatear(f), fer?.nombre, lista.length ? `${lista.length} ausencias` : 'sin ausencias', cob ? `cobertura ${cob.nivel.toLowerCase()}` : ''].filter(Boolean).join(', ')
            return (
              <div key={f} role="gridcell" className="cal-celda-envoltura">
                <button type="button" aria-label={etiqueta} aria-pressed={f === dia} onClick={() => setDia(f)}
                  className={['cal-celda', !esLaborable(f, config) && 'no-laborable', f === hoy() && 'es-hoy', cob && `cob-${cob.nivel === 'Crítica' ? 'critica' : cob.nivel === 'Atención' ? 'atencion' : 'ok'}`].filter(Boolean).join(' ')}>
                  <span className="cal-numero">{Number(f.slice(8))}</span>
                  {fer && <span className="cal-feriado">{fer.nombre}</span>}
                  <span className="cal-marcas">
                    {lista.slice(0, 3).map((a) => <span key={a.id} className={`marca-ausencia ${clase(a)}`}><span>{nombre(a)}</span></span>)}
                    {lista.length > 3 && <span className="cal-mas">+{lista.length - 3}</span>}
                  </span>
                </button>
              </div>
            )
          })}</div>
        ))}
      </div>
      <section className="cal-detalle" aria-live="polite" aria-labelledby="cal-dia">
        <div className="titulo-tarjeta">
          <h3 id="cal-dia">{aFecha(dia).toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          {cobElegida && <Etiqueta valor={cobElegida.nivel} />}
        </div>
        {feriado && <p className="suave">Feriado: {feriado.nombre}</p>}
        {cobElegida && departamento && <p className="suave">Cobertura de {departamento}: {cobElegida.disponibles} de {cobElegida.total} personas disponibles ({cobElegida.porcentaje} %), contando {cobElegida.pendientes} pendientes.</p>}
        {elegidas.length === 0 ? <Vacio titulo="Sin ausencias" texto="Nadie se ausenta este día." /> : (
          <ul className="lista">{elegidas.map((a) => {
            const ruta = enlace?.(a)
            return (
              <li key={a.id}>
                <div><strong>{nombre(a)}</strong><small>{formatear(a.desde)} al {formatear(a.hasta)}</small></div>
                <div className="botones">
                  <Etiqueta valor={a.categoria} /><Etiqueta valor={a.estado} />
                  {ruta && <Link className="icono" to={ruta} aria-label={`Abrir la ficha de ${nombre(a)}`} title="Abrir ficha"><ExternalLink size={16} /></Link>}
                </div>
              </li>)
          })}</ul>)}
      </section>
    </div>
  )
}
