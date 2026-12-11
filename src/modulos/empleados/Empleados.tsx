import { Pencil, UserCheck, UserX } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Buscador, Campo, Encabezado, ErrorFormulario, Etiqueta, Filtro, Persona, Vacio } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { NOMBRE_ROL, validarSupervisor } from '@/dominio/permisos'
import type { CambiosEmpleado, Departamento, Empleado } from '@/tipos'
import { formatear } from '@/utilidades/fechas'
import { normalizar } from '@/utilidades/texto'

function Editar({ empleado, cerrar }: { empleado: Empleado; cerrar: () => void }) {
  const { empleados, cargos, guardarEmpleado, avisar } = useSesion()
  const usuario = useUsuario()
  const propia = empleado.id === usuario.id
  const [f, setF] = useState<CambiosEmpleado>(empleado)
  const [dias, setDias] = useState(String(empleado.diasVacaciones))
  const [errores, setErrores] = useState<Record<string, string>>({})
  const { enviando, error, enviar } = useEnvio()
  // Solo opciones válidas: activas, con rol adecuado y sin crear ciclos.
  const supervisores = empleados.filter((e) => !validarSupervisor(empleado.id, e.id, empleados))

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const er: Record<string, string> = {}
    const n = Number(dias)
    if (f.nombre.trim().length < 3) er.nombre = 'Escribe el nombre completo.'
    if (f.cargo.trim().length < 2) er.cargo = 'Escribe el cargo.'
    if (dias.trim() === '' || !Number.isInteger(n) || n < 0 || n > 60) er.dias = 'Indica un número entero entre 0 y 60.'
    const sup = validarSupervisor(empleado.id, f.supervisorId, empleados)
    if (sup) er.supervisor = sup
    setErrores(er)
    if (Object.keys(er).length) return
    const ok = await enviar(() => guardarEmpleado(empleado.id, { ...f, nombre: f.nombre.trim(), cargo: f.cargo.trim(), diasVacaciones: n }))
    if (ok) { avisar('Ficha actualizada.'); cerrar() }
  }

  return (
    <Modal titulo="Editar ficha" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <div className="datos-fijos">
          <div><small>Correo de acceso</small>{empleado.correo}</div>
          <div><small>Rol</small><Etiqueta valor={NOMBRE_ROL[empleado.rol]} /></div>
        </div>
        <Campo etiqueta="Nombre completo" error={errores.nombre}><input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo>
        <div className="campos">
          <Campo etiqueta="Cargo" error={errores.cargo}><input list="catalogo-cargos" value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} /></Campo>
          <datalist id="catalogo-cargos">{cargos.map((c) => <option key={c} value={c} />)}</datalist>
          <Campo etiqueta="Departamento">
            <select value={f.departamento} onChange={(e) => setF({ ...f, departamento: e.target.value as Departamento })}>
              {DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </Campo>
        </div>
        <Campo etiqueta="Supervisor directo" error={errores.supervisor}>
          <select value={f.supervisorId ?? ''} onChange={(e) => setF({ ...f, supervisorId: e.target.value || null })}>
            <option value="">Sin supervisor</option>
            {supervisores.map((s) => <option key={s.id} value={s.id}>{s.nombre} ({s.cargo})</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Días de vacaciones disponibles" error={errores.dias}>
          <input type="number" min="0" max="60" disabled={propia} value={dias} onChange={(e) => setDias(e.target.value)} />
        </Campo>
        <p className="nota">{propia ? 'No puedes modificar tu propio saldo. ' : ''}El correo, el rol y el acceso se gestionan en «Cuentas y accesos».</p>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Guardar cambios</button></div>
      </form>
    </Modal>
  )
}

function CambiarEstado({ empleado, cerrar }: { empleado: Empleado; cerrar: () => void }) {
  const { guardarEmpleado, avisar } = useSesion()
  const { enviando, error, enviar } = useEnvio()
  const confirmar = async () => {
    const ok = await enviar(() => guardarEmpleado(empleado.id, { ...empleado, activo: !empleado.activo }))
    if (ok) { avisar(empleado.activo ? 'Empleado desactivado.' : 'Empleado reactivado.'); cerrar() }
  }
  return (
    <Modal titulo={empleado.activo ? 'Desactivar empleado' : 'Reactivar empleado'} cerrar={cerrar}>
      <p>{empleado.activo ? `${empleado.nombre} no podrá entrar ni recibir nuevas tareas o incidencias. Su historial se conservará.` : `${empleado.nombre} volverá a estar disponible.`}</p>
      <ErrorFormulario mensaje={error} />
      <div className="acciones">
        <button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button>
        <button type="button" disabled={enviando} className={empleado.activo ? 'boton peligro' : 'boton'} onClick={confirmar}>{empleado.activo ? 'Desactivar' : 'Reactivar'}</button>
      </div>
    </Modal>
  )
}

export function Empleados() {
  const { empleados } = useSesion()
  const usuario = useUsuario()
  const [texto, setTexto] = useState('')
  const [depto, setDepto] = useState('')
  const [rol, setRol] = useState('')
  const [estado, setEstado] = useState('')
  const [editando, setEditando] = useState<Empleado | null>(null)
  const [cambiando, setCambiando] = useState<Empleado | null>(null)
  const nombre = (id: string | null) => empleados.find((e) => e.id === id)?.nombre

  const visibles = empleados.filter((e) =>
    normalizar(`${e.nombre} ${e.correo} ${e.cargo}`).includes(normalizar(texto)) &&
    (!depto || e.departamento === depto) &&
    (!rol || NOMBRE_ROL[e.rol] === rol) &&
    (!estado || (e.activo ? 'Activo' : 'Inactivo') === estado))

  return (
    <>
      <Encabezado titulo="Gestión de empleados" texto="Consulta y actualiza las fichas del personal." />
      <section className="tarjeta">
        <div className="filtros">
          <Buscador valor={texto} cambiar={setTexto} texto="Buscar por nombre, correo o cargo" />
          <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={DEPARTAMENTOS} valor={depto} cambiar={setDepto} />
          <Filtro nombre="Rol" todos="Todos los roles" opciones={Object.values(NOMBRE_ROL)} valor={rol} cambiar={setRol} />
          <Filtro nombre="Estado" todos="Todos los estados" opciones={['Activo', 'Inactivo']} valor={estado} cambiar={setEstado} />
        </div>
        <p className="conteo" role="status">{visibles.length} de {empleados.length} empleados</p>
        {visibles.length === 0 ? <Vacio titulo="Sin resultados" texto="Prueba con otra búsqueda o cambia los filtros." /> : (
          <table>
            <thead><tr><th>Empleado</th><th>Cargo y departamento</th><th>Supervisor</th><th>Rol</th><th>Ingreso</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>{visibles.map((e) => (
              <tr key={e.id}>
                <td data-etiqueta="Empleado"><Persona nombre={e.nombre} detalle={e.correo} /></td>
                <td data-etiqueta="Cargo"><div>{e.cargo}<small>{e.departamento}</small></div></td>
                <td data-etiqueta="Supervisor">{nombre(e.supervisorId) ?? <span className="suave">Sin asignar</span>}</td>
                <td data-etiqueta="Rol"><Etiqueta valor={NOMBRE_ROL[e.rol]} /></td>
                <td data-etiqueta="Ingreso">{formatear(e.ingreso)}</td>
                <td data-etiqueta="Estado"><Etiqueta valor={e.activo ? 'Activo' : 'Inactivo'} /></td>
                <td data-etiqueta="Acciones"><div className="botones">
                  <button type="button" className="icono" title="Editar" aria-label={`Editar a ${e.nombre}`} onClick={() => setEditando(e)}><Pencil size={18} /></button>
                  <button type="button" className="icono" disabled={e.id === usuario.id} title={e.id === usuario.id ? 'No puedes desactivar tu propia ficha' : e.activo ? 'Desactivar' : 'Reactivar'} aria-label={`${e.activo ? 'Desactivar' : 'Reactivar'} a ${e.nombre}`} onClick={() => setCambiando(e)}>
                    {e.activo ? <UserX size={18} /> : <UserCheck size={18} />}
                  </button>
                </div></td>
              </tr>))}
            </tbody>
          </table>)}
      </section>
      {editando && <Editar empleado={editando} cerrar={() => setEditando(null)} />}
      {cambiando && <CambiarEstado empleado={cambiando} cerrar={() => setCambiando(null)} />}
    </>
  )
}
