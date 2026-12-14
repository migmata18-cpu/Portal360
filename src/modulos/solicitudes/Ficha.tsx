import { ArrowLeft, Check, CircleDot, Upload, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Encabezado, Etiqueta, Vacio } from '@/componentes/Basicos'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { diasHabiles, esLaborable } from '@/dominio/calendario'
import { coberturaDia, peorNivel } from '@/dominio/cobertura'
import { configDe } from '@/dominio/configuracion'
import { estadoDocumental, fechaLimite, puedeCargar, versiones } from '@/dominio/documentos'
import type { AccionRevision, Modo, Soporte } from '@/tipos'
import { fechasEntre, formatear, formatearHora, hoy, textoDias } from '@/utilidades/fechas'
import { tamanoLegible } from '@/utilidades/texto'
import { CargarSoporte, RevisarSoporte } from '../documentos/Modales'
import { Resolver } from './Resolver'
import { VerArchivo } from '@/componentes/VerArchivo'

export function FichaSolicitud({ modo }: { modo: Modo }) {
  const { id } = useParams()
  const { empleados, solicitudes, soportes, ausencias, plantilla, configuracion } = useSesion()
  const usuario = useUsuario()
  const gestion = modo === 'gestion'
  const [accion, setAccion] = useState<boolean | null>(null)
  const [cargar, setCargar] = useState(false)
  const [revision, setRevision] = useState<{ soporte: Soporte; accion: AccionRevision } | null>(null)
  const volver = gestion ? '/rrhh/solicitudes' : '/portal/solicitudes'
  const s = solicitudes.find((x) => x.id === id && (gestion || x.empleadoId === usuario.id))

  if (!s) {
    return (
      <div className="tarjeta centrado">
        <Vacio titulo="Solicitud no disponible" texto="No existe o no tienes permiso para verla." />
        <Link className="boton" to={volver}>Volver a solicitudes</Link>
      </div>)
  }

  const persona = empleados.find((e) => e.id === s.empleadoId)
  const nombreDe = (pid?: string) => (pid === usuario.id ? `${usuario.nombre} (tú)` : empleados.find((e) => e.id === pid)?.nombre ?? 'Recursos Humanos')
  const supervisor = empleados.find((e) => e.id === persona?.supervisorId)
  const dias = diasHabiles(s.desde, s.hasta, configuracion)
  const cfg = configDe(s.tipo, configuracion)
  const doc = estadoDocumental(s, soportes, configuracion, hoy())
  const docs = versiones(s, soportes)
  const ultimo = docs[0]
  const limite = fechaLimite(s, configuracion)
  const hermanas = s.planId ? solicitudes.filter((x) => x.planId === s.planId).sort((a, b) => a.desde.localeCompare(b.desde)) : []
  const depto = persona?.departamento
  // Cobertura para decidir: sin contar esta solicitud si ya figura como ausencia.
  const nivel = gestion && depto && s.estado === 'Pendiente'
    ? peorNivel(fechasEntre(s.desde, s.hasta).filter((f) => esLaborable(f, configuracion)).map((f) =>
        coberturaDia(depto, f, ausencias.filter((a) => a.solicitudId !== s.id), plantilla[depto] ?? 0, configuracion.umbrales[depto], 1).nivel))
    : null

  return (
    <>
      <Link className="volver" to={volver}><ArrowLeft size={16} aria-hidden />Volver a solicitudes</Link>
      <Encabezado titulo={`${s.tipo}${gestion ? ` · ${persona?.nombre ?? ''}` : ''}`} texto={`Del ${formatear(s.desde)} al ${formatear(s.hasta)} · ${textoDias(dias)}`}>
        <div className="botones">
          <Etiqueta valor={s.estado} />
          {s.urgente && <Etiqueta valor="Urgente" />}
          {cfg?.protegido && <Etiqueta valor="Protegido" />}
        </div>
      </Encabezado>
      <div className="ficha">
        <section className="tarjeta">
          <h2>Detalle</h2>
          <dl className="detalle">
            <div><dt>Empleado</dt><dd>{persona?.nombre}<small>{persona?.cargo}</small></dd></div>
            <div><dt>Departamento</dt><dd>{persona?.departamento}</dd></div>
            <div><dt>Supervisor directo</dt><dd>{supervisor?.nombre ?? 'Sin asignar'}</dd></div>
            <div><dt>Período</dt><dd>{formatear(s.desde)} al {formatear(s.hasta)}<small>{textoDias(dias)} según el calendario laboral</small></dd></div>
            <div><dt>Motivo</dt><dd>{s.motivo}</dd></div>
            <div><dt>Responsable</dt><dd>{s.resueltaPor ? nombreDe(s.resueltaPor) : 'Recursos Humanos (por resolver)'}{s.comentario && <small>Comentario: {s.comentario}</small>}</dd></div>
            {s.tipo === 'Vacaciones' && persona && (
              <div><dt>Saldo</dt><dd>{persona.diasVacaciones} días disponibles
                <small>{s.estado === 'Pendiente' ? `Quedarían ${persona.diasVacaciones - dias} si se aprueba.` : s.estado === 'Aprobada' ? 'Estos días ya se descontaron.' : 'No afecta el saldo.'}</small></dd></div>)}
            {hermanas.length > 1 && (
              <div><dt>Plan por períodos</dt><dd>Período {hermanas.findIndex((x) => x.id === s.id) + 1} de {hermanas.length}<small>Sujeto a validación legal (fase 2C).</small></dd></div>)}
            {nivel && nivel !== 'Sin datos' && <div><dt>Cobertura si se aprueba</dt><dd><Etiqueta valor={nivel} /></dd></div>}
          </dl>
          {gestion && s.estado === 'Pendiente' && s.empleadoId !== usuario.id && (
            <div className="acciones">
              <button type="button" className="boton peligro" onClick={() => setAccion(false)}><X size={18} aria-hidden />Rechazar</button>
              <button type="button" className="boton" onClick={() => setAccion(true)}><Check size={18} aria-hidden />Aprobar</button>
            </div>)}
        </section>
        <section className="tarjeta">
          <h2>Línea de tiempo</h2>
          <ol className="linea-tiempo">{s.historial.map((e, i) => (
            <li key={i}>
              <CircleDot size={16} aria-hidden />
              <div><strong>{e.accion}</strong><small>{formatearHora(e.fecha)} · {nombreDe(e.actorId)}</small>{e.detalle && <p>{e.detalle}</p>}</div>
            </li>))}
          </ol>
        </section>
      </div>
      {cfg?.requiereSoporte && (
        <section className="tarjeta separada">
          <div className="titulo-tarjeta"><h2>Soporte documental</h2>{doc ? <Etiqueta valor={doc} /> : <span className="suave">Se solicitará tras la aprobación</span>}</div>
          <p className="suave">Documento: {cfg.documento}.{limite && ` Plazo: hasta el ${formatear(limite)}.`}</p>
          {docs.length > 0 && (
            <ul className="lista">{docs.map((d) => (
              <li key={d.id}>
                <div><strong>{d.archivo.nombre}<VerArchivo archivo={d.archivo} /></strong><small>Versión {d.version} · {tamanoLegible(d.archivo.tamano)} · {formatearHora(d.cargadoEn)}{d.fueraDePlazo ? ' · fuera de plazo' : ''}</small>{d.observacion && <small>RR. HH.: {d.observacion}</small>}</div>
                <Etiqueta valor={d.estado} />
              </li>))}
            </ul>)}
          <div className="acciones">
            {!gestion && puedeCargar(s, configuracion, hoy()) && (!ultimo || ultimo.estado === 'Rechazado') && (
              <button type="button" className="boton" onClick={() => setCargar(true)}><Upload size={18} aria-hidden />{ultimo ? 'Volver a presentar' : 'Cargar soporte'}</button>)}
            {gestion && ultimo && ultimo.empleadoId !== usuario.id && (ultimo.estado === 'Cargado' || ultimo.estado === 'En revisión') && <>
              {ultimo.estado === 'Cargado' && <button type="button" className="boton secundario" onClick={() => setRevision({ soporte: ultimo, accion: 'iniciar' })}>Iniciar revisión</button>}
              <button type="button" className="boton peligro" onClick={() => setRevision({ soporte: ultimo, accion: 'rechazar' })}>Rechazar soporte</button>
              <button type="button" className="boton" onClick={() => setRevision({ soporte: ultimo, accion: 'validar' })}>Validar soporte</button>
            </>}
          </div>
        </section>)}
      {accion !== null && <Resolver solicitud={s} aprobar={accion} nombre={persona?.nombre ?? ''} cerrar={() => setAccion(null)} />}
      {cargar && <CargarSoporte solicitud={s} cerrar={() => setCargar(false)} />}
      {revision && <RevisarSoporte {...revision} cerrar={() => setRevision(null)} />}
    </>
  )
}
