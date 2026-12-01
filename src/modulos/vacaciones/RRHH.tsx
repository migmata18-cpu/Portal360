import { ArrowLeft, CalendarClock, CalendarPlus, Calculator, CircleAlert, Coins, Palmtree, Save, Scale, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, NavLink, useParams, useSearchParams } from 'react-router'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Indicador, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { diasHabiles, esLaborable } from '@/dominio/calendario'
import { tasaVigente } from '@/dominio/bonos'
import {
  antiguedad, calcularVacaciones, calendarioDe, condicionesEn, fechasDisfrute, MINIMOS_LEGALES, textoAntiguedad, validarParametros,
} from '@/dominio/vacaciones'
import { useNombreActor } from '@/modulos/induccion/useNombreActor'
import type { Empleado, ModalidadSalarial, Moneda, MotivoPostergacion, ParametrosVacacionales } from '@/tipos'
import { formatear, formatearHora, hoy, sumarDias } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { AvisoReferencial, DesgloseVacacional, TablaPeriodos } from './comunes'
import { dinero, fichaDe } from './formato'

export function SubnavVacaciones() {
  return (
    <nav className="subnav" aria-label="Secciones de vacaciones">
      <NavLink to="/rrhh/vacaciones" end>Fichas</NavLink>
      <NavLink to="/rrhh/vacaciones/simulador" end>Simulador</NavLink>
      <NavLink to="/rrhh/vacaciones/presupuesto" end>Presupuesto</NavLink>
      <NavLink to="/rrhh/vacaciones/planificacion" end>Planificación</NavLink>
      <NavLink to="/rrhh/vacaciones/alertas" end>Alertas</NavLink>
      <NavLink to="/rrhh/vacaciones/historial" end>Historial</NavLink>
      <NavLink to="/rrhh/vacaciones/parametros" end>Parámetros</NavLink>
    </nav>
  )
}

function useFichas() {
  const d = useSesion()
  return d.empleados.filter((e) => e.activo).map((e) => ({ empleado: e, ...fichaDe(d, e) }))
}

const ESTADOS_FICHA = ['Con alertas', 'Diferencia de saldo', 'Pendiente de información', 'Al día']
const estadosDe = (f: ReturnType<typeof useFichas>[number]) => [
  ...(f.saldos.alertas.length ? ['Con alertas'] : []),
  ...(f.saldos.disponibles !== f.empleado.diasVacaciones ? ['Diferencia de saldo'] : []),
  ...(f.estimacion.estado === 'Pendiente de información' ? ['Pendiente de información'] : []),
]

export function FichasVacacionales() {
  const fichas = useFichas()
  const [texto, setTexto] = useState('')
  const [depto, setDepto] = useState('')
  const [estado, setEstado] = useState('')
  const lista = fichas.filter((f) => {
    const es = estadosDe(f)
    return normalizar(f.empleado.nombre).includes(normalizar(texto)) && (!depto || f.empleado.departamento === depto)
      && (!estado || (estado === 'Al día' ? es.length === 0 : es.includes(estado)))
  })
  return (
    <>
      <Encabezado titulo="Vacaciones (LOTTT)" texto="Fichas vacacionales, períodos causados, compensación y estimaciones referenciales." />
      <SubnavVacaciones />
      <AvisoReferencial />
      <section className="indicadores" aria-label="Resumen">
        <Indicador titulo="Fichas" valor={fichas.length} detalle="personas activas" icono={Users} />
        <Indicador titulo="Con alertas" valor={fichas.filter((f) => f.saldos.alertas.length).length} detalle="plazos, acumulación o anticipos" icono={CircleAlert} />
        <Indicador titulo="Saldos por conciliar" valor={fichas.filter((f) => f.saldos.disponibles !== f.empleado.diasVacaciones).length} detalle="registrado distinto del calculado" icono={Scale} />
        <Indicador titulo="Pendientes de información" valor={fichas.filter((f) => f.estimacion.estado !== 'Calculado').length} detalle="faltan salarios o condiciones" icono={Calculator} />
      </section>
      <section className="tarjeta">
        <div className="filtros">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />
          <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={[...DEPARTAMENTOS]} valor={depto} cambiar={setDepto} />
          <Filtro nombre="Estado" todos="Todos los estados" opciones={ESTADOS_FICHA} valor={estado} cambiar={setEstado} />
        </div>
        {lista.length === 0 ? <Vacio titulo="Sin fichas" texto="No hay fichas con esos filtros." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Antigüedad</th><th>Períodos</th><th>Disponibles (LOTTT)</th><th>Saldo registrado</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{lista.map((f) => (
              <tr key={f.empleado.id}>
                <td data-etiqueta="Persona"><Persona nombre={f.empleado.nombre} detalle={`${f.empleado.cargo} · ${f.empleado.departamento}`} /></td>
                <td data-etiqueta="Antigüedad">{textoAntiguedad(antiguedad(f.empleado.ingreso, hoy()))}</td>
                <td data-etiqueta="Períodos">{f.saldos.periodos.length}</td>
                <td data-etiqueta="Disponibles"><strong>{f.saldos.disponibles}</strong></td>
                <td data-etiqueta="Saldo registrado">{f.empleado.diasVacaciones}</td>
                <td data-etiqueta="Estado"><div className="botones">{estadosDe(f).length ? estadosDe(f).map((x) => <Etiqueta key={x} valor={x} />) : <Etiqueta valor="Al día" />}</div></td>
                <td data-etiqueta="Acciones"><Link className="enlace-boton" to={`/rrhh/vacaciones/ficha/${f.empleado.id}`}>Ver ficha</Link></td>
              </tr>))}
            </tbody>
          </table>)}
      </section>
    </>
  )
}

/* ---------- Ficha individual ---------- */

function Condiciones({ empleado, cerrar }: { empleado: Empleado; cerrar: () => void }) {
  const { compensaciones, guardarCondiciones, avisar } = useSesion()
  const actual = condicionesEn(compensaciones.find((c) => c.empleadoId === empleado.id), hoy())
  const [f, setF] = useState({
    vigenteDesde: hoy(), modalidad: actual?.modalidad ?? 'Salario fijo mensual' as ModalidadSalarial, moneda: actual?.moneda ?? 'Bs.' as Moneda,
    diasAdicionalesVacaciones: String(actual?.diasAdicionalesVacaciones ?? 0), diasAdicionalesBono: String(actual?.diasAdicionalesBono ?? 0), convenio: actual?.convenio ?? '',
    alimentacionMensual: actual?.alimentacionMensual?.toString() ?? '', comidaAlojamientoMensual: actual?.comidaAlojamientoMensual?.toString() ?? '',
  })
  const { enviando, error, enviar } = useEnvio()
  const n = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await enviar(() => guardarCondiciones(empleado.id, {
      ...f, diasAdicionalesVacaciones: Number(f.diasAdicionalesVacaciones), diasAdicionalesBono: Number(f.diasAdicionalesBono),
      alimentacionMensual: n(f.alimentacionMensual), comidaAlojamientoMensual: n(f.comidaAlojamientoMensual),
    }))
    if (ok) { avisar('Condiciones registradas.'); cerrar() }
  }
  return (
    <Modal titulo="Actualizar condiciones de compensación" cerrar={cerrar} ancho>
      <form noValidate onSubmit={guardar}>
        <p className="nota secundaria">Se agrega un registro con su fecha de vigencia; los anteriores se conservan. Usa solo datos ficticios en esta demostración.</p>
        <div className="campos">
          <Campo etiqueta="Vigente desde"><input type="date" value={f.vigenteDesde} onChange={(e) => setF({ ...f, vigenteDesde: e.target.value })} /></Campo>
          <Campo etiqueta="Modalidad salarial"><select value={f.modalidad} onChange={(e) => setF({ ...f, modalidad: e.target.value as ModalidadSalarial })}>{(['Salario fijo mensual', 'Comisión', 'Unidad de obra', 'Pieza', 'Destajo'] as const).map((m) => <option key={m}>{m}</option>)}</select></Campo>
          <Campo etiqueta="Moneda"><select value={f.moneda} onChange={(e) => setF({ ...f, moneda: e.target.value as Moneda })}><option>Bs.</option><option>USD</option></select></Campo>
          <Campo etiqueta="Convenio colectivo (opcional)"><input maxLength={120} value={f.convenio} onChange={(e) => setF({ ...f, convenio: e.target.value })} /></Campo>
          <Campo etiqueta="Días adicionales de vacaciones"><input type="number" min={0} max={30} value={f.diasAdicionalesVacaciones} onChange={(e) => setF({ ...f, diasAdicionalesVacaciones: e.target.value })} /></Campo>
          <Campo etiqueta="Días adicionales de bono vacacional"><input type="number" min={0} max={30} value={f.diasAdicionalesBono} onChange={(e) => setF({ ...f, diasAdicionalesBono: e.target.value })} /></Campo>
          <Campo etiqueta="Beneficio de alimentación mensual (opcional)"><input inputMode="decimal" value={f.alimentacionMensual} onChange={(e) => setF({ ...f, alimentacionMensual: e.target.value })} /></Campo>
          <Campo etiqueta="Comida o alojamiento mensual (art. 193, opcional)"><input inputMode="decimal" value={f.comidaAlojamientoMensual} onChange={(e) => setF({ ...f, comidaAlojamientoMensual: e.target.value })} /></Campo>
        </div>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar condiciones</button></div>
      </form>
    </Modal>
  )
}

function Salario({ empleado, cerrar }: { empleado: Empleado; cerrar: () => void }) {
  const { registrarSalario, avisar } = useSesion()
  const [f, setF] = useState({ mes: sumarDias(`${hoy().slice(0, 7)}-01`, -1).slice(0, 7), monto: '', nota: '' })
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (await enviar(() => registrarSalario(empleado.id, f.mes, Number(f.monto.replace(',', '.')), f.nota))) { avisar('Salario registrado.'); cerrar() }
  }
  return (
    <Modal titulo="Registrar salario normal mensual" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p className="nota secundaria">Salario normal devengado en el mes (art. 104). Si el mes ya existe, se agrega una corrección con su motivo y el registro anterior se conserva.</p>
        <div className="campos">
          <Campo etiqueta="Mes"><input type="month" max={hoy().slice(0, 7)} value={f.mes} onChange={(e) => setF({ ...f, mes: e.target.value })} /></Campo>
          <Campo etiqueta="Monto"><input inputMode="decimal" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} /></Campo>
        </div>
        <Campo etiqueta="Nota o motivo de corrección"><input maxLength={160} value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Registrar</button></div>
      </form>
    </Modal>
  )
}

function Postergar({ empleado, periodos, cerrar }: { empleado: Empleado; periodos: number[]; cerrar: () => void }) {
  const { registrarPostergacion, avisar } = useSesion()
  const [f, setF] = useState({ periodo: periodos[0] ?? 1, motivo: 'Acumulación (art. 199)' as MotivoPostergacion, justificacion: '', solicitadaPorTrabajador: false })
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (await enviar(() => registrarPostergacion({ empleadoId: empleado.id, ...f }))) { avisar('Postergación registrada.'); cerrar() }
  }
  return (
    <Modal titulo="Registrar postergación o acumulación" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p className="nota">Art. 199: a solicitud del trabajador puede acumularse hasta dos períodos, o postergarse o adelantarse para coincidir con las vacaciones escolares.</p>
        <div className="campos">
          <Campo etiqueta="Período"><select value={f.periodo} onChange={(e) => setF({ ...f, periodo: Number(e.target.value) })}>{periodos.map((p) => <option key={p} value={p}>Año {p}</option>)}</select></Campo>
          <Campo etiqueta="Motivo"><select value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value as MotivoPostergacion })}><option>Acumulación (art. 199)</option><option>Vacaciones escolares (art. 199)</option></select></Campo>
        </div>
        <Campo etiqueta="Justificación"><textarea rows={2} maxLength={300} value={f.justificacion} onChange={(e) => setF({ ...f, justificacion: e.target.value })} /></Campo>
        <label className="casilla"><input type="checkbox" checked={f.solicitadaPorTrabajador} onChange={(e) => setF({ ...f, solicitadaPorTrabajador: e.target.checked })} />La persona lo solicitó por escrito</label>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Registrar</button></div>
      </form>
    </Modal>
  )
}

function Conciliar({ empleado, calculado, cerrar }: { empleado: Empleado; calculado: number; cerrar: () => void }) {
  const { conciliarSaldo, avisar } = useSesion()
  const [motivo, setMotivo] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (await enviar(() => conciliarSaldo(empleado.id, motivo))) { avisar('Saldo conciliado.'); cerrar() }
  }
  return (
    <Modal titulo="Conciliar saldo" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p>El saldo operativo pasará de <strong>{empleado.diasVacaciones}</strong> a <strong>{calculado}</strong> días (calculado por períodos causados). El valor anterior queda registrado.</p>
        <Campo etiqueta="Motivo"><textarea rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Conciliar</button></div>
      </form>
    </Modal>
  )
}

export function FichaVacacional() {
  const { id } = useParams()
  const d = useSesion()
  const usuario = useUsuario()
  const nombre = useNombreActor(usuario)
  const [modal, setModal] = useState<'condiciones' | 'salario' | 'postergar' | 'conciliar' | null>(null)
  const empleado = d.empleados.find((e) => e.id === id)
  const volver = <Link className="volver" to="/rrhh/vacaciones"><ArrowLeft size={16} aria-hidden />Volver a las fichas</Link>
  if (!empleado) return <>{volver}<section className="tarjeta"><Vacio titulo="Ficha no disponible" texto="La persona no existe." /></section></>
  const { saldos, compensacion, estimacion, periodo } = fichaDe(d, empleado)
  const propia = empleado.id === usuario.id
  const cond = condicionesEn(compensacion, hoy())
  const salarios = [...(compensacion?.salarios ?? [])].sort((a, b) => b.mes.localeCompare(a.mes) || b.registradoEn.localeCompare(a.registradoEn))
  const estimaciones = d.estimaciones.filter((x) => x.entrada.empleadoId === empleado.id)

  return (
    <>
      {volver}
      <Encabezado titulo={`Ficha vacacional de ${empleado.nombre}`} texto={`${empleado.cargo} · ${empleado.departamento} · ingreso ${formatear(empleado.ingreso)}`}>
        {!propia && <div className="botones">
          <Link className="boton" to={`/rrhh/vacaciones/simulador?persona=${empleado.id}`}><Calculator size={18} aria-hidden />Simular</Link>
          <button type="button" className="boton secundario" onClick={() => setModal('postergar')} disabled={!saldos.periodos.length}><CalendarPlus size={18} aria-hidden />Postergación</button>
        </div>}
      </Encabezado>
      {propia && <p className="nota separada-abajo">Es tu propia ficha: otra persona de Recursos Humanos debe gestionarla.</p>}
      <AvisoReferencial />
      <section className="indicadores" aria-label="Resumen">
        <Indicador titulo="Antigüedad" valor={antiguedad(empleado.ingreso, hoy()).anios} detalle={textoAntiguedad(antiguedad(empleado.ingreso, hoy()))} icono={CalendarClock} />
        <Indicador titulo="Días causados" valor={saldos.causados} detalle={`${saldos.periodos.length} períodos`} icono={Palmtree} />
        <Indicador titulo="Disponibles (LOTTT)" valor={saldos.disponibles} detalle={`${saldos.disfrutados} disfrutados · ${saldos.programados} programados · ${saldos.comprometidos} en solicitudes`} icono={Scale} />
        <Indicador titulo="Saldo registrado" valor={empleado.diasVacaciones} detalle={empleado.diasVacaciones === saldos.disponibles ? 'coincide con el calculado' : 'difiere del calculado'} icono={Coins} />
      </section>
      {saldos.alertas.map((a) => <p key={a} className="alerta">{a}</p>)}
      {empleado.diasVacaciones !== saldos.disponibles && !propia && (
        <p className="nota"><span>El saldo operativo ({empleado.diasVacaciones}) no coincide con el calculado por períodos ({saldos.disponibles}). <button type="button" className="enlace-boton" onClick={() => setModal('conciliar')}>Conciliar saldo</button></span></p>)}
      <section className="tarjeta separada-abajo">
        <h2 className="subtitulo">Períodos causados</h2>
        <TablaPeriodos saldos={saldos} />
        {d.postergaciones.filter((x) => x.empleadoId === empleado.id).map((x) => (
          <p key={x.id} className="suave pie-nota">Período {x.periodo}: {x.motivo}. {x.justificacion} ({nombre(x.registradaPor)}, {formatearHora(x.fecha)})</p>))}
      </section>
      <div className="dos-columnas">
        <section className="tarjeta">
          <div className="titulo-tarjeta"><h2 className="subtitulo">Compensación vigente</h2>{!propia && <button type="button" className="enlace-boton" onClick={() => setModal('condiciones')}>Actualizar</button>}</div>
          {!cond ? <p className="suave">Sin condiciones registradas: Pendiente de información.</p> : (
            <dl className="detalle">
              <div><dt>Modalidad</dt><dd>{cond.modalidad} ({cond.moneda})</dd></div>
              <div><dt>Vigente desde</dt><dd>{formatear(cond.vigenteDesde)}</dd></div>
              <div><dt>Días adicionales</dt><dd>{cond.diasAdicionalesVacaciones} de vacaciones · {cond.diasAdicionalesBono} de bono</dd></div>
              <div><dt>Convenio</dt><dd>{cond.convenio || 'No aplica'}</dd></div>
              <div><dt>Alimentación</dt><dd>{cond.alimentacionMensual === null ? 'Sin monto registrado' : dinero(cond.alimentacionMensual, cond.moneda)} (no forma parte del salario normal, art. 105)</dd></div>
              <div><dt>Comida o alojamiento</dt><dd>{cond.comidaAlojamientoMensual === null ? 'No aplica' : dinero(cond.comidaAlojamientoMensual, cond.moneda)}</dd></div>
              <div><dt>Historial</dt><dd>{compensacion?.condiciones.length} registros con fecha de vigencia</dd></div>
            </dl>)}
        </section>
        <section className="tarjeta">
          <div className="titulo-tarjeta"><h2 className="subtitulo">Historial salarial</h2>{!propia && <button type="button" className="enlace-boton" onClick={() => setModal('salario')}>Registrar salario</button>}</div>
          {salarios.length === 0 ? <p className="suave">Sin salarios registrados: Pendiente de información.</p> : (
            <ul className="lista">{salarios.map((s, i) => (
              <li key={`${s.mes}-${i}`}><div><strong>{s.mes}</strong><small>{s.nota} · {nombre(s.registradoPor)}</small></div><span>{dinero(s.monto, cond?.moneda ?? 'Bs.')}</span></li>))}
            </ul>)}
          {compensacion?.ajustesSaldo.map((a, i) => <p key={i} className="suave pie-nota">Saldo conciliado de {a.anterior} a {a.nuevo} días: {a.motivo} ({nombre(a.actorId)}, {formatearHora(a.fecha)})</p>)}
        </section>
      </div>
      <section className="tarjeta separada">
        <h2 className="subtitulo">Estimación del período {periodo}</h2>
        <DesgloseVacacional calculo={estimacion} tasa={tasaVigente(d.tasas, hoy())} />
      </section>
      {estimaciones.length > 0 && <section className="tarjeta separada"><h2 className="subtitulo">Estimaciones revisadas</h2><ListaEstimaciones lista={estimaciones} /></section>}
      {modal === 'condiciones' && <Condiciones empleado={empleado} cerrar={() => setModal(null)} />}
      {modal === 'salario' && <Salario empleado={empleado} cerrar={() => setModal(null)} />}
      {modal === 'postergar' && <Postergar empleado={empleado} periodos={saldos.periodos.filter((p) => p.pendientes > 0 && !p.postergado).map((p) => p.numero)} cerrar={() => setModal(null)} />}
      {modal === 'conciliar' && <Conciliar empleado={empleado} calculado={saldos.disponibles} cerrar={() => setModal(null)} />}
    </>
  )
}

/* ---------- Simulador ---------- */

export function SimuladorVacaciones() {
  const d = useSesion()
  const usuario = useUsuario()
  const [params] = useSearchParams()
  const [empleadoId, setEmpleadoId] = useState(params.get('persona') ?? '')
  const empleado = d.empleados.find((e) => e.id === empleadoId && e.activo)
  const ficha = empleado ? fichaDe(d, empleado) : null
  const [periodo, setPeriodo] = useState<number | null>(null)
  const [inicio, setInicio] = useState('')
  const [dias, setDias] = useState('')
  const [incluyeBono, setIncluyeBono] = useState(true)
  const { enviando, error, enviar } = useEnvio()
  const cal = calendarioDe(d.configuracion)
  let primerHabil = hoy()
  for (let i = 0; i < 10 && !esLaborable(primerHabil, cal); i++) primerHabil = sumarDias(primerHabil, 1)
  const per = periodo ?? ficha?.periodo ?? 1
  const opciones = ficha ? [...ficha.saldos.periodos.map((p) => p.numero), ficha.saldos.periodos.length + 1] : []
  const diasNum = dias === '' ? (ficha?.saldos.periodos.find((p) => p.numero === per)?.pendientes || Math.min(d.configuracion.vacaciones.diasBase + per - 1, d.configuracion.vacaciones.maximoVacaciones)) : Number(dias)
  const bonoYaIncluido = !!empleado && d.estimaciones.some((x) => x.estado === 'Revisada' && x.entrada.empleadoId === empleado.id && x.entrada.periodo === per && x.entrada.incluyeBono)
  const entrada = { periodo: per, inicio: inicio || primerHabil, dias: diasNum, incluyeBono }
  const calculo = empleado && ficha ? calcularVacaciones(entrada, { empleado, compensacion: ficha.compensacion, parametros: d.configuracion.vacaciones, calendario: cal, tasas: d.tasas, hoy: hoy(), bonoYaIncluido }) : null
  const guardar = async () => {
    if (!empleado) return
    if (await enviar(() => d.guardarEstimacion({ empleadoId: empleado.id, ...entrada }))) d.avisar('Estimación revisada y guardada.')
  }

  return (
    <>
      <Encabezado titulo="Simulador vacacional" texto="Estimación individual referencial según la LOTTT." />
      <SubnavVacaciones />
      <section className="tarjeta separada-abajo">
        <div className="campos simulador">
          <Campo etiqueta="Persona"><select value={empleadoId} onChange={(e) => { setEmpleadoId(e.target.value); setPeriodo(null); setDias('') }}><option value="">Selecciona</option>{d.empleados.filter((e) => e.activo).map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></Campo>
          <Campo etiqueta="Período (año de servicio)"><select value={per} onChange={(e) => { setPeriodo(Number(e.target.value)); setDias('') }}>{opciones.map((n) => <option key={n} value={n}>Año {n}{ficha && n > ficha.saldos.periodos.length ? ' (por causarse)' : ''}</option>)}</select></Campo>
          <Campo etiqueta="Inicio del disfrute"><input type="date" value={inicio || primerHabil} onChange={(e) => setInicio(e.target.value)} /></Campo>
          <Campo etiqueta="Días hábiles a disfrutar"><input type="number" min={1} max={60} value={dias === '' ? diasNum : dias} onChange={(e) => setDias(e.target.value)} /></Campo>
        </div>
        <label className="casilla"><input type="checkbox" checked={incluyeBono} onChange={(e) => setIncluyeBono(e.target.checked)} />Este disfrute incluye el pago del bono vacacional del período</label>
        {bonoYaIncluido && incluyeBono && <p className="nota">El bono de este período ya está en otra estimación revisada: aquí aparece en 0 y no podrá guardarse con bono.</p>}
      </section>
      {!calculo ? <section className="tarjeta"><Vacio titulo="Elige una persona" texto="Verás el desglose completo del cálculo." icono={Calculator} /></section> : (
        <section className="tarjeta">
          <div className="titulo-tarjeta"><h2>{empleado!.nombre}</h2>
            {empleado!.id !== usuario.id && <button type="button" className="boton" disabled={enviando || calculo.estado !== 'Calculado'} onClick={() => void guardar()}><Save size={18} aria-hidden />Guardar estimación revisada</button>}
          </div>
          <ErrorFormulario mensaje={error} />
          <DesgloseVacacional calculo={calculo} tasa={tasaVigente(d.tasas, hoy())} />
        </section>)}
    </>
  )
}

/* ---------- Presupuesto, planificación, alertas, historial ---------- */

export function PresupuestoVacaciones() {
  const fichas = useFichas()
  const [texto, setTexto] = useState('')
  const [depto, setDepto] = useState('')
  const [estado, setEstado] = useState('')
  const lista = fichas.filter((f) => normalizar(f.empleado.nombre).includes(normalizar(texto)) && (!depto || f.empleado.departamento === depto) && (!estado || f.estimacion.estado === estado))
  const suma = (fs: typeof fichas, k: 'total' | 'costoAdicional') => fs.reduce((s, f) => s + (f.estimacion[k] ?? 0), 0)
  const porDepto = DEPARTAMENTOS.map((dep) => ({ dep, fs: lista.filter((f) => f.empleado.departamento === dep) })).filter((x) => x.fs.length)
  return (
    <>
      <Encabezado titulo="Presupuesto de vacaciones" texto="Próximo período de cada persona: remuneración y costo adicional estimados." />
      <SubnavVacaciones />
      <AvisoReferencial />
      <section className="indicadores" aria-label="Totales">
        <Indicador titulo="Costo adicional estimado" valor={dinero(suma(lista, 'costoAdicional'), 'Bs.')} detalle="bonos vacacionales: no sustituyen salario" icono={Coins} />
        <Indicador titulo="Remuneración vacacional" valor={dinero(suma(lista, 'total') - suma(lista, 'costoAdicional'), 'Bs.')} detalle="sustituye el salario ordinario de esos días" icono={Palmtree} />
        <Indicador titulo="Pendientes de información" valor={lista.filter((f) => f.estimacion.estado !== 'Calculado').length} detalle="no se incluyen en los totales" icono={CircleAlert} />
      </section>
      <section className="tarjeta separada-abajo">
        <h2 className="subtitulo">Por departamento</h2>
        <ul className="lista">{porDepto.map(({ dep, fs }) => (
          <li key={dep}><div><strong>{dep}</strong><small>{fs.length} personas · {fs.filter((f) => f.estimacion.estado !== 'Calculado').length} pendientes de información</small></div>
            <div className="montos"><span>Costo adicional <strong>{dinero(suma(fs, 'costoAdicional'), 'Bs.')}</strong></span><span>Total <strong>{dinero(suma(fs, 'total'), 'Bs.')}</strong></span></div></li>))}
        </ul>
      </section>
      <section className="tarjeta">
        <div className="filtros">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />
          <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={[...DEPARTAMENTOS]} valor={depto} cambiar={setDepto} />
          <Filtro nombre="Estado" todos="Todos los estados" opciones={['Calculado', 'Pendiente de información']} valor={estado} cambiar={setEstado} />
        </div>
        <table>
          <thead><tr><th>Persona</th><th>Período</th><th>Días</th><th>Estado</th><th>Remuneración</th><th>Bono vacacional</th><th>Total</th></tr></thead>
          <tbody>{lista.map((f) => {
            const c = f.estimacion
            return (
              <tr key={f.empleado.id}>
                <td data-etiqueta="Persona"><Persona nombre={f.empleado.nombre} detalle={f.empleado.departamento} /></td>
                <td data-etiqueta="Período">Año {f.periodo}</td>
                <td data-etiqueta="Días">{c.dias.vacaciones} hábiles · bono {c.dias.bono}</td>
                <td data-etiqueta="Estado"><Etiqueta valor={c.estado} /></td>
                <td data-etiqueta="Remuneración">{dinero(c.conceptos[0]?.monto ?? null, c.moneda)}</td>
                <td data-etiqueta="Bono vacacional">{dinero(c.costoAdicional, c.moneda)}</td>
                <td data-etiqueta="Total"><div>{dinero(c.total, c.moneda)}<small>{c.totalUsd === null ? (c.total === null ? '' : 'Sin tasa registrada') : dinero(c.totalUsd, 'USD')}</small></div></td>
              </tr>)
          })}</tbody>
        </table>
      </section>
      <p className="suave pie-nota">Estos montos son obligaciones vacacionales referenciales y están separados de los incentivos por desempeño.</p>
    </>
  )
}

export function PlanificacionVacaciones() {
  const d = useSesion()
  const cal = calendarioDe(d.configuracion)
  const lista = d.solicitudes.filter((s) => s.tipo === 'Vacaciones' && s.estado !== 'Rechazada' && s.hasta >= hoy()).sort((a, b) => a.desde.localeCompare(b.desde))
  return (
    <>
      <Encabezado titulo="Planificación de vacaciones" texto="Disfrutes aprobados y pendientes, con su reintegro estimado." />
      <SubnavVacaciones />
      <p className="nota secundaria"><span>El calendario laboral (días laborables y feriados) se ajusta en <Link to="/rrhh/configuracion">Configuración</Link>. La cobertura por departamento se ve en el <Link to="/rrhh/calendario">Calendario</Link>.</span></p>
      <section className="tarjeta">
        {lista.length === 0 ? <Vacio titulo="Sin vacaciones planificadas" texto="No hay vacaciones por disfrutar." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Disfrute</th><th>Días hábiles</th><th>Remunerables</th><th>Reintegro</th><th>Estado</th></tr></thead>
            <tbody>{lista.map((s) => {
              const e = d.empleados.find((x) => x.id === s.empleadoId)
              const h = diasHabiles(s.desde, s.hasta, cal)
              const f = h > 0 ? fechasDisfrute(s.desde, h, cal, d.configuracion.vacaciones) : null
              return (
                <tr key={s.id}>
                  <td data-etiqueta="Persona"><Persona nombre={e?.nombre ?? ''} detalle={e?.departamento} /></td>
                  <td data-etiqueta="Disfrute">{formatear(s.desde)} al {formatear(s.hasta)}{s.planId && <small>Parte de un plan por tramos (pendiente de validación)</small>}</td>
                  <td data-etiqueta="Días hábiles">{h}</td>
                  <td data-etiqueta="Remunerables">{f?.remunerables ?? '—'}</td>
                  <td data-etiqueta="Reintegro">{f ? formatear(f.reintegro) : '—'}</td>
                  <td data-etiqueta="Estado"><Etiqueta valor={s.estado} /></td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
    </>
  )
}

export function AlertasVacaciones() {
  const fichas = useFichas()
  const filas = fichas.flatMap((f) => [
    ...f.saldos.alertas.map((a) => ({ f, texto: a, tipo: 'Plazos y saldos' })),
    ...(f.saldos.disponibles !== f.empleado.diasVacaciones ? [{ f, texto: `Saldo registrado ${f.empleado.diasVacaciones} y calculado ${f.saldos.disponibles}: conciliar.`, tipo: 'Diferencia de saldo' }] : []),
    ...(f.estimacion.estado !== 'Calculado' ? [{ f, texto: f.estimacion.faltantes[0], tipo: 'Pendiente de información' }] : []),
  ])
  return (
    <>
      <Encabezado titulo="Alertas de vacaciones" texto="Plazos de disfrute, acumulación, anticipos, saldos y datos faltantes." />
      <SubnavVacaciones />
      <section className="tarjeta">
        {filas.length === 0 ? <Vacio titulo="Sin alertas" texto="Todas las fichas están al día." /> : (
          <ul className="lista">{filas.map((x, i) => (
            <li key={i}><div><strong>{x.f.empleado.nombre}</strong><small>{x.texto}</small></div><div className="botones"><Etiqueta valor={x.tipo} /><Link className="enlace-boton" to={`/rrhh/vacaciones/ficha/${x.f.empleado.id}`}>Ver ficha</Link></div></li>))}
          </ul>)}
      </section>
    </>
  )
}

function ListaEstimaciones({ lista }: { lista: ReturnType<typeof useSesion>['estimaciones'] }) {
  const d = useSesion()
  const usuario = useUsuario()
  const nombre = useNombreActor(usuario)
  const [anular, setAnular] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const persona = (id: string) => d.empleados.find((e) => e.id === id)
  return (
    <>
      <ul className="lista">{lista.map((x) => (
        <li key={x.id} className="estimacion-item">
          <div>
            <strong>{persona(x.entrada.empleadoId)?.nombre}: período {x.entrada.periodo}, {x.entrada.dias} días desde el {formatear(x.entrada.inicio)}</strong>
            <small>Total {dinero(x.calculo.total, x.calculo.moneda)} · costo adicional {dinero(x.calculo.costoAdicional, x.calculo.moneda)} · tasa {x.tasa ? `${x.tasa.valor.toLocaleString('es-VE')} Bs./USD (${formatear(x.tasa.fecha)})` : 'sin tasa'} · revisó {nombre(x.creadaPor)}, {formatearHora(x.creadaEn)}</small>
            {x.anulada && <small>Anulada: {x.anulada.motivo}</small>}
            <details><summary>Ver copia congelada</summary><DesgloseVacacional calculo={x.calculo} tasa={x.tasa} /><p className="suave pie-nota">Parámetros: {x.parametros.diasBase} días base, bono {x.parametros.bonoBase}, criterio «{x.parametros.criterioBonoPrimerAnio}». Calendario: {x.calendario.feriados.length} feriados en el rango.</p></details>
          </div>
          <div className="botones"><Etiqueta valor={x.estado} />{x.estado === 'Revisada' && x.entrada.empleadoId !== usuario.id && <button type="button" className="enlace-boton" onClick={() => { setAnular(x.id); setMotivo('') }}>Anular</button>}</div>
        </li>))}
      </ul>
      {anular && (
        <Modal titulo="Anular estimación" cerrar={() => setAnular(null)}>
          <form noValidate onSubmit={async (e) => { e.preventDefault(); if (await enviar(() => d.anularEstimacion(anular, motivo))) { d.avisar('Estimación anulada.'); setAnular(null) } }}>
            <p>La estimación se conserva en el historial como anulada.</p>
            <Campo etiqueta="Motivo"><textarea rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
            <ErrorFormulario mensaje={error} />
            <div className="acciones"><button type="button" className="boton secundario" onClick={() => setAnular(null)}>Cancelar</button><button className="boton peligro" disabled={enviando}>Anular</button></div>
          </form>
        </Modal>)}
    </>
  )
}

export function HistorialVacaciones() {
  const d = useSesion()
  const [texto, setTexto] = useState('')
  const [depto, setDepto] = useState('')
  const [estado, setEstado] = useState('')
  const persona = (id: string) => d.empleados.find((e) => e.id === id)
  const lista = d.estimaciones.filter((x) => normalizar(persona(x.entrada.empleadoId)?.nombre ?? '').includes(normalizar(texto))
    && (!depto || persona(x.entrada.empleadoId)?.departamento === depto) && (!estado || x.estado === estado))
  return (
    <>
      <Encabezado titulo="Historial de cálculos" texto="Estimaciones revisadas y congeladas, con fórmula, salario, parámetros, calendario y tasa." />
      <SubnavVacaciones />
      <section className="tarjeta">
        <div className="filtros">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />
          <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={[...DEPARTAMENTOS]} valor={depto} cambiar={setDepto} />
          <Filtro nombre="Estado" todos="Todos los estados" opciones={['Revisada', 'Anulada']} valor={estado} cambiar={setEstado} />
        </div>
        {lista.length === 0 ? <Vacio titulo="Sin estimaciones" texto="Guarda estimaciones revisadas desde el simulador." /> : <ListaEstimaciones lista={lista} />}
      </section>
      <p className="suave pie-nota">Portal360 no realiza pagos: estas estimaciones son referencias para la nómina.</p>
    </>
  )
}

/* ---------- Parámetros ---------- */

export function ParametrosVacaciones() {
  const { configuracion, guardarConfiguracion, avisar } = useSesion()
  const [p, setP] = useState<ParametrosVacacionales>(() => structuredClone(configuracion.vacaciones))
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const campo = (k: keyof ParametrosVacacionales, etiqueta: string, minimo?: number) => (
    <Campo etiqueta={`${etiqueta}${minimo !== undefined ? ` (mínimo legal ${minimo})` : ''}`}>
      <input type="number" value={p[k] as number} onChange={(e) => setP({ ...p, [k]: Number(e.target.value) })} />
    </Campo>
  )
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const lista = validarParametros(p)
    setErrores(lista)
    if (lista.length) return
    if (await enviar(() => guardarConfiguracion({ ...configuracion, vacaciones: p }))) avisar('Parámetros guardados.')
  }
  const M = MINIMOS_LEGALES
  return (
    <form noValidate onSubmit={guardar} className="pila">
      <Encabezado titulo="Parámetros vacacionales" texto="Mínimos legales de la LOTTT y beneficios contractuales de la empresa."><button className="boton" disabled={enviando}>Guardar parámetros</button></Encabezado>
      <SubnavVacaciones />
      <AvisoReferencial />
      {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
      <ErrorFormulario mensaje={error} />
      <section className="tarjeta">
        <h2>Parámetros legales</h2>
        <p className="suave">Pueden mejorarse, nunca reducirse. Los valores por debajo del mínimo legal se rechazan.</p>
        <div className="campos">
          {campo('diasBase', 'Días de vacaciones el primer año (art. 190)', M.diasBase)}
          {campo('incrementoAnual', 'Días adicionales por año (art. 190)', M.incrementoAnual)}
          {campo('maximoVacaciones', 'Máximo de días de vacaciones (art. 190)', M.maximoVacaciones)}
          {campo('bonoBase', 'Días de bono vacacional (art. 192)', M.bonoBase)}
          {campo('bonoIncremento', 'Días de bono adicionales por año (art. 192)', M.bonoIncremento)}
          {campo('maximoBono', 'Máximo de días de bono (art. 192)', M.maximoBono)}
          <Campo etiqueta="Bono del primer año (interpretación pendiente)">
            <select value={p.criterioBonoPrimerAnio} onChange={(e) => setP({ ...p, criterioBonoPrimerAnio: e.target.value as ParametrosVacacionales['criterioBonoPrimerAnio'] })}>
              <option value="Igual que vacaciones">15 días el primer año (igual que vacaciones)</option><option value="Literal">16 días el primer año (lectura literal)</option>
            </select>
          </Campo>
          {campo('divisorDiario', 'Divisor del salario diario (habitual 30)')}
          {campo('plazoMeses', 'Plazo de disfrute en meses (art. 200, máximo 3)')}
          {campo('maximoAcumulados', 'Períodos acumulables (art. 199, máximo 2)')}
        </div>
        <p className="nota secundaria">Los descansos y feriados comprendidos en el disfrute se remuneran (interpretación de los arts. 119 y 194, pendiente de validación). El salario variable usa siempre el promedio de los 3 meses anteriores (art. 121).</p>
      </section>
      <section className="tarjeta">
        <h2>Beneficios contractuales de la empresa</h2>
        <div className="campos">
          {campo('diasAdicionalesEmpresa', 'Días adicionales de vacaciones para todo el personal')}
          {campo('bonoAdicionalEmpresa', 'Días adicionales de bono vacacional para todo el personal')}
          <Campo etiqueta="Convenio o política que lo respalda"><input maxLength={160} value={p.convenioEmpresa} onChange={(e) => setP({ ...p, convenioEmpresa: e.target.value })} /></Campo>
        </div>
        <p className="suave pie-nota">Los beneficios individuales (por convenio colectivo o contrato) se registran en la ficha de cada persona.</p>
      </section>
    </form>
  )
}
