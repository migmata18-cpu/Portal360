import { ClipboardList } from 'lucide-react'
import { Encabezado, Etiqueta, Persona, Progreso, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { equipoDe } from '@/dominio/permisos'
import { formatear } from '@/utilidades/fechas'

/** Vista limitada del supervisor: fichas básicas e inducción de su equipo directo. */
export function MiEquipo() {
  const { empleados, tareas } = useSesion()
  const usuario = useUsuario()
  const equipo = equipoDe(usuario.id, empleados)

  return (
    <>
      <Encabezado titulo="Mi equipo" texto="Personas que te reportan directamente." />
      <section className="tarjeta">
        {equipo.length === 0 ? <Vacio titulo="Sin personas a cargo" texto="Recursos Humanos asigna los supervisores directos." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Cargo</th><th>Ingreso</th><th>Estado</th><th>Inducción</th></tr></thead>
            <tbody>{equipo.map((e) => {
              const propias = tareas.filter((t) => t.empleadoId === e.id)
              return (
                <tr key={e.id}>
                  <td data-etiqueta="Persona"><Persona nombre={e.nombre} detalle={e.correo} /></td>
                  <td data-etiqueta="Cargo">{e.cargo}</td>
                  <td data-etiqueta="Ingreso">{formatear(e.ingreso)}</td>
                  <td data-etiqueta="Estado"><Etiqueta valor={e.activo ? 'Activo' : 'Inactivo'} /></td>
                  <td data-etiqueta="Inducción">{propias.length
                    ? <Progreso nombre={e.nombre} hechas={propias.filter((t) => t.completada).length} total={propias.length} />
                    : <span className="suave">Sin plan asignado</span>}</td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      <section className="tarjeta proxima">
        <ClipboardList size={22} aria-hidden />
        <div><h2>Evaluaciones de desempeño</h2><p className="suave">Los formularios de evaluación para supervisores se habilitarán en una próxima fase.</p></div>
      </section>
      <p className="suave pie-nota">Por privacidad, no ves solicitudes, motivos ni incidencias de tu equipo.</p>
    </>
  )
}
