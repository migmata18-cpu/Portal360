import { ClipboardCheck, Eye, FileCheck2, FileClock, FileWarning, FileX2, Search, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Buscador, Encabezado, Etiqueta, Filtro, Indicador, Persona, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { configDe } from '@/dominio/configuracion'
import { estadoDocumental, fechaLimite, necesitaAccion, puedeCargar, resumenDocumental, versiones } from '@/dominio/documentos'
import type { AccionRevision, EstadoDocumental, Modo, Solicitud, Soporte } from '@/tipos'
import { formatear, hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { CargarSoporte, RevisarSoporte } from './Modales'
import { VerArchivo } from '@/componentes/VerArchivo'

const ESTADOS: EstadoDocumental[] = ['Pendiente', 'Cargado', 'En revisión', 'Validado', 'Rechazado', 'Vencido']

export function Documentos({ modo }: { modo: Modo }) {
  const { empleados, solicitudes, soportes, configuracion } = useSesion()
  const usuario = useUsuario()
  const gestion = modo === 'gestion'
  const [cargando, setCargando] = useState<Solicitud | null>(null)
  const [revision, setRevision] = useState<{ soporte: Soporte; accion: AccionRevision } | null>(null)
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState(gestion ? '' : '')
  const [depto, setDepto] = useState('')
  const empleado = (id: string) => empleados.find((e) => e.id === id)

  const propias = gestion ? solicitudes : solicitudes.filter((s) => s.empleadoId === usuario.id)
  const filas = propias
    .map((s) => ({ s, estado: estadoDocumental(s, soportes, configuracion, hoy()), ultimo: versiones(s, soportes)[0] }))
    .filter((f) => f.estado && f.estado !== 'No requerido')
  const resumen = resumenDocumental(propias, soportes, configuracion, hoy())
  const visibles = filas
    .filter(({ s, estado: e }) => (!estado || e === estado)
      && (!gestion || normalizar(empleado(s.empleadoId)?.nombre ?? '').includes(normalizar(texto)))
      && (!depto || empleado(s.empleadoId)?.departamento === depto))
    .sort((a, b) => (fechaLimite(a.s, configuracion) ?? '').localeCompare(fechaLimite(b.s, configuracion) ?? ''))
  const atender = filas.filter((f) => necesitaAccion(f.estado))

  return (
    <>
      <Encabezado titulo={gestion ? 'Revisión de documentos' : 'Mis documentos'} texto={gestion ? 'Valida los soportes de los permisos y sigue el cumplimiento.' : 'Soportes que justifican tus permisos aprobados.'} />
      <section className="indicadores" aria-label="Cumplimiento documental">
        <Indicador titulo="Cumplimiento" valor={`${resumen.cumplimiento} %`} detalle={`${resumen.validados} de ${resumen.requeridos} validados`} icono={FileCheck2} />
        <Indicador titulo="Por revisar" valor={resumen.porRevisar} detalle={gestion ? 'esperan tu revisión' : 'en manos de RR. HH.'} icono={Search} />
        <Indicador titulo="Pendientes o rechazados" valor={resumen.pendientes + resumen.rechazados} detalle="dentro del plazo" icono={FileClock} />
        <Indicador titulo="Vencidos" valor={resumen.vencidos} detalle="fuera de plazo" icono={FileX2} />
      </section>
      {!gestion && atender.length > 0 && (
        <p className="alerta"><FileWarning size={18} aria-hidden />Tienes {atender.length === 1 ? '1 soporte que requiere' : `${atender.length} soportes que requieren`} tu atención. Tus solicitudes nuevas no se bloquean por esto.</p>)}
      {gestion && <p className="nota">Los soportes pendientes generan alertas, pero nunca bloquean permisos médicos, urgentes ni protegidos.</p>}
      <section className="tarjeta">
        <div className="filtros">
          {gestion && <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />}
          {gestion && <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={DEPARTAMENTOS} valor={depto} cambiar={setDepto} />}
          <Filtro nombre="Estado del soporte" todos="Todos los estados" opciones={ESTADOS} valor={estado} cambiar={setEstado} />
        </div>
        {visibles.length === 0 ? <Vacio titulo="Sin documentos" texto={gestion ? 'No hay soportes que coincidan.' : 'Ninguno de tus permisos aprobados requiere soportes.'} /> : (
          <table>
            <thead><tr>{gestion && <th>Empleado</th>}<th>Permiso</th><th>Documento</th><th>Estado</th><th>Plazo</th><th>Acciones</th></tr></thead>
            <tbody>{visibles.map(({ s, estado: e, ultimo }) => {
              const limite = fechaLimite(s, configuracion)
              const nombre = empleado(s.empleadoId)?.nombre ?? 'Sin nombre'
              return (
                <tr key={s.id}>
                  {gestion && <td data-etiqueta="Empleado"><Persona nombre={nombre} detalle={empleado(s.empleadoId)?.departamento} /></td>}
                  <td data-etiqueta="Permiso"><div>{s.tipo}<small>{formatear(s.desde)} al {formatear(s.hasta)}</small></div></td>
                  <td data-etiqueta="Documento"><div>{ultimo ? <>{`${ultimo.archivo.nombre} (v${ultimo.version})`}<VerArchivo archivo={ultimo.archivo} /></> : <span className="suave">{configDe(s.tipo, configuracion)?.documento}</span>}
                    {ultimo?.observacion && <small>RR. HH.: {ultimo.observacion}</small>}{ultimo?.fueraDePlazo && <small>Enviado fuera de plazo</small>}</div></td>
                  <td data-etiqueta="Estado">{e && <Etiqueta valor={e} />}</td>
                  <td data-etiqueta="Plazo">{limite ? formatear(limite) : '—'}</td>
                  <td data-etiqueta="Acciones"><div className="botones">
                    <Link className="icono" to={`${gestion ? '/rrhh' : '/portal'}/solicitudes/${s.id}`} title="Ver ficha" aria-label={`Ver ficha del permiso de ${nombre}`}><Eye size={18} /></Link>
                    {!gestion && puedeCargar(s, configuracion, hoy()) && (!ultimo || ultimo.estado === 'Rechazado') && (
                      <button type="button" className="boton compacto" onClick={() => setCargando(s)}><Upload size={16} aria-hidden />{ultimo ? 'Volver a presentar' : 'Cargar'}</button>)}
                    {gestion && ultimo && ultimo.empleadoId !== usuario.id && ultimo.estado === 'Cargado' && (
                      <button type="button" className="boton compacto secundario" onClick={() => setRevision({ soporte: ultimo, accion: 'iniciar' })}><ClipboardCheck size={16} aria-hidden />Revisar</button>)}
                    {gestion && ultimo && ultimo.empleadoId !== usuario.id && (ultimo.estado === 'Cargado' || ultimo.estado === 'En revisión') && <>
                      <button type="button" className="boton compacto" onClick={() => setRevision({ soporte: ultimo, accion: 'validar' })}>Validar</button>
                      <button type="button" className="boton compacto peligro" onClick={() => setRevision({ soporte: ultimo, accion: 'rechazar' })}>Rechazar</button>
                    </>}
                  </div></td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      {cargando && <CargarSoporte solicitud={cargando} cerrar={() => setCargando(null)} />}
      {revision && <RevisarSoporte {...revision} cerrar={() => setRevision(null)} />}
    </>
  )
}
