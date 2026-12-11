import type { LucideIcon } from 'lucide-react'
import { Archive, BarChart3, FilePen, Lock as Candado, Undo2, Award, Ban, Medal, Star, Trophy, Lock, Send, UserCheck, CircleDot, Hourglass, CircleSlash, CircleAlert, CircleCheck, CircleDashed, CircleMinus, CircleX, Clock3, FileCheck2, FileClock, FileUp, HeartPulse, Inbox, Landmark, LoaderCircle, Building2, Palmtree, Search, ShieldCheck, Siren, TimerOff, TriangleAlert, UserRound, UsersRound } from 'lucide-react'
import { useId, type ReactElement, type ReactNode, cloneElement } from 'react'
import { iniciales } from '@/utilidades/texto'

const ESTILOS: Record<string, [string, LucideIcon]> = {
  Pendiente: ['ambar', Clock3],
  'Sin cuenta': ['gris', CircleDashed],
  'Invitación pendiente': ['ambar', Send],
  'Cuenta activa': ['verde', UserCheck],
  'Acceso desactivado': ['rojo', Ban],
  Aprobada: ['verde', CircleCheck],
  Rechazada: ['rojo', CircleX],
  Completada: ['verde', CircleCheck],
  Vencida: ['rojo', TimerOff],
  Activo: ['verde', CircleCheck],
  Inactivo: ['gris', Ban],
  Retardo: ['ambar', Clock3],
  Reposo: ['azul', HeartPulse],
  Reconocimiento: ['verde', Award],
  Trabajador: ['gris', UserRound],
  Supervisor: ['azul', UsersRound],
  'RR. HH.': ['marino', ShieldCheck],
  'No requerido': ['gris', CircleMinus],
  Cargado: ['azul', FileUp],
  'En revisión': ['ambar', FileClock],
  Validado: ['verde', FileCheck2],
  Rechazado: ['rojo', CircleX],
  Adecuada: ['verde', CircleCheck],
  'Atención': ['ambar', TriangleAlert],
  'Crítica': ['rojo', CircleAlert],
  'Sin datos': ['gris', CircleDashed],
  Urgente: ['rojo', Siren],
  Protegido: ['azul', ShieldCheck],
  Vacaciones: ['verde', Palmtree],
  Permiso: ['azul', FileClock],
  Nacional: ['azul', Landmark],
  Empresa: ['gris', Building2],
  Realizada: ['azul', Send],
  'Por validar': ['ambar', Hourglass],
  Validada: ['verde', CircleCheck],
  'Corrección': ['rojo', CircleX],
  'En curso': ['azul', CircleDot],
  'Por iniciar': ['gris', CircleDashed],
  Conformidad: ['verde', UserCheck],
  Restringido: ['gris', Lock],
  'Campeón de inducción': ['marino', Trophy],
  'Onboarding Estrella': ['ambar', Star],
  'Inducción completada': ['verde', Medal],
  Obtenido: ['verde', CircleCheck],
  'Por obtener': ['gris', CircleDashed],
  Vigente: ['verde', CircleCheck],
  Anulado: ['gris', CircleSlash],
  General: ['gris', Building2],
  'En progreso': ['azul', CircleDot],
  'Pendiente de datos': ['gris', CircleDashed],
  'No elegible': ['ambar', CircleMinus],
  Elegible: ['verde', CircleCheck],
  Calculado: ['azul', BarChart3],
  Aprobado: ['verde', CircleCheck],
  'Pago registrado': ['marino', Candado],
  Cumple: ['verde', CircleCheck],
  'No cumple': ['rojo', CircleX],
  Propuesto: ['ambar', Clock3],
  Ordinario: ['gris', Award],
  'Inducción': ['azul', Medal],
  Objetivos: ['verde', CircleCheck],
  'Trabajo en equipo': ['azul', UsersRound],
  Calidad: ['marino', Star],
  'Estimación': ['ambar', BarChart3],
  Definitivo: ['marino', Candado],
  Provisional: ['ambar', Clock3],
  'Meta no alcanzada': ['ambar', CircleMinus],
  'Pendiente de información': ['gris', CircleDashed],
  'Con alertas': ['rojo', TriangleAlert],
  'Diferencia de saldo': ['ambar', CircleMinus],
  'Al día': ['verde', CircleCheck],
  Revisada: ['verde', CircleCheck],
  Anulada: ['gris', CircleSlash],
  'Plazos y saldos': ['ambar', Clock3],
  'Simulación': ['ambar', FilePen],
  Enviada: ['azul', Send],
  Devuelta: ['rojo', Undo2],
  Cerrada: ['marino', Candado],
  Cumplido: ['verde', CircleCheck],
  Vencido: ['rojo', TimerOff],
  Abierto: ['verde', CircleDot],
  Cerrado: ['gris', Candado],
  Activa: ['verde', CircleCheck],
  Borrador: ['gris', FilePen],
  Archivada: ['gris', Archive],
  Cuantitativo: ['azul', BarChart3],
  Cualitativo: ['gris', Star],
  Sobresaliente: ['marino', Trophy],
  Destacado: ['verde', Star],
  Satisfactorio: ['azul', CircleCheck],
  'En desarrollo': ['ambar', TriangleAlert],
  Insuficiente: ['rojo', CircleAlert],
  'Cumple la puntuación mínima': ['verde', CircleCheck],
  'No alcanza la puntuación mínima': ['ambar', CircleMinus],
  'Sin evaluación validada': ['gris', CircleDashed],
}

export function Etiqueta({ valor }: { valor: string }) {
  const [color, Icono] = ESTILOS[valor] ?? ['gris', Clock3]
  return <span className={`etiqueta ${color}`}><Icono size={14} aria-hidden />{valor}</span>
}

export function Persona({ nombre, detalle }: { nombre: string; detalle?: string }) {
  return (
    <div className="persona">
      <span className="avatar" aria-hidden>{iniciales(nombre)}</span>
      <div><strong>{nombre}</strong>{detalle && <small>{detalle}</small>}</div>
    </div>
  )
}

export function Progreso({ hechas, total, nombre }: { hechas: number; total: number; nombre: string }) {
  const pct = total ? Math.round((hechas / total) * 100) : 0
  return (
    <div className="progreso">
      <div className="progreso-texto"><span>{hechas} de {total} tareas</span><strong>{pct} %</strong></div>
      <div className="barra" role="progressbar" aria-label={`Inducción de ${nombre}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function Vacio({ titulo, texto, icono: Icono = Inbox }: { titulo: string; texto: string; icono?: LucideIcon }) {
  return <div className="vacio"><Icono size={32} aria-hidden /><strong>{titulo}</strong><p>{texto}</p></div>
}

export function Encabezado({ titulo, texto, children }: { titulo: string; texto: string; children?: ReactNode }) {
  return (
    <header className="encabezado">
      <div><h1>{titulo}</h1><p>{texto}</p></div>
      {children}
    </header>
  )
}

interface PropsControl { id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }

export function Campo({ etiqueta, error, children }: { etiqueta: string; error?: string; children: ReactElement<PropsControl> }) {
  const id = useId()
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      {cloneElement(children, { id, 'aria-invalid': !!error, 'aria-describedby': error ? `${id}-error` : undefined })}
      {error && <span className="error" id={`${id}-error`} role="alert">{error}</span>}
    </div>
  )
}

export function Buscador({ valor, cambiar, texto }: { valor: string; cambiar: (v: string) => void; texto: string }) {
  return (
    <div className="buscador">
      <Search size={18} aria-hidden />
      <input type="search" aria-label={texto} placeholder={texto} value={valor} onChange={(e) => cambiar(e.target.value)} />
    </div>
  )
}

interface PropsFiltro { nombre: string; todos: string; opciones: string[]; valor: string; cambiar: (v: string) => void }

export function Filtro({ nombre, todos, opciones, valor, cambiar }: PropsFiltro) {
  return (
    <select aria-label={nombre} value={valor} onChange={(e) => cambiar(e.target.value)}>
      <option value="">{todos}</option>
      {opciones.map((o) => <option key={o}>{o}</option>)}
    </select>
  )
}

export function Indicador({ titulo, valor, detalle, icono: Icono }: { titulo: string; valor: string | number; detalle: string; icono: LucideIcon }) {
  return (
    <article className="tarjeta indicador">
      <div><span>{titulo}</span><Icono size={20} aria-hidden /></div>
      <strong>{valor}</strong><small>{detalle}</small>
    </article>
  )
}

export function ErrorFormulario({ mensaje }: { mensaje: string }) {
  if (!mensaje) return null
  return <p className="alerta" role="alert"><CircleAlert size={18} aria-hidden />{mensaje}</p>
}

export function Cargando() {
  return <div className="cargando" role="status"><LoaderCircle size={28} aria-hidden />Cargando información…</div>
}
