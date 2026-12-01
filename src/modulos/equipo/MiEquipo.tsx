import { ClipboardList, TriangleAlert } from 'lucide-react'
import { Link, NavLink } from 'react-router'
import { Encabezado, Etiqueta, Persona, Progreso, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { alertasCobertura } from '@/dominio/cobertura'
import { resumenRuta } from '@/dominio/induccion'
import { equipoDe } from '@/dominio/permisos'
import { formatear, hoy } from '@/utilidades/fechas'

export function SubnavEquipo() {
  return (
    <nav className="subnav" aria-label="Secciones del equipo">
      <NavLink to="/equipo" end>Personas</NavLink>
      <NavLink to="/equipo/calendario" end>Calendario del equipo</NavLink>
      <NavLink to="/equipo/induccion">Inducción del equipo</NavLink>
      <NavLink to="/equipo/evaluaciones">Evaluaciones</NavLink>
      <NavLink to="/equipo/objetivos" end>Objetivos</NavLink>
      <NavLink to="/equipo/reconocimientos" end>Reconocimientos</NavLink>
    </nav>
  )
}

/** Vista limitada del supervisor: fichas básicas, inducción y cobertura de su equipo. */
export function MiEquipo() {
  const { empleados, inducciones, evaluaciones, ausencias, plantilla, configuracion } = useSesion()
  const usuario = useUsuario()
  const equipo = equipoDe(usuario.id, empleados)
  const deptos = [...new Set([usuario.departamento, ...equipo.map((e) => e.departamento)])]
  const alertas = alertasCobertura(deptos, hoy(), 14, ausencias, plantilla, configuracion)
  const ausentesHoy = ausencias.filter((a) => a.empleadoId && a.empleadoId !== usuario.id && a.estado === 'Aprobada' && a.desde <= hoy() && hoy() <= a.hasta)

  return (
    <>
      <Encabezado titulo="Mi equipo" texto="Personas que te reportan directamente." />
      <SubnavEquipo />
      <div className="dos-columnas">
        <section className="tarjeta">
          <div className="titulo-tarjeta"><h2>Cobertura en los próximos 14 días</h2><Link to="/equipo/calendario">Ver calendario</Link></div>
          {alertas.length === 0 ? <Vacio titulo="Cobertura adecuada" texto="No hay días con alertas de cobertura." /> : (
            <ul className="lista">{alertas.slice(0, 6).map((a) => (
              <li key={`${a.fecha}${a.departamento}`}>
                <div><strong>{formatear(a.fecha)}</strong><small>{a.departamento}: {a.cobertura.disponibles} de {a.cobertura.total} disponibles</small></div>
                <Etiqueta valor={a.cobertura.nivel} />
              </li>))}
            </ul>)}
          {alertas.length > 6 && <p className="suave"><TriangleAlert size={14} aria-hidden /> Y {alertas.length - 6} alertas más en el calendario.</p>}
        </section>
        <section className="tarjeta">
          <h2>Ausentes hoy</h2>
          {ausentesHoy.length === 0 ? <Vacio titulo="Todo el equipo disponible" texto="Nadie de tu equipo está ausente hoy." /> : (
            <ul className="lista">{ausentesHoy.map((a) => (
              <li key={a.id}><Persona nombre={empleados.find((e) => e.id === a.empleadoId)?.nombre ?? ''} detalle={`Hasta el ${formatear(a.hasta)}`} /><Etiqueta valor={a.categoria} /></li>))}
            </ul>)}
        </section>
      </div>
      <section className="tarjeta separada">
        {equipo.length === 0 ? <Vacio titulo="Sin personas a cargo" texto="Recursos Humanos asigna los supervisores directos." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Cargo</th><th>Ingreso</th><th>Estado</th><th>Inducción</th></tr></thead>
            <tbody>{equipo.map((e) => {
              const ruta = inducciones.find((r) => r.empleadoId === e.id && resumenRuta(r, hoy()).estado !== 'Completada')
              const s = ruta && resumenRuta(ruta, hoy())
              return (
                <tr key={e.id}>
                  <td data-etiqueta="Persona"><Persona nombre={e.nombre} detalle={e.correo} /></td>
                  <td data-etiqueta="Cargo">{e.cargo}</td>
                  <td data-etiqueta="Ingreso">{formatear(e.ingreso)}</td>
                  <td data-etiqueta="Estado"><Etiqueta valor={e.activo ? 'Activo' : 'Inactivo'} /></td>
                  <td data-etiqueta="Inducción">{s
                    ? <Link to={`/equipo/induccion/${ruta.id}`} className="sin-subrayado"><Progreso nombre={e.nombre} hechas={s.validadas} total={s.total} /></Link>
                    : <span className="suave">Sin inducción en curso</span>}</td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      <section className="tarjeta proxima">
        <ClipboardList size={22} aria-hidden />
        <div>
          <h2>Evaluaciones de desempeño</h2>
          <p className="suave">{(() => {
            const pendientes = evaluaciones.filter((e) => e.evaluadorId === usuario.id && e.empleadoId !== usuario.id && ['Pendiente', 'En progreso', 'Devuelta'].includes(e.estado)).length
            return pendientes ? `Tienes ${pendientes === 1 ? '1 evaluación pendiente' : `${pendientes} evaluaciones pendientes`} de completar.` : 'No tienes evaluaciones pendientes.'
          })()} <Link to="/equipo/evaluaciones">Ir a evaluaciones</Link></p>
        </div>
      </section>
      <p className="suave pie-nota">Por privacidad, no ves motivos, tipos de permiso, documentos, salarios ni incidencias de tu equipo.</p>
    </>
  )
}
