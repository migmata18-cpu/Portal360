import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { Encabezado, Etiqueta, Persona, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { equipoDe } from '@/dominio/permisos'
import { SubnavEquipo } from '@/modulos/equipo/MiEquipo'
import type { Evaluacion } from '@/tipos'
import { formatear } from '@/utilidades/fechas'
import { DetalleEvaluacion } from './comunes'
import { numero, puedeEvaluar, useCiclo } from './formato'
import { FormularioEvaluacion } from './Formulario'
import { PaginaObjetivos } from './Objetivos'

function Tabla({ titulo, lista, vacio }: { titulo: string; lista: Evaluacion[]; vacio: string }) {
  const { empleados } = useSesion()
  const usuario = useUsuario()
  const ciclo = useCiclo()
  return (
    <section className="tarjeta separada">
      <h2 className="subtitulo">{titulo} ({lista.length})</h2>
      {lista.length === 0 ? <p className="suave">{vacio}</p> : (
        <table>
          <thead><tr><th>Persona</th><th>Ciclo</th><th>Matriz</th><th>Estado</th><th>Puntuación</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
          <tbody>{lista.map((e) => {
            const p = empleados.find((x) => x.id === e.empleadoId)!
            const c = ciclo(e.cicloId)
            const evaluar = puedeEvaluar(e, usuario.id, p.supervisorId, c?.estado === 'Abierto')
            return (
              <tr key={e.id}>
                <td data-etiqueta="Persona"><Persona nombre={p.nombre} detalle={p.cargo} /></td>
                <td data-etiqueta="Ciclo"><div>{c?.nombre}<small>Cierre: {c && formatear(c.cierre)}</small></div></td>
                <td data-etiqueta="Matriz">{e.matriz.nombre}</td>
                <td data-etiqueta="Estado"><Etiqueta valor={e.estado} /></td>
                <td data-etiqueta="Puntuación">{e.resultado ? `${numero(e.resultado.puntuacion)} · ${e.resultado.categoria}` : '—'}</td>
                <td data-etiqueta="Acciones"><Link className={evaluar ? 'boton compacto' : 'enlace-boton'} to={`/equipo/evaluaciones/${e.id}`}>{evaluar ? (e.estado === 'Pendiente' ? 'Evaluar' : 'Continuar') : 'Ver'}</Link></td>
              </tr>)
          })}</tbody>
        </table>)}
    </section>
  )
}

/** Evaluaciones de las personas que reportan directamente al supervisor. */
export function EvaluacionesEquipo() {
  const { evaluaciones, empleados } = useSesion()
  const usuario = useUsuario()
  const equipo = new Set(equipoDe(usuario.id, empleados).map((e) => e.id))
  const delEquipo = evaluaciones.filter((e) => equipo.has(e.empleadoId))
  return (
    <>
      <Encabezado titulo="Evaluaciones del equipo" texto="Completa los formularios de tus reportes directos y sigue su validación." />
      <SubnavEquipo />
      <Tabla titulo="Por completar" lista={delEquipo.filter((e) => ['Pendiente', 'En progreso', 'Devuelta'].includes(e.estado))} vacio="No tienes evaluaciones pendientes." />
      <Tabla titulo="En revisión de RR. HH." lista={delEquipo.filter((e) => e.estado === 'Enviada')} vacio="Ninguna evaluación espera validación." />
      <Tabla titulo="Historial del equipo" lista={delEquipo.filter((e) => e.estado === 'Validada' || e.estado === 'Cerrada')} vacio="Aún no hay evaluaciones validadas." />
      <p className="suave pie-nota">Solo ves a tus reportes directos. No hay información de compensaciones, documentos médicos ni incidencias.</p>
    </>
  )
}

export function EvaluacionEquipo() {
  const { id } = useParams()
  const { evaluaciones, empleados } = useSesion()
  const usuario = useUsuario()
  const ciclo = useCiclo()
  const ev = evaluaciones.find((e) => e.id === id)
  const empleado = empleados.find((e) => e.id === ev?.empleadoId)
  const volver = <Link className="volver" to="/equipo/evaluaciones"><ArrowLeft size={16} aria-hidden />Volver a evaluaciones</Link>
  if (!ev || !empleado || empleado.id === usuario.id) return <>{volver}<section className="tarjeta"><Vacio titulo="Evaluación no disponible" texto="No existe o no corresponde a tu equipo." /></section></>
  const evaluar = puedeEvaluar(ev, usuario.id, empleado.supervisorId, ciclo(ev.cicloId)?.estado === 'Abierto')
  return (
    <>
      {volver}
      <Encabezado titulo={`Evaluación de ${empleado.nombre}`} texto={`${ciclo(ev.cicloId)?.nombre} · ${ev.matriz.nombre} (versión ${ev.matriz.version})`}><Etiqueta valor={ev.estado} /></Encabezado>
      {evaluar ? <FormularioEvaluacion evaluacion={ev} empleado={empleado} volver="/equipo/evaluaciones" /> : <DetalleEvaluacion evaluacion={ev} empleado={empleado} vista="supervisor" />}
    </>
  )
}

export function ObjetivosEquipo() {
  return <PaginaObjetivos vista="supervisor" subnav={<SubnavEquipo />} />
}
