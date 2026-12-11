import { Ban, FlaskConical, KeyRound, MailPlus, RefreshCw, Send, ShieldCheck, UserCheck, UserPlus, UserRoundCog, Users } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Indicador, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { accionesPermitidas, errorCambioRol, HORAS_INVITACION, validarNuevoEmpleado } from '@/dominio/accesos'
import { NOMBRE_ROL, puedeSupervisar } from '@/dominio/permisos'
import type { Acceso, AccionAcceso, Departamento, Empleado, EstadoAcceso, NuevoEmpleado, Rol } from '@/tipos'
import { hoy } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'

const ESTADOS: EstadoAcceso[] = ['Sin cuenta', 'Invitación pendiente', 'Cuenta activa', 'Acceso desactivado']
const ROLES: Rol[] = ['trabajador', 'supervisor', 'admin']

const fechaHora = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('es-VE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—'

/** Detalle breve bajo el estado de la cuenta. */
function detalleCuenta(a: Acceso): string | null {
  if (a.estado === 'Invitación pendiente') return `Enviada ${fechaHora(a.invitacionEnviada)} · vence ${fechaHora(a.invitacionVence)}`
  if (a.invitacionVencida && a.estado === 'Sin cuenta') return 'La última invitación venció sin usarse'
  if (a.ultimoAcceso) return `Último acceso ${fechaHora(a.ultimoAcceso)}`
  return null
}

function NuevaFicha({ cerrar }: { cerrar: () => void }) {
  const { empleados, cargos, crearEmpleado, avisar } = useSesion()
  const [f, setF] = useState<NuevoEmpleado>({ nombre: '', correo: '', cargo: cargos[0] ?? '', departamento: 'Tecnología', rol: 'trabajador', supervisorId: null, ingreso: hoy(), diasVacaciones: 15 })
  const [dias, setDias] = useState('15')
  const [errores, setErrores] = useState<Partial<Record<keyof NuevoEmpleado, string>>>({})
  const { enviando, error, enviar } = useEnvio()
  const supervisores = empleados.filter(puedeSupervisar)

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const nuevo = { ...f, diasVacaciones: dias.trim() === '' ? Number.NaN : Number(dias) }
    const er = validarNuevoEmpleado(nuevo, empleados, cargos, hoy())
    setErrores(er)
    if (Object.keys(er).length) return
    const ok = await enviar(() => crearEmpleado(nuevo))
    if (ok) { avisar(`Ficha creada. Estado: «Sin cuenta». Ya puedes invitar a ${nuevo.nombre.trim()}.`); cerrar() }
  }

  return (
    <Modal titulo="Nueva ficha de empleado" cerrar={cerrar} ancho>
      <form noValidate onSubmit={guardar}>
        <p className="suave">La ficha se crea sin cuenta. Después envía la invitación para que la persona defina su contraseña.</p>
        <div className="campos">
          <Campo etiqueta="Nombre completo" error={errores.nombre}><input value={f.nombre} maxLength={120} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo>
          <Campo etiqueta="Correo de acceso" error={errores.correo}><input type="email" autoCapitalize="none" value={f.correo} onChange={(e) => setF({ ...f, correo: e.target.value })} /></Campo>
        </div>
        <div className="campos">
          <Campo etiqueta="Cargo" error={errores.cargo}>
            <select value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })}>
              {cargos.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Departamento" error={errores.departamento}>
            <select value={f.departamento} onChange={(e) => setF({ ...f, departamento: e.target.value as Departamento })}>
              {DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </Campo>
        </div>
        <div className="campos">
          <Campo etiqueta="Rol" error={errores.rol}>
            <select value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value as Rol })}>
              {ROLES.map((r) => <option key={r} value={r}>{NOMBRE_ROL[r]}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Supervisor directo" error={errores.supervisorId}>
            <select value={f.supervisorId ?? ''} onChange={(e) => setF({ ...f, supervisorId: e.target.value || null })}>
              <option value="">Sin supervisor</option>
              {supervisores.map((s) => <option key={s.id} value={s.id}>{s.nombre} ({s.cargo})</option>)}
            </select>
          </Campo>
        </div>
        <div className="campos">
          <Campo etiqueta="Fecha de ingreso" error={errores.ingreso}><input type="date" value={f.ingreso} onChange={(e) => setF({ ...f, ingreso: e.target.value })} /></Campo>
          <Campo etiqueta="Días de vacaciones disponibles" error={errores.diasVacaciones}><input type="number" min="0" max="60" value={dias} onChange={(e) => setDias(e.target.value)} /></Campo>
        </div>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}><UserPlus size={18} aria-hidden />Crear ficha</button></div>
      </form>
    </Modal>
  )
}

const TEXTOS: Record<AccionAcceso, { titulo: string; boton: string }> = {
  invitar: { titulo: 'Enviar invitación', boton: 'Enviar invitación' },
  reenviar: { titulo: 'Reenviar invitación', boton: 'Reenviar' },
  desactivar: { titulo: 'Desactivar acceso', boton: 'Desactivar acceso' },
  reactivar: { titulo: 'Reactivar acceso', boton: 'Reactivar acceso' },
  sincronizar: { titulo: 'Reintentar en Supabase Auth', boton: 'Reintentar en Supabase Auth' },
}

function ConfirmarAccion({ empleado, accion, cerrar }: { empleado: Empleado; accion: AccionAcceso; cerrar: () => void }) {
  const { gestionarAcceso, avisar, modo, recargar } = useSesion()
  const [motivo, setMotivo] = useState('')
  const [errorMotivo, setErrorMotivo] = useState<string>()
  const { enviando, error, enviar } = useEnvio()
  const reintento = useEnvio()
  const conMotivo = accion === 'desactivar' || accion === 'reactivar'
  // La base ya cambió, pero Supabase Auth no respondió: se puede volver a aplicar sin repetir la acción.
  const authPendiente = modo === 'autenticado' && conMotivo && error.includes('Atención:')

  const reintentar = async () => {
    if (await reintento.enviar(() => gestionarAcceso(empleado.id, 'sincronizar', ''))) {
      avisar(`La cuenta de ${empleado.nombre} quedó igual en Supabase Auth que en Portal360.`)
      cerrar()
    }
  }

  const confirmar = async (e: FormEvent) => {
    e.preventDefault()
    if (conMotivo && motivo.trim().length < 10) { setErrorMotivo('Explica el motivo con al menos 10 caracteres.'); return }
    setErrorMotivo(undefined)
    const ok = await enviar(() => gestionarAcceso(empleado.id, accion, motivo.trim()))
    if (ok) {
      const demo = modo === 'demo' ? ' (simulado: no se envió ningún correo)' : ''
      avisar({
        invitar: `Invitación enviada a ${empleado.correo}${demo}.`,
        reenviar: `Invitación reenviada a ${empleado.correo}${demo}.`,
        desactivar: `Acceso de ${empleado.nombre} desactivado.`,
        reactivar: `Acceso de ${empleado.nombre} reactivado.`,
        sincronizar: `La cuenta de ${empleado.nombre} quedó igual en Supabase Auth que en Portal360.`,
      }[accion])
      cerrar()
    } else {
      await recargar() // la acción pudo completarse en parte (por ejemplo, la base sí, Auth no)
    }
  }

  return (
    <Modal titulo={TEXTOS[accion].titulo} cerrar={cerrar}>
      <form noValidate onSubmit={confirmar}>
        <div className="datos-fijos">
          <div><small>Persona</small>{empleado.nombre}</div>
          <div><small>Correo</small>{empleado.correo}</div>
        </div>
        {(accion === 'invitar' || accion === 'reenviar') && (
          <p className="nota">{modo === 'demo'
            ? <><FlaskConical size={18} aria-hidden />Demostración: la invitación se simula y no se envía ningún correo.</>
            : <><MailPlus size={18} aria-hidden />Supabase enviará un enlace de un solo uso que vence en {HORAS_INVITACION} horas. {accion === 'reenviar' ? 'El enlace anterior deja de contar como vigente.' : ''}</>}
          </p>
        )}
        {accion === 'desactivar' && <p>{empleado.nombre} dejará de ver y hacer cualquier cosa en Portal360 de inmediato y no podrá volver a iniciar sesión. Su ficha e historial se conservan.</p>}
        {accion === 'reactivar' && <p>{empleado.nombre} podrá volver a entrar con su cuenta (o recibir una invitación, si aún no la tiene).</p>}
        {accion === 'sincronizar' && <p>Vuelve a aplicar en Supabase Auth lo que indica Portal360: si el acceso está desactivado, la cuenta queda bloqueada; si está activo, desbloqueada. Úsalo si una desactivación o reactivación anterior avisó de un fallo de Auth. Se puede repetir sin riesgo.</p>}
        {conMotivo && (
          <Campo etiqueta="Motivo (queda registrado)" error={errorMotivo}>
            <textarea rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </Campo>
        )}
        <ErrorFormulario mensaje={reintento.error || error} />
        <div className="acciones">
          <button type="button" className="boton secundario" onClick={cerrar}>{authPendiente ? 'Cerrar' : 'Cancelar'}</button>
          {authPendiente
            ? <button type="button" className="boton" disabled={reintento.enviando} onClick={reintentar}>{TEXTOS.sincronizar.boton}</button>
            : <button className={accion === 'desactivar' ? 'boton peligro' : 'boton'} disabled={enviando}>{TEXTOS[accion].boton}</button>}
        </div>
      </form>
    </Modal>
  )
}

function CambiarRol({ empleado, cerrar }: { empleado: Empleado; cerrar: () => void }) {
  const { empleados, cambiarRol, avisar } = useSesion()
  const usuario = useUsuario()
  const [rol, setRol] = useState<Rol>(empleado.rol)
  const [errorRol, setErrorRol] = useState<string>()
  const { enviando, error, enviar } = useEnvio()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (rol === empleado.rol) { cerrar(); return }
    const problema = errorCambioRol(usuario.id, empleado.id, rol, empleados)
    setErrorRol(problema)
    if (problema) return
    const ok = await enviar(() => cambiarRol(empleado.id, rol))
    if (ok) { avisar(`${empleado.nombre} ahora tiene el rol ${NOMBRE_ROL[rol]}.`); cerrar() }
  }

  return (
    <Modal titulo="Cambiar rol" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p>El rol define qué puede ver y hacer {empleado.nombre}. Se aplica en su siguiente consulta, sin nueva invitación.</p>
        <Campo etiqueta="Rol" error={errorRol}>
          <select value={rol} onChange={(e) => setRol(e.target.value as Rol)}>
            {ROLES.map((r) => <option key={r} value={r}>{NOMBRE_ROL[r]}</option>)}
          </select>
        </Campo>
        {rol === 'admin' && empleado.rol !== 'admin' && <p className="nota"><ShieldCheck size={18} aria-hidden />El rol de RR. HH. da acceso a información salarial, médica y documental de todo el personal.</p>}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar rol</button></div>
      </form>
    </Modal>
  )
}

const ICONO_ACCION: Record<AccionAcceso, typeof Send> = { invitar: Send, reenviar: RefreshCw, desactivar: Ban, reactivar: UserCheck, sincronizar: RefreshCw }

export function Accesos() {
  const { empleados, accesos, modo, recargar } = useSesion()
  const usuario = useUsuario()
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState('')
  const [creando, setCreando] = useState(false)
  const [accion, setAccion] = useState<{ empleado: Empleado; accion: AccionAcceso } | null>(null)
  const [rolDe, setRolDe] = useState<Empleado | null>(null)
  const [actualizando, setActualizando] = useState(false)
  useEffect(() => { document.title = 'Cuentas y accesos | Portal360' }, [])

  const porId = useMemo(() => new Map<string, Acceso>(accesos.map((a) => [a.empleadoId, a])), [accesos])
  const conteo = (e: EstadoAcceso) => accesos.filter((a) => a.estado === e).length
  const filas = empleados
    .map((e) => ({ e, a: porId.get(e.id) }))
    .filter(({ e, a }) => normalizar(`${e.nombre} ${e.correo} ${e.cargo}`).includes(normalizar(texto)) && (!estado || a?.estado === estado))

  const actualizar = async () => { setActualizando(true); await recargar(); setActualizando(false) }

  return (
    <>
      <Encabezado titulo="Cuentas y accesos" texto="Crea fichas, invita al personal y controla quién puede entrar a Portal360.">
        <div className="botones">
          <button type="button" className="boton secundario" onClick={actualizar} disabled={actualizando}><RefreshCw size={18} aria-hidden />Actualizar</button>
          <button type="button" className="boton" onClick={() => setCreando(true)}><UserPlus size={18} aria-hidden />Nueva ficha</button>
        </div>
      </Encabezado>

      <p className={modo === 'demo' ? 'nota separada-abajo' : 'nota secundaria separada-abajo'}>
        {modo === 'demo'
          ? <><FlaskConical size={18} aria-hidden />Demostración: los estados son ficticios y las invitaciones se simulan. No se envía ningún correo.</>
          : <><ShieldCheck size={18} aria-hidden />Las invitaciones, desactivaciones y reactivaciones se ejecutan en el servidor (Edge Function), que vuelve a comprobar tu rol en la base.</>}
      </p>

      <section className="indicadores">
        <Indicador titulo="Sin cuenta" valor={conteo('Sin cuenta')} detalle="Fichas listas para invitar" icono={Users} />
        <Indicador titulo="Invitación pendiente" valor={conteo('Invitación pendiente')} detalle={`El enlace vence en ${HORAS_INVITACION} h`} icono={Send} />
        <Indicador titulo="Cuenta activa" valor={conteo('Cuenta activa')} detalle="Pueden iniciar sesión" icono={KeyRound} />
        <Indicador titulo="Acceso desactivado" valor={conteo('Acceso desactivado')} detalle="Sin acceso a Portal360" icono={Ban} />
      </section>

      <section className="tarjeta">
        <div className="filtros">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por nombre, correo o cargo" />
          <Filtro nombre="Estado de la cuenta" todos="Todos los estados" opciones={ESTADOS} valor={estado} cambiar={setEstado} />
        </div>
        <p className="conteo" role="status">{filas.length} de {empleados.length} fichas</p>
        {filas.length === 0 ? <Vacio titulo="Sin resultados" texto="Prueba con otra búsqueda o cambia el filtro." /> : (
          <table>
            <thead><tr><th>Empleado</th><th>Cargo y departamento</th><th>Rol</th><th>Cuenta</th><th>Acciones</th></tr></thead>
            <tbody>{filas.map(({ e, a }) => {
              const propia = e.id === usuario.id
              const acciones = a ? accionesPermitidas(a.estado, e.activo, propia) : []
              // Recuperación (solo con Supabase real): volver a aplicar en Auth el bloqueo que indica la base.
              if (a && modo === 'autenticado' && !propia && (a.estado === 'Cuenta activa' || a.estado === 'Acceso desactivado')) acciones.push('sincronizar')
              return (
                <tr key={e.id}>
                  <td data-etiqueta="Empleado"><Persona nombre={e.nombre} detalle={e.correo} /></td>
                  <td data-etiqueta="Cargo"><div>{e.cargo}<small>{e.departamento}</small></div></td>
                  <td data-etiqueta="Rol"><Etiqueta valor={NOMBRE_ROL[e.rol]} /></td>
                  <td data-etiqueta="Cuenta">{a ? <Etiqueta valor={a.estado} /> : '—'}
                    {a && detalleCuenta(a) && <small className="suave bloque">{detalleCuenta(a)}</small>}
                    {!e.activo && <small className="suave bloque">Ficha inactiva</small>}</td>
                  <td data-etiqueta="Acciones"><div className="botones">
                    {acciones.map((x) => {
                      const Icono = ICONO_ACCION[x]
                      const soloIcono = x === 'desactivar' || x === 'sincronizar'
                      return <button key={x} type="button" className={soloIcono ? 'icono' : 'enlace-boton'} title={TEXTOS[x].titulo}
                        aria-label={`${TEXTOS[x].titulo}: ${e.nombre}`} onClick={() => setAccion({ empleado: e, accion: x })}>
                        <Icono size={16} aria-hidden />{!soloIcono && <span>{TEXTOS[x].boton}</span>}
                      </button>
                    })}
                    <button type="button" className="icono" disabled={propia} title={propia ? 'No puedes cambiar tu propio rol' : 'Cambiar rol'}
                      aria-label={`Cambiar el rol de ${e.nombre}`} onClick={() => setRolDe(e)}><UserRoundCog size={18} aria-hidden /></button>
                    {propia && <small className="suave">Tu cuenta</small>}
                  </div></td>
                </tr>
              )
            })}</tbody>
          </table>)}
      </section>
      {creando && <NuevaFicha cerrar={() => setCreando(false)} />}
      {accion && <ConfirmarAccion empleado={accion.empleado} accion={accion.accion} cerrar={() => setAccion(null)} />}
      {rolDe && <CambiarRol empleado={rolDe} cerrar={() => setRolDe(null)} />}
    </>
  )
}
