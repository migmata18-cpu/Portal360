import { CalendarCheck, CalendarPlus, Check, Clock3, Eye, FilePlus2, Hourglass, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink } from 'react-router'
import { Buscador, Encabezado, Etiqueta, Filtro, Indicador, Persona, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { categoriaDe, DEPARTAMENTOS, TIPOS_PERMISO, TIPOS_SOLICITUD } from '@/datos/catalogos'
import { diasHabiles } from '@/dominio/calendario'
import { estadoDocumental } from '@/dominio/documentos'
import { comprometidos } from '@/dominio/solicitudes'
import type { Categoria, Modo, Solicitud } from '@/tipos'
import { formatear, hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { MiFichaVacacional } from '@/modulos/vacaciones/MiFicha'
import { AsistentePermiso, AsistenteVacaciones } from './Asistente'
import { Resolver } from './Resolver'

type Vista = 'todas' | Categoria

const VISTAS: [Vista, string, string][] = [
  ['todas', 'Mis solicitudes', '/portal/solicitudes'],
  ['Vacaciones', 'Mis vacaciones', '/portal/vacaciones'],
  ['Permiso', 'Mis permisos', '/portal/permisos'],
]

export function SubnavSolicitudes() {
  return (
    <nav className="subnav" aria-label="Tipo de solicitud">
      {VISTAS.map(([, texto, ruta]) => <NavLink key={ruta} to={ruta} end>{texto}</NavLink>)}
    </nav>
  )
}

export function Solicitudes({ modo, vista = 'todas' }: { modo: Modo; vista?: Vista }) {
  const { empleados, solicitudes, soportes, configuracion } = useSesion()
  const usuario = useUsuario()
  const gestion = modo === 'gestion'
  const [asistente, setAsistente] = useState<Categoria | null>(null)
  const [accion, setAccion] = useState<{ solicitud: Solicitud; aprobar: boolean } | null>(null)
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState('')
  const [tipo, setTipo] = useState('')
  const [categoria, setCategoria] = useState('')
  const [depto, setDepto] = useState('')
  const empleado = (id: string) => empleados.find((e) => e.id === id)
  const nombre = (id: string) => empleado(id)?.nombre ?? 'Sin nombre'
  const ruta = (s: Solicitud) => `${gestion ? '/rrhh' : '/portal'}/solicitudes/${s.id}`
  const cat = gestion ? (categoria as Vista) || 'todas' : vista

  const visibles = solicitudes
    .filter((s) => (gestion || s.empleadoId === usuario.id)
      && (cat === 'todas' || categoriaDe(s.tipo) === cat)
      && (!gestion || normalizar(nombre(s.empleadoId)).includes(normalizar(texto)))
      && (!depto || empleado(s.empleadoId)?.departamento === depto)
      && (!estado || s.estado === estado) && (!tipo || s.tipo === tipo))
    .sort((a, b) => Number(b.estado === 'Pendiente') - Number(a.estado === 'Pendiente') || b.creada.localeCompare(a.creada))

  const tipos = cat === 'Vacaciones' ? [] : cat === 'Permiso' ? TIPOS_PERMISO : TIPOS_SOLICITUD
  const titulo = gestion ? 'Permisos y vacaciones' : VISTAS.find(([v]) => v === vista)![1]
  const mias = solicitudes.filter((s) => s.empleadoId === usuario.id)

  return (
    <>
      <Encabezado titulo={titulo} texto={gestion ? 'Revisa, filtra y responde las solicitudes del personal.' : 'Consulta el estado de tus solicitudes y abre cada ficha.'}>
        {!gestion && <div className="botones">
          {vista !== 'Permiso' && <button type="button" className="boton" onClick={() => setAsistente('Vacaciones')}><CalendarPlus size={18} aria-hidden />Planificar vacaciones</button>}
          {vista !== 'Vacaciones' && <button type="button" className={vista === 'todas' ? 'boton secundario' : 'boton'} onClick={() => setAsistente('Permiso')}><FilePlus2 size={18} aria-hidden />Solicitar permiso</button>}
        </div>}
      </Encabezado>
      {!gestion && <SubnavSolicitudes />}
      {!gestion && vista === 'Vacaciones' && (
        <section className="indicadores tres" aria-label="Saldo de vacaciones">
          <Indicador titulo="Saldo disponible" valor={usuario.diasVacaciones} detalle="días hábiles (saldo operativo registrado)" icono={CalendarCheck} />
          <Indicador titulo="En solicitudes pendientes" valor={comprometidos(mias, configuracion)} detalle="días comprometidos" icono={Hourglass} />
          <Indicador titulo="Por disfrutar" valor={mias.filter((s) => s.tipo === 'Vacaciones' && s.estado === 'Aprobada' && s.hasta >= hoy()).length} detalle="períodos aprobados" icono={Clock3} />
        </section>)}
      {!gestion && vista === 'Vacaciones' && <MiFichaVacacional />}
      <section className="tarjeta">
        <div className="filtros">
          {gestion && <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />}
          {gestion && <Filtro nombre="Categoría" todos="Vacaciones y permisos" opciones={['Vacaciones', 'Permiso']} valor={categoria} cambiar={(v) => { setCategoria(v); setTipo('') }} />}
          {gestion && <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={DEPARTAMENTOS} valor={depto} cambiar={setDepto} />}
          <Filtro nombre="Estado" todos="Todos los estados" opciones={['Pendiente', 'Aprobada', 'Rechazada']} valor={estado} cambiar={setEstado} />
          {tipos.length > 0 && <Filtro nombre="Tipo" todos="Todos los tipos" opciones={tipos} valor={tipo} cambiar={setTipo} />}
        </div>
        <p className="conteo" role="status">{visibles.length} {visibles.length === 1 ? 'solicitud' : 'solicitudes'}</p>
        {visibles.length === 0 ? <Vacio titulo="Sin solicitudes" texto="No hay solicitudes que coincidan." /> : (
          <table>
            <thead><tr>{gestion && <th>Empleado</th>}<th>Tipo</th><th>Período</th><th>Estado</th><th>Soporte</th><th>Acciones</th></tr></thead>
            <tbody>{visibles.map((s) => {
              const doc = estadoDocumental(s, soportes, configuracion, hoy())
              return (
                <tr key={s.id}>
                  {gestion && <td data-etiqueta="Empleado"><Persona nombre={nombre(s.empleadoId)} detalle={empleado(s.empleadoId)?.departamento} /></td>}
                  <td data-etiqueta="Tipo"><div>{s.tipo}{s.urgente && <> <Etiqueta valor="Urgente" /></>}</div></td>
                  <td data-etiqueta="Período"><div>{formatear(s.desde)} al {formatear(s.hasta)}<small>{diasHabiles(s.desde, s.hasta, configuracion)} días hábiles</small></div></td>
                  <td data-etiqueta="Estado"><Etiqueta valor={s.estado} /></td>
                  <td data-etiqueta="Soporte">{doc ? <Etiqueta valor={doc} /> : <span className="suave">Tras la aprobación</span>}</td>
                  <td data-etiqueta="Acciones"><div className="botones">
                    <Link className="icono" to={ruta(s)} title="Ver ficha" aria-label={`Ver ficha de ${s.tipo} de ${nombre(s.empleadoId)}`}><Eye size={18} /></Link>
                    {gestion && s.estado === 'Pendiente' && s.empleadoId !== usuario.id && <>
                      <button type="button" className="icono" title="Aprobar" aria-label={`Aprobar solicitud de ${nombre(s.empleadoId)}`} onClick={() => setAccion({ solicitud: s, aprobar: true })}><Check size={18} /></button>
                      <button type="button" className="icono" title="Rechazar" aria-label={`Rechazar solicitud de ${nombre(s.empleadoId)}`} onClick={() => setAccion({ solicitud: s, aprobar: false })}><X size={18} /></button>
                    </>}
                  </div></td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      {asistente === 'Vacaciones' && <AsistenteVacaciones cerrar={() => setAsistente(null)} />}
      {asistente === 'Permiso' && <AsistentePermiso cerrar={() => setAsistente(null)} />}
      {accion && <Resolver {...accion} nombre={nombre(accion.solicitud.empleadoId)} cerrar={() => setAccion(null)} />}
    </>
  )
}
