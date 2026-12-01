import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Encabezado, Etiqueta, Persona, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { reconocimientosDe } from '@/dominio/bonos'
import { aplicaA, cumplimientoObjetivo, estadoObjetivo } from '@/dominio/desempeno'
import { equipoDe } from '@/dominio/permisos'
import { SubnavEquipo } from '@/modulos/equipo/MiEquipo'
import { formatear, hoy } from '@/utilidades/fechas'
import { NuevoReconocimiento } from './comunes'
import { porc } from './formato'

/** Supervisor: cumplimiento del equipo, propuestas de reconocimiento y estado de elegibilidad sin montos. */
export function ReconocimientosEquipo() {
  const d = useSesion()
  const usuario = useUsuario()
  const [nuevo, setNuevo] = useState(false)
  const equipo = equipoDe(usuario.id, d.empleados).filter((e) => e.activo)
  const propuestas = d.distinciones.filter((x) => x.propuestoPor === usuario.id).sort((a, b) => b.propuestoEn.localeCompare(a.propuestoEn))

  return (
    <>
      <Encabezado titulo="Reconocimientos del equipo" texto="Cumplimiento, reconocimientos y estado de elegibilidad de tus reportes directos.">
        {equipo.length > 0 && <button type="button" className="boton" onClick={() => setNuevo(true)}><Plus size={18} aria-hidden />Proponer reconocimiento</button>}
      </Encabezado>
      <SubnavEquipo />
      <section className="tarjeta">
        {equipo.length === 0 ? <Vacio titulo="Sin personas a cargo" texto="Recursos Humanos asigna los supervisores directos." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Objetivos</th><th>Reconocimientos</th><th>Elegibilidad de bonos</th></tr></thead>
            <tbody>{equipo.map((e) => {
              const objetivos = d.objetivos.filter((o) => o.alcance === 'Empleado' && aplicaA(o, e))
              const cumplidos = objetivos.filter((o) => estadoObjetivo(o, hoy()) === 'Cumplido').length
              const promedio = objetivos.length ? objetivos.reduce((s, o) => s + cumplimientoObjetivo(o), 0) / objetivos.length : null
              const validados = reconocimientosDe(e.id, d).filter((r) => r.estado === 'Validado' && r.fecha.startsWith(hoy().slice(0, 4))).length
              const bonos = d.bonos.filter((b) => b.empleadoId === e.id && b.estado !== 'Anulado')
              return (
                <tr key={e.id}>
                  <td data-etiqueta="Persona"><Persona nombre={e.nombre} detalle={e.cargo} /></td>
                  <td data-etiqueta="Objetivos">{objetivos.length ? `${cumplidos} de ${objetivos.length} cumplidos · promedio ${porc(Math.round(promedio! * 10) / 10)}` : <span className="suave">Sin objetivos individuales</span>}</td>
                  <td data-etiqueta="Reconocimientos">{validados} validados este año</td>
                  <td data-etiqueta="Elegibilidad">{bonos.length ? <div className="botones">{bonos.map((b) => <span key={b.id} className="estado-bono"><Etiqueta valor={b.estado} /><small>{b.plan.nombre}</small></span>)}</div> : <span className="suave">Sin cálculos definitivos</span>}</td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      <section className="tarjeta separada">
        <h2 className="subtitulo">Mis propuestas</h2>
        {propuestas.length === 0 ? <p className="suave">Aún no has propuesto reconocimientos.</p> : (
          <ul className="lista">{propuestas.map((x) => (
            <li key={x.id}>
              <div><strong>{x.titulo}</strong><small>{d.empleados.find((e) => e.id === x.empleadoId)?.nombre} · {x.categoria} · {formatear(x.fecha)}</small>{x.justificacion && <small>Recursos Humanos: {x.justificacion}</small>}</div>
              <Etiqueta valor={x.estado} />
            </li>))}
          </ul>)}
      </section>
      <p className="suave pie-nota">Por privacidad no ves salarios, compensaciones ni montos de bonos de tu equipo: solo su estado.</p>
      {nuevo && <NuevoReconocimiento cerrar={() => setNuevo(false)} />}
    </>
  )
}
