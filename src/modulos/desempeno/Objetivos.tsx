import { FilePlus2, Pencil, Plus, TrendingUp } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { aplicaA, cumplimientoObjetivo, estadoObjetivo, validarObjetivo } from '@/dominio/desempeno'
import { validarArchivo } from '@/dominio/documentos'
import { equipoDe, esGestor } from '@/dominio/permisos'
import { useNombreActor } from '@/modulos/induccion/useNombreActor'
import type { AlcanceObjetivo, Archivo, Departamento, Objetivo, Sentido } from '@/tipos'
import { desdeHoy, formatear, formatearHora, hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'
import { BarraCumplimiento } from './comunes'
import { numero } from './formato'
import { VerArchivo } from '@/componentes/VerArchivo'

type Vista = 'personal' | 'supervisor' | 'gestion'

function Avance({ objetivo, cerrar }: { objetivo: Objetivo; cerrar: () => void }) {
  const { registrarAvance, avisar } = useSesion()
  const [valor, setValor] = useState(String(objetivo.alcanzado))
  const [obs, setObs] = useState('')
  const [er, setEr] = useState<Record<string, string>>({})
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const n: Record<string, string> = {}
    const v = Number(valor.replace(',', '.'))
    if (valor.trim() === '' || !Number.isFinite(v) || v < 0) n.valor = 'Indica un número positivo.'
    if (obs.trim().length < 5) n.obs = 'Explica el avance con al menos 5 caracteres.'
    setEr(n)
    if (Object.keys(n).length) return
    if (await enviar(() => registrarAvance(objetivo.id, v, obs))) { avisar('Avance registrado.'); cerrar() }
  }
  return (
    <Modal titulo="Registrar avance" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{objetivo.titulo}</strong>: objetivo {numero(objetivo.meta)} {objetivo.unidad} ({objetivo.sentido.toLowerCase()}).</p>
        <Campo etiqueta={`Valor alcanzado a la fecha (${objetivo.unidad})`} error={er.valor}><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></Campo>
        <Campo etiqueta="Observación" error={er.obs}><textarea rows={3} maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
        <p className="nota secundaria">Cada avance queda registrado con fecha y responsable; el valor anterior se conserva en el historial.</p>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Registrar avance</button></div>
      </form>
    </Modal>
  )
}

function Evidencia({ objetivo, cerrar }: { objetivo: Objetivo; cerrar: () => void }) {
  const { presentarEvidencia, avisar } = useSesion()
  const [archivo, setArchivo] = useState<Archivo | null>(null)
  const [nota, setNota] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const problema = archivo ? validarArchivo(archivo) : 'Selecciona un archivo.'
    setFalta(problema ?? '')
    if (problema || !archivo) return
    if (await enviar(() => presentarEvidencia(objetivo.id, archivo, nota))) { avisar('Evidencia presentada.'); cerrar() }
  }
  return (
    <Modal titulo="Presentar evidencia" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{objetivo.titulo}</strong></p>
        <Campo etiqueta="Archivo (PDF, JPG o PNG, máximo 5 MB)" error={falta}>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e) => { const f = e.target.files?.[0]; setArchivo(f ? { nombre: f.name, tamano: f.size, tipo: f.type, contenido: f } : null) }} />
        </Campo>
        <Campo etiqueta="Nota (opcional)"><textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
        <p className="nota secundaria">Demostración: el archivo no se sube; solo se registra su nombre. Tu supervisor o Recursos Humanos actualizan el valor alcanzado.</p>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Presentar</button></div>
      </form>
    </Modal>
  )
}

function Editor({ inicial, vista, cerrar }: { inicial: Objetivo; vista: Vista; cerrar: () => void }) {
  const { guardarObjetivo, avisar, empleados } = useSesion()
  const usuario = useUsuario()
  const [o, setO] = useState(inicial)
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const personas = vista === 'gestion' ? empleados.filter((e) => e.activo && e.id !== usuario.id) : equipoDe(usuario.id, empleados).filter((e) => e.activo)
  const meta = String(o.meta || '')

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const lista = validarObjetivo(o)
    setErrores(lista)
    if (lista.length) return
    if (await enviar(() => guardarObjetivo(o))) { avisar('Objetivo guardado.'); cerrar() }
  }
  return (
    <Modal titulo={o.id ? 'Editar objetivo' : 'Nuevo objetivo'} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <Campo etiqueta="Título"><input maxLength={100} value={o.titulo} onChange={(e) => setO({ ...o, titulo: e.target.value })} /></Campo>
        <Campo etiqueta="Descripción"><textarea rows={2} maxLength={300} value={o.descripcion} onChange={(e) => setO({ ...o, descripcion: e.target.value })} /></Campo>
        <div className="campos">
          <Campo etiqueta="Alcance">
            <select value={o.alcance} disabled={vista !== 'gestion'} onChange={(e) => setO({ ...o, alcance: e.target.value as AlcanceObjetivo })}>
              <option value="Empleado">Individual</option><option value="Cargo">Por cargo</option><option value="Departamento">Por departamento</option>
            </select>
          </Campo>
          {o.alcance === 'Empleado' && (
            <Campo etiqueta="Empleado">
              <select value={o.empleadoId ?? ''} onChange={(e) => setO({ ...o, empleadoId: e.target.value || null })}>
                <option value="">Selecciona</option>{personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </Campo>)}
          {o.alcance === 'Cargo' && <Campo etiqueta="Cargo"><input maxLength={60} value={o.cargo ?? ''} onChange={(e) => setO({ ...o, cargo: e.target.value })} /></Campo>}
          {o.alcance === 'Departamento' && (
            <Campo etiqueta="Departamento">
              <select value={o.departamento ?? ''} onChange={(e) => setO({ ...o, departamento: (e.target.value || null) as Departamento | null })}>
                <option value="">Selecciona</option>{DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}
              </select>
            </Campo>)}
          <Campo etiqueta="Valor objetivo"><input inputMode="decimal" value={meta} onChange={(e) => setO({ ...o, meta: Number(e.target.value.replace(',', '.')) })} /></Campo>
          <Campo etiqueta="Unidad de medida"><input maxLength={30} value={o.unidad} onChange={(e) => setO({ ...o, unidad: e.target.value })} /></Campo>
          <Campo etiqueta="Sentido">
            <select value={o.sentido} onChange={(e) => setO({ ...o, sentido: e.target.value as Sentido })}><option>Mayor es mejor</option><option>Menor es mejor</option></select>
          </Campo>
          <Campo etiqueta="Fecha límite"><input type="date" value={o.limite} onChange={(e) => setO({ ...o, limite: e.target.value })} /></Campo>
        </div>
        {o.id && <p className="nota secundaria">El valor alcanzado ({numero(o.alcanzado)} {o.unidad}) solo cambia registrando un avance.</p>}
        {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar objetivo</button></div>
      </form>
    </Modal>
  )
}

const ambito = (o: Objetivo, nombre: (id: string) => string) =>
  o.alcance === 'Empleado' ? nombre(o.empleadoId ?? '') : o.alcance === 'Cargo' ? `Cargo: ${o.cargo}` : `Departamento: ${o.departamento}`

/** Tarjetas de objetivos con su cumplimiento, avances, evidencias y acciones según quién mira. */
export function ListaObjetivos({ objetivos, vista }: { objetivos: Objetivo[]; vista: Vista }) {
  const { empleados } = useSesion()
  const usuario = useUsuario()
  const nombre = useNombreActor(usuario)
  const [avance, setAvance] = useState<Objetivo | null>(null)
  const [evidencia, setEvidencia] = useState<Objetivo | null>(null)
  const [editar, setEditar] = useState<Objetivo | null>(null)
  const persona = (id: string) => empleados.find((e) => e.id === id)?.nombre ?? 'Sin nombre'
  const supervisa = (o: Objetivo) => o.alcance === 'Empleado' && empleados.find((e) => e.id === o.empleadoId)?.supervisorId === usuario.id
  const gestiona = (o: Objetivo) => o.empleadoId !== usuario.id && (vista === 'gestion' || (vista === 'supervisor' && supervisa(o)))

  if (!objetivos.length) return <section className="tarjeta"><Vacio titulo="Sin objetivos" texto="No hay objetivos que coincidan." /></section>
  return (
    <>
      <div className="rejilla-objetivos">{objetivos.map((o) => {
        const estado = estadoObjetivo(o, hoy())
        return (
          <article key={o.id} className="tarjeta objetivo">
            <div className="titulo-tarjeta"><h2>{o.titulo}</h2><Etiqueta valor={estado} /></div>
            <small>{ambito(o, persona)} · Límite: {formatear(o.limite)}</small>
            {o.descripcion && <p className="suave">{o.descripcion}</p>}
            <dl className="cifras">
              <div><dt>Objetivo</dt><dd>{numero(o.meta)}</dd></div>
              <div><dt>Alcanzado</dt><dd>{numero(o.alcanzado)}</dd></div>
              <div><dt>Unidad</dt><dd className="unidad">{o.unidad}</dd></div>
            </dl>
            <BarraCumplimiento valor={cumplimientoObjetivo(o)} etiqueta={`Cumplimiento de ${o.titulo}`} />
            <small>{o.sentido}{o.sentido === 'Menor es mejor' ? ': se cumple al quedar en el objetivo o por debajo.' : '.'}</small>
            {(o.avances.length > 0 || o.evidencias.length > 0) && (
              <details>
                <summary>Avances y evidencias ({o.avances.length + o.evidencias.length})</summary>
                <ul className="tarea-detalle">
                  {o.avances.map((a, i) => <li key={`a${i}`}><TrendingUp size={14} aria-hidden />{formatearHora(a.fecha)} · {vista === 'gestion' ? persona(a.actorId) : nombre(a.actorId)}: {numero(a.valor)} {o.unidad}. {a.observacion}</li>)}
                  {o.evidencias.map((x, i) => <li key={`e${i}`}><FilePlus2 size={14} aria-hidden />{formatearHora(x.fecha)} · {x.archivo.nombre}<VerArchivo archivo={x.archivo} />{x.nota && `: ${x.nota}`}</li>)}
                </ul>
              </details>)}
            <div className="botones">
              {vista === 'personal' && o.alcance === 'Empleado' && o.empleadoId === usuario.id && (
                <button type="button" className="boton compacto secundario" onClick={() => setEvidencia(o)}><FilePlus2 size={16} aria-hidden />Presentar evidencia</button>)}
              {gestiona(o) && <>
                <button type="button" className="boton compacto" onClick={() => setAvance(o)}><TrendingUp size={16} aria-hidden />Registrar avance</button>
                <button type="button" className="boton compacto secundario" onClick={() => setEditar(o)}><Pencil size={16} aria-hidden />Editar</button>
              </>}
            </div>
          </article>)
      })}</div>
      {avance && <Avance objetivo={avance} cerrar={() => setAvance(null)} />}
      {evidencia && <Evidencia objetivo={evidencia} cerrar={() => setEvidencia(null)} />}
      {editar && <Editor inicial={editar} vista={vista} cerrar={() => setEditar(null)} />}
    </>
  )
}

const ESTADOS = ['Pendiente', 'En progreso', 'Cumplido', 'Vencido']

/** Página de objetivos para supervisor (su equipo) o RR. HH. (todos), con filtros. */
export function PaginaObjetivos({ vista, subnav }: { vista: 'supervisor' | 'gestion'; subnav: React.ReactNode }) {
  const { objetivos, empleados } = useSesion()
  const usuario = useUsuario()
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState('')
  const [depto, setDepto] = useState('')
  const [nuevo, setNuevo] = useState<Objetivo | null>(null)
  const equipo = equipoDe(usuario.id, empleados)
  const base = vista === 'gestion' ? objetivos : objetivos.filter((o) => equipo.some((e) => aplicaA(o, e)))
  const persona = (id: string | null) => empleados.find((e) => e.id === id)
  const lista = base.filter((o) => {
    const p = persona(o.empleadoId)
    const etiqueta = `${o.titulo} ${p?.nombre ?? ''} ${o.cargo ?? ''}`
    const dep = o.departamento ?? p?.departamento ?? ''
    return normalizar(etiqueta).includes(normalizar(texto)) && (!estado || estadoObjetivo(o, hoy()) === estado) && (!depto || dep === depto)
  })
  const plantilla = (): Objetivo => ({
    id: '', titulo: '', descripcion: '', alcance: 'Empleado', empleadoId: null, cargo: null, departamento: null, unidad: '', meta: 0,
    sentido: 'Mayor es mejor', alcanzado: 0, limite: desdeHoy(30), creadoPor: usuario.id, avances: [], evidencias: [],
  })

  return (
    <>
      <Encabezado titulo={vista === 'gestion' ? 'Objetivos' : 'Objetivos del equipo'} texto={vista === 'gestion' ? 'Metas individuales, por cargo y por departamento.' : 'Define metas individuales y registra el avance de tu equipo.'}>
        {(vista === 'gestion' || esGestor(usuario) || equipo.length > 0) && <button type="button" className="boton" onClick={() => setNuevo(plantilla())}><Plus size={18} aria-hidden />Nuevo objetivo</button>}
      </Encabezado>
      {subnav}
      <section className="tarjeta separada-abajo">
        <div className="filtros sin-margen">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por objetivo, persona o cargo" />
          {vista === 'gestion' && <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={[...DEPARTAMENTOS]} valor={depto} cambiar={setDepto} />}
          <Filtro nombre="Estado" todos="Todos los estados" opciones={ESTADOS} valor={estado} cambiar={setEstado} />
        </div>
      </section>
      <ListaObjetivos objetivos={lista} vista={vista} />
      {nuevo && <Editor inicial={nuevo} vista={vista} cerrar={() => setNuevo(null)} />}
    </>
  )
}
