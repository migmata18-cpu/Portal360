import { useState } from 'react'
import { Encabezado, Filtro } from '@/componentes/Basicos'
import { CalendarioMensual } from '@/componentes/Calendario'
import { useSesion, useUsuario } from '@/contexto/sesion'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { equipoDe } from '@/dominio/permisos'
import type { Ausencia, Departamento } from '@/tipos'
import { SubnavEquipo } from '../equipo/MiEquipo'

export function CalendarioRRHH() {
  const { empleados, ausencias, plantilla, configuracion } = useSesion()
  const [depto, setDepto] = useState('')
  const [persona, setPersona] = useState('')
  const nombres = new Map(empleados.map((e) => [e.id, e.nombre]))
  const visibles = ausencias.filter((a) => (!depto || a.departamento === depto) && (!persona || nombres.get(a.empleadoId ?? '') === persona))
  const opciones = empleados.filter((e) => e.activo && (!depto || e.departamento === depto)).map((e) => e.nombre)

  return (
    <>
      <Encabezado titulo="Calendario general" texto="Vacaciones y permisos del personal. Elige un departamento para ver su cobertura." />
      <section className="tarjeta">
        <div className="filtros">
          <Filtro nombre="Departamento" todos="Todos los departamentos" opciones={DEPARTAMENTOS} valor={depto} cambiar={(v) => { setDepto(v); setPersona('') }} />
          <Filtro nombre="Empleado" todos="Todas las personas" opciones={opciones} valor={persona} cambiar={setPersona} />
        </div>
        <CalendarioMensual ausencias={visibles} config={configuracion} plantilla={plantilla}
          departamento={(depto as Departamento) || null}
          nombre={(a) => nombres.get(a.empleadoId ?? '') ?? 'Sin nombre'}
          enlace={(a) => (a.solicitudId ? `/rrhh/solicitudes/${a.solicitudId}` : null)} />
      </section>
    </>
  )
}

/** Calendario del supervisor: su equipo directo, sin motivos ni tipos de permiso. */
export function CalendarioEquipo() {
  const { empleados, ausencias, plantilla, configuracion } = useSesion()
  const usuario = useUsuario()
  const equipo = equipoDe(usuario.id, empleados)
  const [persona, setPersona] = useState('')
  const ids = new Set([usuario.id, ...equipo.map((e) => e.id)])
  const nombres = new Map(empleados.map((e) => [e.id, e.nombre]))
  const delEquipo = ausencias.filter((a) => a.empleadoId && ids.has(a.empleadoId))
  const visibles = delEquipo.filter((a) => !persona || nombres.get(a.empleadoId!) === persona)
  const deptos = [...new Set([usuario.departamento, ...equipo.map((e) => e.departamento)])]
  const [depto, setDepto] = useState<string>(deptos[0])

  const nombre = (a: Ausencia) => (a.empleadoId === usuario.id ? 'Tú' : nombres.get(a.empleadoId ?? '') ?? 'Persona del departamento')
  return (
    <>
      <Encabezado titulo="Calendario del equipo" texto="Ausencias de tu equipo directo y cobertura del departamento. No se muestran motivos ni tipos de permiso." />
      <SubnavEquipo />
      <section className="tarjeta">
        <div className="filtros">
          <Filtro nombre="Persona" todos="Todo el equipo" opciones={equipo.map((e) => e.nombre)} valor={persona} cambiar={setPersona} />
          {deptos.length > 1 && <Filtro nombre="Cobertura de" todos="Sin cobertura" opciones={deptos} valor={depto} cambiar={setDepto} />}
        </div>
        {/* La cobertura usa todas las ausencias del departamento, aunque sean anónimas. */}
        <CalendarioMensual ausencias={persona ? visibles : [...visibles, ...ausencias.filter((a) => !a.empleadoId)]} config={configuracion} plantilla={plantilla}
          departamento={(depto as Departamento) || null} nombre={nombre}
          enlace={(a) => (a.solicitudId && a.empleadoId === usuario.id ? `/portal/solicitudes/${a.solicitudId}` : null)} />
      </section>
    </>
  )
}
