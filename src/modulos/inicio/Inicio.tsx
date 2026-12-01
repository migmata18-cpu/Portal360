import { CalendarCheck, ClipboardCheck, Gauge, Clock3, FileCheck2, FileClock, FileWarning, ShieldAlert, Users, UsersRound } from 'lucide-react'
import { Link } from 'react-router'
import { Encabezado, Etiqueta, Indicador, Persona, Progreso, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { alertasCobertura } from '@/dominio/cobertura'
import { estadoDocumental, necesitaAccion, resumenDocumental } from '@/dominio/documentos'
import { indicadoresInduccion, resumenRuta, rutaCompleta } from '@/dominio/induccion'
import { equipoDe, puedeSupervisar } from '@/dominio/permisos'
import type { Departamento } from '@/tipos'
import type { Empleado, RutaInduccion, Solicitud } from '@/tipos'
import { desdeHoy, formatear, hoy, textoDias } from '@/utilidades/fechas'

/** Ruta vigente de cada persona: la que está en curso o, si no hay, la más reciente. */
const rutaDe = (id: string, rutas: RutaInduccion[]) =>
  rutas.filter((r) => r.empleadoId === id).sort((a, b) => Number(rutaCompleta(a)) - Number(rutaCompleta(b)) || b.inicio.localeCompare(a.inicio))[0]

function Recientes({ solicitudes, ruta, nombre }: { solicitudes: Solicitud[]; ruta: string; nombre?: (id: string) => string }) {
  const recientes = [...solicitudes].sort((a, b) => b.creada.localeCompare(a.creada)).slice(0, 5)
  return (
    <section className="tarjeta">
      <div className="titulo-tarjeta"><h2>Solicitudes recientes</h2><Link to={ruta}>Ver todas</Link></div>
      {recientes.length === 0
        ? <Vacio titulo="Sin solicitudes" texto="Las solicitudes aparecerán aquí." />
        : <ul className="lista">{recientes.map((s) => (
            <li key={s.id}>
              {nombre
                ? <Persona nombre={nombre(s.empleadoId)} detalle={`${s.tipo}, ${formatear(s.desde)}`} />
                : <div><strong>{s.tipo}</strong><small>{formatear(s.desde)}</small></div>}
              <Etiqueta valor={s.estado} />
            </li>))}
          </ul>}
    </section>
  )
}

function ProgresoInduccion({ personas, rutas, ruta, soloEnCurso = false }: { personas: Empleado[]; rutas: RutaInduccion[]; ruta: string; soloEnCurso?: boolean }) {
  const conPlan = personas.map((e) => ({ e, r: rutaDe(e.id, rutas) })).filter(({ r }) => r && (!soloEnCurso || !rutaCompleta(r)))
  return (
    <section className="tarjeta">
      <div className="titulo-tarjeta"><h2>Progreso de inducción</h2><Link to={ruta}>Ver detalle</Link></div>
      {conPlan.length === 0
        ? <Vacio titulo="Sin inducciones" texto="No hay rutas de inducción en curso." />
        : <ul className="lista vertical">{conPlan.map(({ e, r }) => {
            const s = resumenRuta(r!, hoy())
            return (
              <li key={e.id}>
                <Persona nombre={e.nombre} detalle={`${e.cargo} · día ${s.dia} de 30`} />
                <Progreso nombre={e.nombre} hechas={s.validadas} total={s.total} />
              </li>)
          })}</ul>}
    </section>
  )
}

export function InicioPersonal() {
  const { empleados, solicitudes, inducciones, incidencias, soportes, configuracion } = useSesion()
  const usuario = useUsuario()
  const mias = solicitudes.filter((s) => s.empleadoId === usuario.id)
  const porAtender = mias.filter((s) => necesitaAccion(estadoDocumental(s, soportes, configuracion, hoy()))).length
  const miRuta = rutaDe(usuario.id, inducciones)
  const miResumen = miRuta && resumenRuta(miRuta, hoy())
  const equipo = puedeSupervisar(usuario) ? equipoDe(usuario.id, empleados) : []

  return (
    <>
      <Encabezado titulo={`Hola, ${usuario.nombre.split(' ')[0]}`} texto="Este es el resumen de tu actividad." />
      {porAtender > 0 && (
        <p className="alerta"><FileWarning size={18} aria-hidden />
          <span>Tienes {porAtender === 1 ? '1 soporte documental pendiente' : `${porAtender} soportes documentales pendientes`}. <Link to="/portal/documentos">Revisar mis documentos</Link></span></p>)}
      <section className="indicadores" aria-label="Indicadores">
        <Indicador titulo="Vacaciones disponibles" valor={usuario.diasVacaciones} detalle="días hábiles" icono={CalendarCheck} />
        <Indicador titulo="Solicitudes pendientes" valor={mias.filter((s) => s.estado === 'Pendiente').length} detalle="en revisión" icono={Clock3} />
        <Indicador titulo="Mi inducción" valor={miResumen ? `${miResumen.progreso} %` : 'Sin ruta'} detalle={miResumen ? `${miResumen.validadas} de ${miResumen.total} tareas validadas` : 'No tienes una ruta asignada'} icono={ClipboardCheck} />
        {equipo.length > 0
          ? <Indicador titulo="Mi equipo" valor={equipo.length} detalle={equipo.length === 1 ? 'persona a cargo' : 'personas a cargo'} icono={UsersRound} />
          : <Indicador titulo="Incidencias" valor={incidencias.filter((i) => i.fecha >= desdeHoy(-30)).length} detalle="en los últimos 30 días" icono={FileClock} />}
      </section>
      <div className="dos-columnas">
        <Recientes solicitudes={mias} ruta="/portal/solicitudes" />
        {equipo.length > 0
          ? <ProgresoInduccion personas={equipo} rutas={inducciones} ruta="/equipo/induccion" soloEnCurso />
          : <ProgresoInduccion personas={[usuario]} rutas={inducciones} ruta="/portal/induccion" />}
      </div>
    </>
  )
}

export function DashboardRRHH() {
  const { empleados, solicitudes, inducciones, soportes, ausencias, plantilla, configuracion, evaluaciones } = useSesion()
  const usuario = useUsuario()
  const activos = empleados.filter((e) => e.activo)
  const docs = resumenDocumental(solicitudes, soportes, configuracion, hoy())
  const alertas = alertasCobertura(Object.keys(plantilla) as Departamento[], hoy(), 14, ausencias, plantilla, configuracion)
  const criticas = alertas.filter((a) => a.cobertura.nivel === 'Crítica')
  const induccion = indicadoresInduccion(inducciones.filter((r) => activos.some((e) => e.id === r.empleadoId)), hoy())
  const nombre = (id: string) => empleados.find((e) => e.id === id)?.nombre ?? 'Sin nombre'

  return (
    <>
      <Encabezado titulo={`Hola, ${usuario.nombre.split(' ')[0]}`} texto="Este es el estado de tu organización." />
      <section className="indicadores" aria-label="Indicadores">
        <Indicador titulo="Empleados activos" valor={activos.length} detalle={`${empleados.length} fichas registradas`} icono={Users} />
        <Indicador titulo="Solicitudes pendientes" valor={solicitudes.filter((s) => s.estado === 'Pendiente').length} detalle="por revisar" icono={Clock3} />
        <Indicador titulo="Inducción" valor={`${induccion.cumplimiento} %`} detalle={`de entregas a tiempo · ${induccion.enCurso} rutas en curso, ${induccion.porValidar} por validar`} icono={ClipboardCheck} />
        <Indicador titulo="Cumplimiento documental" valor={`${docs.cumplimiento} %`} detalle={`${docs.porRevisar} por revisar, ${docs.vencidos} vencidos`} icono={FileCheck2} />
        <Indicador titulo="Evaluaciones por validar" valor={evaluaciones.filter((e) => e.estado === 'Enviada').length} detalle={`${evaluaciones.filter((e) => e.estado === 'Validada' || e.estado === 'Cerrada').length} validadas en total`} icono={Gauge} />
        <Indicador titulo="Alertas de cobertura" valor={criticas.length} detalle={`días críticos en 14 días (${alertas.length - criticas.length} en atención)`} icono={ShieldAlert} />
      </section>
      <div className="dos-columnas">
        <Recientes solicitudes={solicitudes} ruta="/rrhh/solicitudes" nombre={nombre} />
        <section className="tarjeta">
          <div className="titulo-tarjeta"><h2>Cobertura en los próximos 14 días</h2><Link to="/rrhh/calendario">Ver calendario</Link></div>
          {alertas.length === 0 ? <Vacio titulo="Cobertura adecuada" texto="Ningún departamento tiene alertas." /> : (
            <ul className="lista">{alertas.slice(0, 5).map((a) => (
              <li key={`${a.fecha}${a.departamento}`}>
                <div><strong>{a.departamento}</strong><small>{formatear(a.fecha)}: {a.cobertura.disponibles} de {a.cobertura.total} disponibles</small></div>
                <Etiqueta valor={a.cobertura.nivel} />
              </li>))}
            </ul>)}
        </section>
      </div>
      <div className="separada"><ProgresoInduccion personas={activos} rutas={inducciones} ruta="/rrhh/induccion" soloEnCurso /></div>
      <p className="suave pie-nota">Saldo propio: {textoDias(usuario.diasVacaciones)}. Tus solicitudes personales están en Mi Portal.</p>
    </>
  )
}
