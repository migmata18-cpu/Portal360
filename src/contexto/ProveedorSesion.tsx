import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Repositorio } from '@/datos/repositorio'
import { crearRepositorioDemo } from '@/datos/repositorioDemo'
import { crearConfiguracion } from '@/dominio/configuracion'
import type { Datos } from '@/tipos'
import { Contexto, type ContextoSesion } from './sesion'

const CLAVE = 'portal360-cuenta-demo'
const VACIO: Datos = { empleados: [], solicitudes: [], inducciones: [], plantillas: [], reconocimientos: [], matrices: [], objetivos: [], ciclos: [], evaluaciones: [], planes: [], bonos: [], tasas: [], verificaciones: [], distinciones: [], compensaciones: [], postergaciones: [], estimaciones: [], incidencias: [], soportes: [], ausencias: [], plantilla: {}, configuracion: crearConfiguracion() }
const repositorioPredeterminado = crearRepositorioDemo()

function leerCuenta(): string | null {
  try {
    return sessionStorage.getItem(CLAVE)
  } catch {
    return null
  }
}

// MODO DE DEMOSTRACIÓN: recuerda la cuenta elegida, pero no autentica.
// El rol nunca se elige: sale de la ficha del empleado.
export function ProveedorSesion({ children, repositorio = repositorioPredeterminado }: { children: ReactNode; repositorio?: Repositorio }) {
  const [usuarioId, setUsuarioId] = useState<string | null>(leerCuenta)
  const [cargados, setCargados] = useState<{ para: string; datos: Datos } | null>(null)
  const [aviso, setAviso] = useState<ContextoSesion['aviso']>(null)

  const avisar = useCallback((texto: string) => setAviso({ id: Date.now(), texto }), [])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 4500)
    return () => clearTimeout(t)
  }, [aviso])

  useEffect(() => {
    if (!usuarioId) return
    let vigente = true
    void repositorio.cargar(usuarioId).then((datos) => { if (vigente) setCargados({ para: usuarioId, datos }) })
    return () => { vigente = false }
  }, [usuarioId, repositorio])

  const guardarCuenta = (id: string | null) => {
    setUsuarioId(id)
    try {
      if (id) sessionStorage.setItem(CLAVE, id)
      else sessionStorage.removeItem(CLAVE)
    } catch {
      // Sin almacenamiento, la sesión dura hasta recargar la página.
    }
  }

  const datos = usuarioId && cargados?.para === usuarioId ? cargados.datos : null
  const usuario = datos?.empleados.find((e) => e.id === usuarioId) ?? null

  // Ejecuta una acción como la persona en sesión y vuelve a leer lo que puede ver.
  const como = <A extends unknown[]>(accion: (usuarioId: string, ...args: A) => Promise<void>) =>
    async (...args: A) => {
      if (!usuarioId) throw new Error('No hay una sesión activa.')
      await accion(usuarioId, ...args)
      const nuevos = await repositorio.cargar(usuarioId)
      setCargados({ para: usuarioId, datos: nuevos })
    }

  const valor: ContextoSesion = {
    ...(datos ?? VACIO),
    usuario,
    cargando: !!usuarioId && !datos,
    aviso,
    avisar,
    iniciar: guardarCuenta,
    salir: () => guardarCuenta(null),
    guardarEmpleado: como(repositorio.guardarEmpleado),
    crearSolicitud: como(repositorio.crearSolicitud),
    planificarVacaciones: como(repositorio.planificarVacaciones),
    cargarSoporte: como(repositorio.cargarSoporte),
    revisarSoporte: como(repositorio.revisarSoporte),
    guardarConfiguracion: como(repositorio.guardarConfiguracion),
    resolverSolicitud: como(repositorio.resolverSolicitud),
    guardarAvatar: como(repositorio.guardarAvatar),
    guardarPlantilla: como(repositorio.guardarPlantilla),
    asignarInduccion: como(repositorio.asignarInduccion),
    entregarTarea: como(repositorio.entregarTarea),
    revisarTarea: como(repositorio.revisarTarea),
    observarTarea: como(repositorio.observarTarea),
    extenderPlazo: como(repositorio.extenderPlazo),
    anularReconocimiento: como(repositorio.anularReconocimiento),
    guardarMatriz: como(repositorio.guardarMatriz),
    cambiarEstadoMatriz: como(repositorio.cambiarEstadoMatriz),
    guardarObjetivo: como(repositorio.guardarObjetivo),
    registrarAvance: como(repositorio.registrarAvance),
    presentarEvidencia: como(repositorio.presentarEvidencia),
    guardarCiclo: como(repositorio.guardarCiclo),
    cerrarCiclo: como(repositorio.cerrarCiclo),
    asignarEvaluaciones: como(repositorio.asignarEvaluaciones),
    reasignarEvaluador: como(repositorio.reasignarEvaluador),
    guardarEvaluacion: como(repositorio.guardarEvaluacion),
    enviarEvaluacion: como(repositorio.enviarEvaluacion),
    revisarEvaluacion: como(repositorio.revisarEvaluacion),
    cerrarEvaluacion: como(repositorio.cerrarEvaluacion),
    observarEvaluacion: como(repositorio.observarEvaluacion),
    responderObservacion: como(repositorio.responderObservacion),
    guardarPlan: como(repositorio.guardarPlan),
    cambiarEstadoPlan: como(repositorio.cambiarEstadoPlan),
    registrarTasa: como(repositorio.registrarTasa),
    verificarCondicion: como(repositorio.verificarCondicion),
    calcularBonos: como(repositorio.calcularBonos),
    avanzarBono: como(repositorio.avanzarBono),
    registrarPago: como(repositorio.registrarPago),
    anularBono: como(repositorio.anularBono),
    ajustarPago: como(repositorio.ajustarPago),
    guardarCondiciones: como(repositorio.guardarCondiciones),
    registrarSalario: como(repositorio.registrarSalario),
    registrarPostergacion: como(repositorio.registrarPostergacion),
    guardarEstimacion: como(repositorio.guardarEstimacion),
    anularEstimacion: como(repositorio.anularEstimacion),
    conciliarSaldo: como(repositorio.conciliarSaldo),
    proponerReconocimiento: como(repositorio.proponerReconocimiento),
    revisarReconocimiento: como(repositorio.revisarReconocimiento),
    anularDistincion: como(repositorio.anularDistincion),
    registrarIncidencia: como(repositorio.registrarIncidencia),
  }

  return <Contexto value={valor}>{children}</Contexto>
}
