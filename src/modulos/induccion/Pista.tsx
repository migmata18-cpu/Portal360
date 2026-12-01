import { Check, Flag, Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Personaje } from '@/componentes/Personaje'
import { avatarDe } from '@/componentes/personajes'
import { estaciones, estadoEtapa, posicionHoy, posicionPersonaje, resumenRuta } from '@/dominio/induccion'
import type { Empleado, RutaInduccion } from '@/tipos'
import { useMovimientoReducido } from './movimiento'

/** Lleva el personaje a su destino. Con movimiento reducido salta sin animación. */
function useAvance(destino: number, reducido: boolean) {
  const [pos, setPos] = useState(0)
  const [caminando, setCaminando] = useState(false)
  useEffect(() => {
    if (reducido) return
    const cuadro = requestAnimationFrame(() => { setPos(destino); setCaminando(true) })
    const fin = setTimeout(() => setCaminando(false), 1500)
    return () => { cancelAnimationFrame(cuadro); clearTimeout(fin) }
  }, [destino, reducido])
  // Con movimiento reducido, el personaje aparece directamente en su lugar.
  return reducido ? { pos: destino, caminando: false } : { pos, caminando }
}

export function BotonMovimiento() {
  const [reducido, alternar] = useMovimientoReducido()
  return (
    <button type="button" className="enlace-boton" aria-pressed={reducido} onClick={alternar}>
      {reducido ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
      {reducido ? 'Activar animaciones' : 'Reducir movimiento'}
    </button>
  )
}

/** Recorrido personal: estaciones por etapa, marcador de hoy y personaje que avanza al completar etapas. */
export function Pista({ ruta, empleado, hoy }: { ruta: RutaInduccion; empleado: Empleado; hoy: string }) {
  const [reducido] = useMovimientoReducido()
  const resumen = resumenRuta(ruta, hoy)
  const { pos, caminando } = useAvance(posicionPersonaje(ruta), reducido)
  const marcas = estaciones(ruta)
  const hoyPos = posicionHoy(ruta, resumen.dia)
  const actual = resumen.etapaActual

  return (
    <div className={`pista${reducido ? ' quieta' : ''}`}>
      <p className="solo-lector">
        {`Recorrido de ${empleado.nombre}: ${resumen.etapasCompletas} de ${ruta.etapas.length} etapas completas. `}
        {actual ? `Etapa en curso: ${actual.nombre}.` : 'Recorrido completo.'}
      </p>
      <div className="pista-zona" aria-hidden>
        <div className="pista-via"><span className="pista-recorrido" style={{ width: `${pos}%` }} /></div>
        {resumen.estado !== 'Completada' && resumen.dia > 0 && (
          <span className="pista-hoy" style={{ left: `${hoyPos}%` }}><small>Hoy, día {resumen.dia}</small></span>)}
        <span className="estacion inicio" style={{ left: '0%' }}><span className="estacion-punto"><Flag size={12} /></span><span className="estacion-texto"><b>Inicio</b></span></span>
        {ruta.etapas.map((e, i) => {
          const estado = estadoEtapa(ruta, e, hoy)
          return (
            <span key={e.id} className={`estacion ${estado === 'Completada' ? 'hecha' : estado === 'Vencida' ? 'vencida' : e === actual ? 'actual' : ''}`} style={{ left: `${marcas[i]}%` }}>
              <span className="estacion-punto">{estado === 'Completada' ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
              <span className="estacion-texto"><b>Día {e.dia}</b><small>{e.nombre}</small></span>
            </span>)
        })}
        <span className={`pista-personaje${caminando ? ' caminando' : ''}`} style={{ left: `${pos}%` }}>
          <Personaje avatar={avatarDe(empleado.id, empleado.avatar)} tamano={46} />
        </span>
      </div>
      <ol className="pista-lista">{ruta.etapas.map((e, i) => (
        <li key={e.id}><a href={`#etapa-${e.id}`}>{i + 1}. {e.nombre}</a></li>))}
      </ol>
    </div>
  )
}

/** Carrera por cohorte: un carril por persona, ordenado por avance real (tareas con doble validación). */
export function Carrera({ rutas, empleados, hoy, enlace }: { rutas: RutaInduccion[]; empleados: Empleado[]; hoy: string; enlace: (r: RutaInduccion) => string }) {
  const [reducido] = useMovimientoReducido()
  const ordenadas = [...rutas].sort((a, b) => posicionPersonaje(b, true) - posicionPersonaje(a, true) || resumenRuta(a, hoy).vencidas - resumenRuta(b, hoy).vencidas)
  return (
    <ol className={`carrera${reducido ? ' quieta' : ''}`}>
      {ordenadas.map((r, i) => {
        const e = empleados.find((x) => x.id === r.empleadoId)
        if (!e) return null
        return <Carril key={r.id} ruta={r} empleado={e} puesto={i + 1} hoy={hoy} reducido={reducido} enlace={enlace(r)} />
      })}
    </ol>
  )
}

function Carril({ ruta, empleado, puesto, hoy, reducido, enlace }: { ruta: RutaInduccion; empleado: Empleado; puesto: number; hoy: string; reducido: boolean; enlace: string }) {
  const resumen = resumenRuta(ruta, hoy)
  const { pos, caminando } = useAvance(posicionPersonaje(ruta, true), reducido)
  return (
    <li className="carril">
      <Link className="carril-nombre" to={enlace}>
        <span className="carril-puesto">{puesto}.º</span>
        <span><strong>{empleado.nombre}</strong><small>Día {resumen.dia} · {resumen.progreso} %{resumen.vencidas ? ` · ${resumen.vencidas} vencida${resumen.vencidas > 1 ? 's' : ''}` : ''}</small></span>
      </Link>
      <div className="carril-zona" aria-hidden>
        <div className="pista-via"><span className="pista-recorrido" style={{ width: `${pos}%` }} /></div>
        {estaciones(ruta).map((m, i) => <span key={i} className={`carril-marca${i < resumen.etapasCompletas ? ' hecha' : ''}`} style={{ left: `${m}%` }} />)}
        <span className={`pista-personaje${caminando ? ' caminando' : ''}`} style={{ left: `${pos}%` }}>
          <Personaje avatar={avatarDe(empleado.id, empleado.avatar)} tamano={34} />
        </span>
      </div>
    </li>
  )
}
