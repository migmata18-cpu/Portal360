import { Link } from 'react-router'
import { Encabezado, Etiqueta, Persona, Progreso, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { resumenRuta } from '@/dominio/induccion'
import { equipoDe } from '@/dominio/permisos'
import { SubnavEquipo } from '@/modulos/equipo/MiEquipo'
import { hoy } from '@/utilidades/fechas'

/** Seguimiento del supervisor: avance, pendientes y vencidas de su equipo directo. */
export function InduccionEquipo() {
  const { empleados, inducciones } = useSesion()
  const usuario = useUsuario()
  const equipo = new Set(equipoDe(usuario.id, empleados).map((e) => e.id))
  const rutas = inducciones.filter((r) => equipo.has(r.empleadoId)).sort((a, b) => b.inicio.localeCompare(a.inicio))

  return (
    <>
      <Encabezado titulo="Inducción del equipo" texto="Sigue el avance de las personas que te reportan y aporta tus observaciones." />
      <SubnavEquipo />
      <section className="tarjeta">
        {rutas.length === 0 ? <Vacio titulo="Sin inducciones" texto="Nadie de tu equipo tiene una ruta de inducción." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Día</th><th>Progreso</th><th>Pendientes</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{rutas.map((r) => {
              const e = empleados.find((x) => x.id === r.empleadoId)!
              const s = resumenRuta(r, hoy())
              return (
                <tr key={r.id}>
                  <td data-etiqueta="Persona"><Persona nombre={e.nombre} detalle={r.plantillaNombre} /></td>
                  <td data-etiqueta="Día">{s.estado === 'Completada' ? 'Cerrada' : `${s.dia} de 30`}</td>
                  <td data-etiqueta="Progreso"><Progreso nombre={e.nombre} hechas={s.validadas} total={s.total} /></td>
                  <td data-etiqueta="Pendientes">{s.pendientes} pendientes · {s.porValidar} por validar{s.vencidas > 0 && <> · <Etiqueta valor="Vencida" /> {s.vencidas}</>}</td>
                  <td data-etiqueta="Estado"><Etiqueta valor={s.estado} /></td>
                  <td data-etiqueta="Acciones"><Link className="enlace-boton" to={`/equipo/induccion/${r.id}`}>Ver ruta</Link></td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      <p className="suave pie-nota">Por privacidad, no ves los documentos personales de la etapa de documentación ni las justificaciones de las extensiones.</p>
    </>
  )
}
