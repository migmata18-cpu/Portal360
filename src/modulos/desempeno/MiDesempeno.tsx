import { Award, ClipboardCheck, Gauge, Target } from 'lucide-react'
import { Link, NavLink, useParams } from 'react-router'
import { Encabezado, Etiqueta, Indicador, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { aplicaA, definitiva, estadoObjetivo, insumosBono } from '@/dominio/desempeno'
import { formatear, hoy } from '@/utilidades/fechas'
import { ArrowLeft } from 'lucide-react'
import { DetalleEvaluacion } from './comunes'
import { numero, useCiclo } from './formato'
import { ListaObjetivos } from './Objetivos'

export function SubnavDesempeno() {
  return (
    <nav className="subnav" aria-label="Secciones de desempeño">
      <NavLink to="/portal/desempeno" end>Mi desempeño</NavLink>
      <NavLink to="/portal/objetivos" end>Mis objetivos</NavLink>
    </nav>
  )
}

/** Solo la información del propio perfil: evaluaciones, objetivos y requisitos preliminares. */
export function MiDesempeno() {
  const datos = useSesion()
  const usuario = useUsuario()
  const ciclo = useCiclo()
  const mias = datos.evaluaciones.filter((e) => e.empleadoId === usuario.id).sort((a, b) => (ciclo(b.cicloId)?.inicio ?? '').localeCompare(ciclo(a.cicloId)?.inicio ?? ''))
  const actuales = mias.filter((e) => !definitiva(e))
  const historial = mias.filter(definitiva)
  const objetivos = datos.objetivos.filter((o) => aplicaA(o, usuario))
  const insumos = insumosBono(usuario, datos, datos.configuracion, hoy())
  const ultima = insumos.evaluaciones[0]

  return (
    <>
      <Encabezado titulo="Mi desempeño" texto="Tus evaluaciones, tus resultados por indicador y tu progreso." />
      <SubnavDesempeno />
      <section className="indicadores" aria-label="Indicadores de desempeño">
        <Indicador titulo="Evaluación actual" valor={actuales[0]?.estado ?? 'Ninguna'} detalle={actuales[0] ? ciclo(actuales[0].cicloId)?.nombre ?? '' : 'Sin evaluaciones abiertas'} icono={ClipboardCheck} />
        <Indicador titulo="Última puntuación" valor={ultima ? numero(ultima.puntuacion) : '—'} detalle={ultima ? ultima.categoria : 'Sin evaluaciones validadas'} icono={Gauge} />
        <Indicador titulo="Objetivos cumplidos" valor={`${objetivos.filter((o) => estadoObjetivo(o, hoy()) === 'Cumplido').length} de ${objetivos.length}`} detalle="individuales, de cargo y de departamento" icono={Target} />
        <Indicador titulo="Requisito para bonos" valor={insumos.estado === 'Cumple la puntuación mínima' ? 'Cumple' : insumos.estado === 'Sin evaluación validada' ? 'Sin datos' : 'No cumple'} detalle={`Preliminar: mínimo ${insumos.umbral} puntos`} icono={Award} />
      </section>

      <div className="dos-columnas">
        <section className="tarjeta">
          <h2 className="subtitulo">Evaluación actual</h2>
          {actuales.length === 0 ? <Vacio titulo="Sin evaluación en curso" texto="Recursos Humanos te asignará la próxima evaluación al abrir un ciclo." /> : (
            <ul className="lista">{actuales.map((e) => (
              <li key={e.id}>
                <div><strong>{ciclo(e.cicloId)?.nombre}</strong><small>Matriz {e.matriz.nombre} · cierre {formatear(ciclo(e.cicloId)?.cierre ?? hoy())}</small><small>Verás el resultado cuando Recursos Humanos lo valide.</small></div>
                <div className="botones"><Etiqueta valor={e.estado} /><Link className="enlace-boton" to={`/portal/desempeno/${e.id}`}>Ver</Link></div>
              </li>))}
            </ul>)}
        </section>
        <section className="tarjeta">
          <h2 className="subtitulo">Requisitos preliminares para bonos</h2>
          <p><Etiqueta valor={insumos.estado} /></p>
          <ul className="lista">
            <li><span>Puntuación mínima configurada</span><strong>{insumos.umbral} puntos</strong></li>
            <li><span>Última evaluación validada</span><strong>{ultima ? `${numero(ultima.puntuacion)} puntos` : '—'}</strong></li>
            <li><span>Objetivos cumplidos</span><strong>{insumos.objetivosCumplidos.length}</strong></li>
            <li><span>Reconocimientos (cada uno cuenta una vez)</span><strong>{insumos.reconocimientos.length}</strong></li>
          </ul>
          <p className="suave pie-nota">Es solo un estado preliminar. Las condiciones adicionales y cualquier monto se definirán en la fase 2F; aquí no se aprueba ni se calcula ningún pago.</p>
        </section>
      </div>

      <section className="tarjeta separada">
        <h2 className="subtitulo">Historial de evaluaciones</h2>
        {historial.length === 0 ? <Vacio titulo="Sin evaluaciones validadas" texto="Tus resultados aparecerán aquí cuando Recursos Humanos los valide." /> : (
          <table>
            <thead><tr><th>Ciclo</th><th>Matriz</th><th>Puntuación</th><th>Categoría</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{historial.map((e) => (
              <tr key={e.id}>
                <td data-etiqueta="Ciclo">{ciclo(e.cicloId)?.nombre}</td>
                <td data-etiqueta="Matriz">{e.matriz.nombre}</td>
                <td data-etiqueta="Puntuación"><strong>{e.resultado ? numero(e.resultado.puntuacion) : '—'}</strong></td>
                <td data-etiqueta="Categoría">{e.resultado && <Etiqueta valor={e.resultado.categoria} />}</td>
                <td data-etiqueta="Estado"><Etiqueta valor={e.estado} /></td>
                <td data-etiqueta="Acciones"><Link className="enlace-boton" to={`/portal/desempeno/${e.id}`}>Ver detalle</Link></td>
              </tr>))}
            </tbody>
          </table>)}
      </section>
    </>
  )
}

export function MisObjetivos() {
  const { objetivos } = useSesion()
  const usuario = useUsuario()
  return (
    <>
      <Encabezado titulo="Mis objetivos" texto="Metas individuales, de tu cargo y de tu departamento." />
      <SubnavDesempeno />
      <ListaObjetivos objetivos={objetivos.filter((o) => aplicaA(o, usuario))} vista="personal" />
    </>
  )
}

export function MiEvaluacion() {
  const { id } = useParams()
  const { evaluaciones } = useSesion()
  const usuario = useUsuario()
  const ev = evaluaciones.find((e) => e.id === id && e.empleadoId === usuario.id)
  return (
    <>
      <Link className="volver" to="/portal/desempeno"><ArrowLeft size={16} aria-hidden />Volver a Mi desempeño</Link>
      {!ev ? <section className="tarjeta"><Vacio titulo="Evaluación no disponible" texto="La evaluación no existe o no es tuya." /></section> : <>
        <Encabezado titulo="Mi evaluación" texto={`${ev.matriz.nombre}`} />
        <DetalleEvaluacion evaluacion={ev} empleado={usuario} vista="personal" />
      </>}
    </>
  )
}
