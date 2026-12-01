import { ArrowLeft, BadgeCheck, Ban, Calculator, CircleCheck, ClipboardCheck, Coins, Landmark, Scale, Send, Users, Wallet, XCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, NavLink, useParams, useSearchParams } from 'react-router'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Indicador, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { calcularBono, conMonto, contextoDe, copiaPlan, ESTADOS_BONO, planAplica, tasaVigente, validarTasa } from '@/dominio/bonos'
import { useNombreActor } from '@/modulos/induccion/useNombreActor'
import type { Bono, Calculo } from '@/tipos'
import { formatear, formatearHora, hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { AvisoIncentivos, Desglose } from './comunes'
import { bs, cicloPredeterminado, porc, useFilas, usd, type Fila } from './formato'

export function SubnavBonos() {
  const { distinciones } = useSesion()
  return (
    <nav className="subnav" aria-label="Secciones de bonos">
      <NavLink to="/rrhh/bonos" end>Dashboard</NavLink>
      <NavLink to="/rrhh/bonos/resultados" end>Resultados</NavLink>
      <NavLink to="/rrhh/bonos/simulador" end>Simulador</NavLink>
      <NavLink to="/rrhh/bonos/planes" end>Planes</NavLink>
      <NavLink to="/rrhh/bonos/reconocimientos" end>Reconocimientos ({distinciones.filter((x) => x.estado === 'Propuesto').length})</NavLink>
      <NavLink to="/rrhh/bonos/historial" end>Historial</NavLink>
    </nav>
  )
}

function SelectorCiclo({ valor, cambiar }: { valor: string; cambiar: (v: string) => void }) {
  const { ciclos } = useSesion()
  return (
    <select aria-label="Período" value={valor} onChange={(e) => cambiar(e.target.value)}>
      {ciclos.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({formatear(c.inicio)} al {formatear(c.cierre)})</option>)}
    </select>
  )
}

function RegistrarTasa({ cerrar }: { cerrar: () => void }) {
  const { registrarTasa, avisar } = useSesion()
  const [f, setF] = useState({ fecha: hoy(), valor: '', fuente: '' })
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const t = { fecha: f.fecha, valor: Number(f.valor.replace(',', '.')), fuente: f.fuente }
    const lista = validarTasa(t, hoy())
    setErrores(lista)
    if (lista.length) return
    if (await enviar(() => registrarTasa(t))) { avisar('Tasa registrada.'); cerrar() }
  }
  return (
    <Modal titulo="Registrar tasa BCV" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p className="nota">Introduce la tasa publicada por el Banco Central de Venezuela. Portal360 no la consulta ni la estima: se usa tal como la registras.</p>
        <div className="campos">
          <Campo etiqueta="Vigente desde"><input type="date" max={hoy()} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
          <Campo etiqueta="Bolívares por dólar"><input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></Campo>
        </div>
        <Campo etiqueta="Fuente consultada"><input maxLength={160} value={f.fuente} onChange={(e) => setF({ ...f, fuente: e.target.value })} /></Campo>
        {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Registrar tasa</button></div>
      </form>
    </Modal>
  )
}

/** Presupuesto estimado: cálculos definitivos vigentes más estimaciones elegibles sin cálculo definitivo. */
const presupuesto = (filas: Fila[]) => filas.reduce((s, f) => s + (f.estado === 'Rechazado' || f.estado === 'No elegible' ? 0 : f.montoUsd ?? 0), 0)

export function DashboardBonos() {
  const d = useSesion()
  const [cicloId, setCicloId] = useState(() => cicloPredeterminado(d.ciclos))
  const [tasa, setTasa] = useState(false)
  const filas = useFilas(cicloId)
  const vigente = tasaVigente(d.tasas, hoy())
  const aprobado = d.bonos.filter((b) => b.cicloId === cicloId && conMonto(b)).reduce((s, b) => s + (b.calculo.montoUsd ?? 0), 0)
  const porDepto = DEPARTAMENTOS.map((dep) => {
    const fs = filas.filter((f) => f.empleado.departamento === dep)
    return { dep, personas: new Set(fs.map((f) => f.empleado.id)).size, estimado: presupuesto(fs), aprobado: fs.filter((f) => f.bono && conMonto(f.bono)).reduce((s, f) => s + (f.bono!.calculo.montoUsd ?? 0), 0) }
  }).filter((x) => x.personas)

  return (
    <>
      <Encabezado titulo="Bonos y reconocimientos" texto="Planes, condiciones, cálculos, aprobaciones y reconocimientos.">
        <button type="button" className="boton secundario" onClick={() => setTasa(true)}><Landmark size={18} aria-hidden />Registrar tasa BCV</button>
      </Encabezado>
      <SubnavBonos />
      <section className="tarjeta separada-abajo tasa">
        <Landmark size={22} aria-hidden />
        {vigente
          ? <p>Tasa vigente: <strong>{vigente.valor.toLocaleString('es-VE')} Bs./USD</strong> desde el {formatear(vigente.fecha)}. Fuente: {vigente.fuente}.</p>
          : <p><strong>Sin tasa BCV registrada.</strong> Los montos se muestran solo en la moneda de cada plan hasta que registres una tasa con su fuente.</p>}
      </section>
      <div className="filtros"><SelectorCiclo valor={cicloId} cambiar={setCicloId} /></div>
      <section className="indicadores" aria-label="Indicadores de incentivos">
        <Indicador titulo="Planes activos" valor={d.planes.filter((p) => p.estado === 'Activa').length} detalle={`${d.planes.length} planes en total`} icono={ClipboardCheck} />
        <Indicador titulo="Elegibles" valor={filas.filter((f) => f.estado === 'Elegible' || f.estado === 'Calculado').length} detalle={`de ${filas.length} combinaciones plan y persona`} icono={Users} />
        <Indicador titulo="Presupuesto estimado" valor={usd(presupuesto(filas))} detalle={vigente ? bs(Math.round(presupuesto(filas) * vigente.valor * 100) / 100) : 'Sin tasa registrada'} icono={Calculator} />
        <Indicador titulo="Monto aprobado" valor={usd(aprobado)} detalle="aprobado o con pago registrado" icono={BadgeCheck} />
        <Indicador titulo="Por aprobar" valor={d.bonos.filter((b) => b.estado === 'En revisión').length} detalle={`${d.bonos.filter((b) => b.estado === 'Calculado').length} calculados sin enviar`} icono={Scale} />
      </section>
      <section className="tarjeta">
        <h2 className="subtitulo">Por departamento</h2>
        {porDepto.length === 0 ? <p className="suave">Sin planes aplicables en el período.</p> : (
          <ul className="lista">{porDepto.map((x) => (
            <li key={x.dep}><div><strong>{x.dep}</strong><small>{x.personas === 1 ? '1 persona' : `${x.personas} personas`} con planes aplicables</small></div>
              <div className="montos"><span>Estimado <strong>{usd(x.estimado)}</strong></span><span>Aprobado <strong>{usd(x.aprobado)}</strong></span></div></li>))}
          </ul>)}
      </section>
      <AvisoIncentivos />
      {tasa && <RegistrarTasa cerrar={() => setTasa(false)} />}
    </>
  )
}

export function ResultadosBonos() {
  const d = useSesion()
  const usuario = useUsuario()
  const [cicloId, setCicloId] = useState(() => cicloPredeterminado(d.ciclos))
  const [texto, setTexto] = useState('')
  const [depto, setDepto] = useState('')
  const [cargo, setCargo] = useState('')
  const [planId, setPlanId] = useState('')
  const [estado, setEstado] = useState('')
  const [elegidas, setElegidas] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const filas = useFilas(cicloId).filter((f) => normalizar(f.empleado.nombre).includes(normalizar(texto)) && (!depto || f.empleado.departamento === depto)
    && (!cargo || f.empleado.cargo === cargo) && (!planId || f.plan.id === planId) && (!estado || f.estado === estado))
  const clave = (f: Fila) => `${f.plan.id}|${f.empleado.id}`
  const calculable = (f: Fila) => !f.bono && f.empleado.id !== usuario.id
  const calcular = async () => {
    const porPlan = new Map<string, string[]>()
    for (const k of elegidas) { const [p, e] = k.split('|'); porPlan.set(p, [...(porPlan.get(p) ?? []), e]) }
    const ok = await enviar(async () => { for (const [p, es] of porPlan) await d.calcularBonos(p, cicloId, es) })
    if (ok) { d.avisar('Cálculo definitivo guardado.'); setElegidas([]) }
  }

  return (
    <>
      <Encabezado titulo="Resultados de bonos" texto="Estimaciones y cálculos definitivos por persona y plan.">
        <button type="button" className="boton" disabled={!elegidas.length || enviando} onClick={() => void calcular()}><Calculator size={18} aria-hidden />Calcular definitivo ({elegidas.length})</button>
      </Encabezado>
      <SubnavBonos />
      <section className="tarjeta separada-abajo">
        <div className="filtros sin-margen">
          <SelectorCiclo valor={cicloId} cambiar={(v) => { setCicloId(v); setElegidas([]) }} />
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por empleado" />
          <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={[...DEPARTAMENTOS]} valor={depto} cambiar={setDepto} />
          <Filtro nombre="Cargo" todos="Todos los cargos" opciones={[...new Set(d.empleados.map((e) => e.cargo))].sort()} valor={cargo} cambiar={setCargo} />
          <select aria-label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)}><option value="">Todos los planes</option>{d.planes.filter((p) => p.estado === 'Activa').map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
          <Filtro nombre="Estado" todos="Todos los estados" opciones={ESTADOS_BONO} valor={estado} cambiar={setEstado} />
        </div>
      </section>
      <ErrorFormulario mensaje={error} />
      <section className="tarjeta">
        <p className="conteo">{filas.length} resultados · presupuesto estimado {usd(presupuesto(filas))}</p>
        {filas.length === 0 ? <Vacio titulo="Sin resultados" texto="No hay planes aplicables con esos filtros." /> : (
          <table>
            <thead><tr><th><span className="solo-lector">Seleccionar</span></th><th>Persona</th><th>Plan</th><th>Estado</th><th>Cumplimiento</th><th>Monto</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{filas.map((f) => {
              const c = f.bono?.calculo ?? f.estimacion
              return (
                <tr key={clave(f)}>
                  <td data-etiqueta="Seleccionar">{calculable(f) && <input type="checkbox" aria-label={`Calcular ${f.plan.nombre} de ${f.empleado.nombre}`} disabled={f.estimacion.estado === 'Pendiente de datos'} checked={elegidas.includes(clave(f))} onChange={(e) => setElegidas(e.target.checked ? [...elegidas, clave(f)] : elegidas.filter((x) => x !== clave(f)))} />}</td>
                  <td data-etiqueta="Persona"><Persona nombre={f.empleado.nombre} detalle={`${f.empleado.cargo} · ${f.empleado.departamento}`} /></td>
                  <td data-etiqueta="Plan">{f.plan.nombre}</td>
                  <td data-etiqueta="Estado"><div className="botones"><Etiqueta valor={f.estado} />{!f.bono && c.provisional && <Etiqueta valor="Provisional" />}</div></td>
                  <td data-etiqueta="Cumplimiento">{porc(c.cumplimiento)}</td>
                  <td data-etiqueta="Monto"><div>{usd(c.montoUsd)}<small>{bs(c.montoBs)}</small></div></td>
                  <td data-etiqueta="Acciones">{f.bono
                    ? <Link className="enlace-boton" to={`/rrhh/bonos/detalle/${f.bono.id}`}>Ver</Link>
                    : <Link className="enlace-boton" to={`/rrhh/bonos/simulador?plan=${f.plan.id}&persona=${f.empleado.id}&ciclo=${cicloId}`}>Simular</Link>}</td>
                </tr>)
            })}</tbody>
          </table>)}
      </section>
      <p className="suave pie-nota">El cálculo definitivo exige período terminado, evaluación validada y todas las condiciones verificadas. No aprueba ningún pago: después debe revisarse y aprobarse.</p>
    </>
  )
}

function Verificar({ planId, condicionId, descripcion, empleadoId, cicloId, cerrar }: { planId: string; condicionId: string; descripcion: string; empleadoId: string; cicloId: string; cerrar: () => void }) {
  const { verificarCondicion, avisar } = useSesion()
  const [cumple, setCumple] = useState(true)
  const [nota, setNota] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (nota.trim().length < 5) return setFalta('Explica cómo lo verificaste (al menos 5 caracteres).')
    setFalta('')
    if (await enviar(() => verificarCondicion({ planId, condicionId, empleadoId, cicloId, cumple, nota }))) { avisar('Condición verificada.'); cerrar() }
  }
  return (
    <Modal titulo="Verificar condición" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{descripcion}</strong></p>
        <fieldset className="opciones"><legend>Resultado</legend>
          <label className="casilla"><input type="radio" name="cumple" checked={cumple} onChange={() => setCumple(true)} />Cumple</label>
          <label className="casilla"><input type="radio" name="cumple" checked={!cumple} onChange={() => setCumple(false)} />No cumple</label>
        </fieldset>
        <Campo etiqueta="Cómo se verificó" error={falta}><textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar</button></div>
      </form>
    </Modal>
  )
}

export function Simulador() {
  const d = useSesion()
  const usuario = useUsuario()
  const [params] = useSearchParams()
  const [planId, setPlanId] = useState(params.get('plan') ?? d.planes.find((p) => p.estado === 'Activa')?.id ?? '')
  const [cicloId, setCicloId] = useState(params.get('ciclo') ?? cicloPredeterminado(d.ciclos))
  const [empleadoId, setEmpleadoId] = useState(params.get('persona') ?? '')
  const [modo, setModo] = useState<Calculo['modo']>('Estimación')
  const [maximo, setMaximo] = useState('')
  const [verificar, setVerificar] = useState<{ condicionId: string; descripcion: string } | null>(null)
  const plan = d.planes.find((p) => p.id === planId)
  const ciclo = d.ciclos.find((c) => c.id === cicloId)
  const personas = plan && ciclo ? d.empleados.filter((e) => planAplica(plan, e, ciclo)) : []
  const empleado = personas.find((e) => e.id === empleadoId)
  const montoPrueba = Number(maximo.replace(',', '.'))
  const prueba = plan && maximo && Number.isFinite(montoPrueba) && montoPrueba > 0 ? { ...plan, montoMaximo: montoPrueba } : plan
  const calculo = prueba && ciclo && empleado ? calcularBono(copiaPlan(prueba), contextoDe(d, empleado, ciclo, prueba.id, hoy()), modo) : null

  return (
    <>
      <Encabezado titulo="Simulador de bonos" texto="Prueba un plan con una persona y un período sin guardar nada." />
      <SubnavBonos />
      <section className="tarjeta separada-abajo">
        <div className="campos simulador">
          <Campo etiqueta="Plan"><select value={planId} onChange={(e) => setPlanId(e.target.value)}>{d.planes.filter((p) => p.estado === 'Activa').map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
          <Campo etiqueta="Período"><select value={cicloId} onChange={(e) => setCicloId(e.target.value)}>{d.ciclos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
          <Campo etiqueta="Persona"><select value={empleadoId} onChange={(e) => setEmpleadoId(e.target.value)}><option value="">Selecciona</option>{personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
          <Campo etiqueta="Modo"><select value={modo} onChange={(e) => setModo(e.target.value as Calculo['modo'])}><option>Estimación</option><option>Definitivo</option></select></Campo>
          <Campo etiqueta={`Monto máximo de prueba (${plan?.moneda ?? 'USD'}, opcional)`}><input inputMode="decimal" placeholder={plan ? String(plan.montoMaximo) : ''} value={maximo} onChange={(e) => setMaximo(e.target.value)} /></Campo>
        </div>
        {maximo && prueba === plan && <p className="error" role="alert">El monto de prueba debe ser un número mayor que 0.</p>}
      </section>
      {!calculo || !prueba || !empleado ? <section className="tarjeta"><Vacio titulo="Elige plan, período y persona" texto="Verás el desglose completo del cálculo." icono={Calculator} /></section> : (
        <section className="tarjeta">
          <div className="titulo-tarjeta"><h2>{empleado.nombre} · {prueba.nombre}</h2>{prueba !== plan && <Etiqueta valor="Simulación" />}</div>
          <Desglose calculo={calculo} moneda={prueba.moneda} tasa={tasaVigente(d.tasas, hoy())} montoMaximo={prueba.montoMaximo} />
          {empleado.id !== usuario.id && calculo.condiciones.filter((c) => c.tipo === 'Condición específica').map((c) => (
            <button key={c.condicionId} type="button" className="boton compacto secundario separada" onClick={() => setVerificar({ condicionId: c.condicionId, descripcion: c.descripcion })}><ClipboardCheck size={16} aria-hidden />Verificar: {c.descripcion}</button>))}
        </section>)}
      {verificar && plan && <Verificar planId={plan.id} {...verificar} empleadoId={empleadoId} cicloId={cicloId} cerrar={() => setVerificar(null)} />}
    </>
  )
}

export function HistorialBonos() {
  const d = useSesion()
  const [planId, setPlanId] = useState('')
  const [cicloId, setCicloId] = useState('')
  const [estado, setEstado] = useState('')
  const lista = d.bonos.filter((b) => (!planId || b.planId === planId) && (!cicloId || b.cicloId === cicloId) && (!estado || b.estado === estado))
    .sort((a, b) => b.calculadoEn.localeCompare(a.calculadoEn))
  const persona = (id: string) => d.empleados.find((e) => e.id === id)
  return (
    <>
      <Encabezado titulo="Historial de bonos" texto="Cálculos definitivos por período, con su copia congelada del plan y la tasa." />
      <SubnavBonos />
      <div className="filtros">
        <select aria-label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)}><option value="">Todos los planes</option>{d.planes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
        <select aria-label="Período" value={cicloId} onChange={(e) => setCicloId(e.target.value)}><option value="">Todos los períodos</option>{d.ciclos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        <Filtro nombre="Estado" todos="Todos los estados" opciones={ESTADOS_BONO.slice(1)} valor={estado} cambiar={setEstado} />
      </div>
      <section className="tarjeta">
        {lista.length === 0 ? <Vacio titulo="Sin cálculos definitivos" texto="Calcula desde Resultados." /> : (
          <table>
            <thead><tr><th>Persona</th><th>Plan</th><th>Período</th><th>Estado</th><th>Monto</th><th>Calculado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{lista.map((b) => (
              <tr key={b.id}>
                <td data-etiqueta="Persona"><Persona nombre={persona(b.empleadoId)?.nombre ?? ''} detalle={persona(b.empleadoId)?.departamento} /></td>
                <td data-etiqueta="Plan"><div>{b.plan.nombre}<small>Versión {b.plan.version}</small></div></td>
                <td data-etiqueta="Período">{d.ciclos.find((c) => c.id === b.cicloId)?.nombre}</td>
                <td data-etiqueta="Estado"><Etiqueta valor={b.estado} /></td>
                <td data-etiqueta="Monto"><div>{usd(b.calculo.montoUsd)}<small>{bs(b.calculo.montoBs)}</small></div></td>
                <td data-etiqueta="Calculado">{formatear(b.calculadoEn.slice(0, 10))}</td>
                <td data-etiqueta="Acciones"><Link className="enlace-boton" to={`/rrhh/bonos/detalle/${b.id}`}>Ver</Link></td>
              </tr>))}
            </tbody>
          </table>)}
      </section>
    </>
  )
}

type Accion = 'revisar' | 'aprobar' | 'rechazar' | 'pagar' | 'anular'

function AccionBono({ bono, accion, cerrar }: { bono: Bono; accion: Accion; cerrar: () => void }) {
  const { avanzarBono, registrarPago, anularBono, avisar } = useSesion()
  const [texto, setTexto] = useState('')
  const [fecha, setFecha] = useState(hoy())
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const titulos: Record<Accion, string> = { revisar: 'Enviar a aprobación', aprobar: 'Aprobar bono', rechazar: 'Rechazar bono', pagar: 'Registrar pago', anular: 'Anular bono' }
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if ((accion === 'rechazar' || accion === 'anular') && texto.trim().length < 10) return setFalta('Justifica con al menos 10 caracteres.')
    if (accion === 'pagar' && texto.trim().length < 4) return setFalta('Indica la referencia del pago.')
    setFalta('')
    const hecho = await enviar(() => accion === 'pagar' ? registrarPago(bono.id, texto, fecha) : accion === 'anular' ? anularBono(bono.id, texto) : avanzarBono(bono.id, accion, texto))
    if (hecho) { avisar({ revisar: 'Enviado a aprobación.', aprobar: 'Bono aprobado.', rechazar: 'Bono rechazado.', pagar: 'Pago registrado.', anular: 'Bono anulado.' }[accion]); cerrar() }
  }
  return (
    <Modal titulo={titulos[accion]} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p>{bono.plan.nombre}: {usd(bono.calculo.montoUsd)} ({bs(bono.calculo.montoBs)}). El monto no se puede modificar.</p>
        {accion === 'aprobar' && <p className="nota">Aprobar autoriza el incentivo; el pago se hace por nómina fuera de Portal360.</p>}
        {accion === 'anular' && <p className="nota">El resultado anulado se conserva en el historial. Para corregirlo, vuelve a calcular desde Resultados.</p>}
        {accion === 'pagar' && <Campo etiqueta="Fecha del pago"><input type="date" max={hoy()} value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>}
        {accion !== 'revisar' && (
          <Campo etiqueta={accion === 'pagar' ? 'Referencia del pago' : accion === 'aprobar' ? 'Observación (opcional)' : 'Justificación'} error={falta}>
            {accion === 'pagar' ? <input maxLength={60} value={texto} onChange={(e) => setTexto(e.target.value)} /> : <textarea rows={3} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} />}
          </Campo>)}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className={accion === 'rechazar' || accion === 'anular' ? 'boton peligro' : 'boton'} disabled={enviando}>{titulos[accion]}</button></div>
      </form>
    </Modal>
  )
}

export function DetalleBono() {
  const { id } = useParams()
  const d = useSesion()
  const usuario = useUsuario()
  const [accion, setAccion] = useState<Accion | null>(null)
  const b = d.bonos.find((x) => x.id === id)
  const empleado = d.empleados.find((e) => e.id === b?.empleadoId)
  const nombre = useNombreActor(usuario)
  const volver = <Link className="volver" to="/rrhh/bonos/historial"><ArrowLeft size={16} aria-hidden />Volver al historial</Link>
  if (!b || !empleado) return <>{volver}<section className="tarjeta"><Vacio titulo="Bono no disponible" texto="El cálculo no existe." /></section></>
  const propio = b.empleadoId === usuario.id
  const ciclo = d.ciclos.find((c) => c.id === b.cicloId)
  const eventos = [...b.historial].sort((x, y) => y.fecha.localeCompare(x.fecha))

  return (
    <>
      {volver}
      <Encabezado titulo={`Bono de ${empleado.nombre}`} texto={`${b.plan.nombre} (versión ${b.plan.version}) · ${ciclo?.nombre}`}>
        {!propio && <div className="botones">
          {b.estado === 'Calculado' && <button type="button" className="boton" onClick={() => setAccion('revisar')}><Send size={18} aria-hidden />Enviar a aprobación</button>}
          {b.estado === 'En revisión' && <>
            <button type="button" className="boton" onClick={() => setAccion('aprobar')}><CircleCheck size={18} aria-hidden />Aprobar</button>
            <button type="button" className="boton secundario" onClick={() => setAccion('rechazar')}><XCircle size={18} aria-hidden />Rechazar</button>
          </>}
          {b.estado === 'Aprobado' && <button type="button" className="boton" onClick={() => setAccion('pagar')}><Wallet size={18} aria-hidden />Registrar pago</button>}
          {b.estado !== 'Anulado' && b.estado !== 'Pago registrado' && <button type="button" className="boton secundario" onClick={() => setAccion('anular')}><Ban size={18} aria-hidden />Anular</button>}
        </div>}
      </Encabezado>
      {propio && <p className="nota separada-abajo">Es tu propio bono: otra persona de Recursos Humanos debe gestionarlo.</p>}
      <div className="ficha ficha-bono">
        <section className="tarjeta">
          <h2>Desglose congelado</h2>
          <Desglose calculo={b.calculo} moneda={b.plan.moneda} tasa={b.tasa} montoMaximo={b.plan.montoMaximo} />
        </section>
        <aside className="pila">
          <section className="tarjeta">
            <h2>Responsables</h2>
            <dl className="detalle">
              <div><dt>Estado</dt><dd><Etiqueta valor={b.estado} /></dd></div>
              <div><dt>Calculó</dt><dd>{nombre(b.calculadoPor)}, {formatearHora(b.calculadoEn)}</dd></div>
              <div><dt>Revisó</dt><dd>{b.revisadoPor ? `${nombre(b.revisadoPor)}, ${formatearHora(b.revisadoEn!)}` : 'Pendiente'}</dd></div>
              <div><dt>Aprobó</dt><dd>{b.aprobadoPor ? `${nombre(b.aprobadoPor)}, ${formatearHora(b.aprobadoEn!)}` : 'Pendiente'}</dd></div>
              {b.pago && <div><dt>Pago</dt><dd>{formatear(b.pago.fecha)} · referencia {b.pago.referencia}</dd></div>}
              {b.anulado && <div><dt>Anulado</dt><dd>{formatearHora(b.anulado.fecha)}: {b.anulado.motivo}</dd></div>}
              {b.reemplazaA && <div><dt>Reemplaza</dt><dd><Link to={`/rrhh/bonos/detalle/${b.reemplazaA}`}>Cálculo anulado anterior</Link></dd></div>}
              <div><dt>Tasa usada</dt><dd>{b.tasa ? `${b.tasa.valor.toLocaleString('es-VE')} Bs./USD (${formatear(b.tasa.fecha)})` : 'Sin tasa registrada al calcular'}</dd></div>
            </dl>
          </section>
          <section className="tarjeta">
            <h2>Historial</h2>
            <ol className="linea-tiempo">{eventos.map((e, i) => (
              <li key={`${e.fecha}-${i}`}><Coins size={16} aria-hidden /><div><strong>{e.accion}</strong><small>{formatearHora(e.fecha)} · {nombre(e.actorId)}</small>{e.detalle && <p>{e.detalle}</p>}</div></li>))}
            </ol>
          </section>
        </aside>
      </div>
      {accion && <AccionBono bono={b} accion={accion} cerrar={() => setAccion(null)} />}
    </>
  )
}
