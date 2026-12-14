import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { obtenerCliente } from '@/autenticacion/cliente'
import { ENTORNO } from '@/autenticacion/entorno'
import { mensajeCuenta } from '@/autenticacion/mensajes'
import { crearRepositorioSupabase, enlaceArchivo, leerMiCuenta } from '@/autenticacion/repositorioSupabase'
import { AccesoDenegado, ErrorPortal, type Repositorio } from '@/datos/repositorio'
import { crearRepositorioDemo } from '@/datos/repositorioDemo'
import { crearConfiguracion } from '@/dominio/configuracion'
import type { Archivo, Datos } from '@/tipos'
import { Contexto, type Acciones, type ContextoSesion } from './sesion'

const CLAVE = 'portal360-cuenta-demo'
const VACIO: Datos = { empleados: [], solicitudes: [], inducciones: [], plantillas: [], reconocimientos: [], matrices: [], objetivos: [], ciclos: [], evaluaciones: [], planes: [], bonos: [], tasas: [], verificaciones: [], distinciones: [], compensaciones: [], postergaciones: [], estimaciones: [], incidencias: [], soportes: [], ausencias: [], plantilla: {}, configuracion: crearConfiguracion(), accesos: [], cargos: [] }

/** Minutos sin actividad tras los que se cierra la sesión real. */
export const MINUTOS_INACTIVIDAD = 30
/** Cada cuánto se vuelve a comprobar en la base que la cuenta sigue habilitada. */
const MINUTOS_VERIFICACION = 5

interface PropsNucleo {
  modo: ContextoSesion['modo']
  usuarioId: string | null
  repositorio: Repositorio | null
  verificando: boolean
  mensajeAcceso: string | null
  iniciar: (id: string) => void
  salir: () => void
  /** La base o la demostración rechazaron la sesión: se cierra y se explica el motivo. */
  denegar: (mensaje: string) => void
  /** Modo autenticado: enlace firmado y temporal de un archivo privado. */
  enlace?: (archivo: Archivo) => Promise<string>
  children: ReactNode
}

/** Parte común a los dos modos: carga lo que la persona puede ver y expone las acciones. */
function Nucleo({ modo, usuarioId, repositorio, verificando, mensajeAcceso, iniciar, salir, denegar, enlace, children }: PropsNucleo) {
  const [cargados, setCargados] = useState<{ para: string; datos: Datos } | null>(null)
  const [aviso, setAviso] = useState<ContextoSesion['aviso']>(null)
  const [salidaVoluntaria, setSalidaVoluntaria] = useState(false)
  if (usuarioId && salidaVoluntaria) setSalidaVoluntaria(false)
  const avisar = useCallback((texto: string) => setAviso({ id: Date.now(), texto }), [])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 4500)
    return () => clearTimeout(t)
  }, [aviso])

  const leer = useCallback(async (id: string, repo: Repositorio) => {
    try {
      const datos = await repo.cargar(id)
      return datos
    } catch (e) {
      denegar(e instanceof ErrorPortal ? e.message : 'No se pudo cargar tu información. Inicia sesión de nuevo.')
      return null
    }
  }, [denegar])

  useEffect(() => {
    if (!usuarioId || !repositorio) return
    let vigente = true
    void leer(usuarioId, repositorio).then((datos) => { if (vigente && datos) setCargados({ para: usuarioId, datos }) })
    return () => { vigente = false }
  }, [usuarioId, repositorio, leer])

  const recargar = useCallback(async () => {
    if (!usuarioId || !repositorio) return
    const datos = await leer(usuarioId, repositorio)
    if (datos) setCargados({ para: usuarioId, datos })
  }, [usuarioId, repositorio, leer])

  const datos = usuarioId && cargados?.para === usuarioId ? cargados.datos : null
  const usuario = datos?.empleados.find((e) => e.id === usuarioId) ?? null

  // Cada acción se ejecuta como la persona en sesión y después se vuelve a leer lo que puede ver.
  const acciones = {} as Record<string, unknown>
  if (repositorio) {
    for (const [nombre, accion] of Object.entries(repositorio)) {
      if (nombre === 'cargar') continue
      acciones[nombre] = async (...args: unknown[]) => {
        if (!usuarioId) throw new ErrorPortal('No hay una sesión activa.')
        try {
          await (accion as (id: string, ...a: unknown[]) => Promise<void>)(usuarioId, ...args)
        } catch (e) {
          if (e instanceof AccesoDenegado) denegar(e.message)
          throw e
        }
        await recargar()
      }
    }
  }

  // Los archivos privados se abren con un enlace firmado de un minuto. La pestaña se abre antes de
  // pedir el enlace para que el navegador no la bloquee como ventana emergente.
  const abrirArchivo = async (archivo: Archivo) => {
    if (!enlace) { avisar('En la demostración solo se guarda el nombre del archivo, no su contenido.'); return }
    if (!archivo.almacen) { avisar('Este archivo no está guardado en Portal360.'); return }
    const pestana = window.open('', '_blank')
    try {
      const url = await enlace(archivo)
      if (pestana) { pestana.opener = null; pestana.location.href = url } else window.location.assign(url)
    } catch (e) {
      pestana?.close()
      avisar(e instanceof ErrorPortal ? e.message : 'No se pudo abrir el archivo.')
    }
  }

  const valor: ContextoSesion = {
    ...(datos ?? VACIO),
    ...(acciones as Acciones),
    modo,
    usuario,
    cargando: verificando || (!!usuarioId && !datos),
    aviso,
    mensajeAcceso,
    avisar,
    iniciar,
    salir: () => { setSalidaVoluntaria(true); salir() },
    salidaVoluntaria,
    recargar,
    abrirArchivo,
  }
  return <Contexto value={valor}>{children}</Contexto>
}

// ---------------------------------------------------------------------------------------------
// MODO DE DEMOSTRACIÓN: recuerda la cuenta ficticia elegida, pero no autentica ni usa Supabase.
// El rol nunca se elige: sale de la ficha del empleado.
// ---------------------------------------------------------------------------------------------
function leerCuenta(): string | null {
  try { return sessionStorage.getItem(CLAVE) } catch { return null }
}

const repositorioDemoPredeterminado = crearRepositorioDemo()

function ProveedorDemo({ children, repositorio }: { children: ReactNode; repositorio: Repositorio }) {
  const [usuarioId, setUsuarioId] = useState<string | null>(leerCuenta)
  const [mensaje, setMensaje] = useState<string | null>(null)

  const guardarCuenta = useCallback((id: string | null) => {
    setUsuarioId(id)
    if (id) setMensaje(null)
    try {
      if (id) sessionStorage.setItem(CLAVE, id)
      else sessionStorage.removeItem(CLAVE)
    } catch {
      // Sin almacenamiento, la sesión dura hasta recargar la página.
    }
  }, [])
  const denegar = useCallback((texto: string) => { guardarCuenta(null); setMensaje(texto) }, [guardarCuenta])

  return (
    <Nucleo modo="demo" usuarioId={usuarioId} repositorio={repositorio} verificando={false} mensajeAcceso={mensaje}
      iniciar={guardarCuenta} salir={() => guardarCuenta(null)} denegar={denegar}>
      {children}
    </Nucleo>
  )
}

// ---------------------------------------------------------------------------------------------
// MODO AUTENTICADO: Supabase Auth. La identidad y el rol salen de la base (mi_cuenta), nunca del navegador.
// ---------------------------------------------------------------------------------------------
type Fase = { tipo: 'iniciando' } | { tipo: 'fuera' } | { tipo: 'dentro'; empleadoId: string }

function ProveedorAutenticado({ children }: { children: ReactNode }) {
  const [fase, setFase] = useState<Fase>({ tipo: 'iniciando' })
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [repositorio, setRepositorio] = useState<Repositorio | null>(null)
  const cliente = useRef<SupabaseClient | null>(null)

  const cerrar = useCallback(async (texto: string | null) => {
    setMensaje(texto)
    setFase({ tipo: 'fuera' })
    await cliente.current?.auth.signOut({ scope: 'local' }).catch(() => undefined)
  }, [])

  /** Comprueba en la base que la cuenta en sesión sigue vinculada, activa y con acceso. */
  const comprobar = useCallback(async (haySesion: boolean) => {
    const c = cliente.current
    if (!c || !haySesion) { setFase((f) => (f.tipo === 'fuera' ? f : { tipo: 'fuera' })); return }
    try {
      const cuenta = await leerMiCuenta(c)
      if (cuenta.estado === 'activa' && cuenta.empleadoId) {
        const id = cuenta.empleadoId
        setMensaje(null)
        setFase((f) => (f.tipo === 'dentro' && f.empleadoId === id ? f : { tipo: 'dentro', empleadoId: id }))
      } else {
        await cerrar(mensajeCuenta(cuenta.estado === 'activa' ? 'sin_ficha' : cuenta.estado))
      }
    } catch (e) {
      await cerrar(e instanceof ErrorPortal ? e.message : 'No se pudo comprobar tu cuenta. Inicia sesión de nuevo.')
    }
  }, [cerrar])

  useEffect(() => {
    let vigente = true
    let cancelar = () => {}
    obtenerCliente().then((c) => {
      if (!vigente) return
      cliente.current = c
      setRepositorio(crearRepositorioSupabase(c))
      const { data } = c.auth.onAuthStateChange((evento, sesion) => {
        // No se llama a Supabase dentro de este aviso (puede bloquear el cliente): se difiere un instante.
        if (evento === 'SIGNED_OUT') { setFase({ tipo: 'fuera' }); return }
        if (['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED', 'PASSWORD_RECOVERY'].includes(evento))
          setTimeout(() => { if (vigente) void comprobar(!!sesion) }, 0)
      })
      cancelar = () => data.subscription.unsubscribe()
    }).catch(() => { if (vigente) { setMensaje('No se pudo conectar con Supabase.'); setFase({ tipo: 'fuera' }) } })
    return () => { vigente = false; cancelar() }
  }, [comprobar])

  // Revocación: se vuelve a consultar la base periódicamente y al volver a la pestaña.
  const dentro = fase.tipo === 'dentro'
  useEffect(() => {
    if (!dentro) return
    const revisar = () => { void cliente.current?.auth.getSession().then(({ data }) => comprobar(!!data.session)) }
    const intervalo = setInterval(revisar, MINUTOS_VERIFICACION * 60_000)
    const alVolver = () => { if (document.visibilityState === 'visible') revisar() }
    document.addEventListener('visibilitychange', alVolver)
    return () => { clearInterval(intervalo); document.removeEventListener('visibilitychange', alVolver) }
  }, [dentro, comprobar])

  // Inactividad: cierra la sesión tras MINUTOS_INACTIVIDAD sin interacción.
  useEffect(() => {
    if (!dentro) return
    let ultima = Date.now()
    const tocar = () => { ultima = Date.now() }
    const eventos = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const
    eventos.forEach((e) => window.addEventListener(e, tocar, { passive: true }))
    const intervalo = setInterval(() => {
      if (Date.now() - ultima > MINUTOS_INACTIVIDAD * 60_000) void cerrar('Tu sesión se cerró por inactividad. Inicia sesión de nuevo.')
    }, 30_000)
    return () => { eventos.forEach((e) => window.removeEventListener(e, tocar)); clearInterval(intervalo) }
  }, [dentro, cerrar])

  const denegar = useCallback((texto: string) => { void cerrar(texto) }, [cerrar])

  return (
    <Nucleo modo="autenticado" usuarioId={fase.tipo === 'dentro' ? fase.empleadoId : null} repositorio={repositorio}
      verificando={fase.tipo === 'iniciando'} mensajeAcceso={mensaje}
      iniciar={() => undefined} salir={() => { void cerrar(null) }} denegar={denegar}
      enlace={(archivo) => (cliente.current ? enlaceArchivo(cliente.current, archivo) : Promise.reject(new ErrorPortal('No hay conexión con Supabase.')))}>
      {children}
    </Nucleo>
  )
}

/** Configuración del modo autenticado incompleta o insegura: no se recurre a la demostración en silencio. */
function ConfiguracionInvalida({ problema }: { problema: string }) {
  return (
    <main className="acceso-panel" style={{ minHeight: '100svh' }}>
      <div className="acceso-caja">
        <h1>Portal360 no está configurado</h1>
        <p className="alerta" role="alert">{problema}</p>
        <p className="suave">Revisa las variables de entorno del sitio (consulta docs/fase4-configuracion.md).</p>
      </div>
    </main>
  )
}

export function ProveedorSesion({ children, repositorio = repositorioDemoPredeterminado }: { children: ReactNode; repositorio?: Repositorio }) {
  if (ENTORNO.modo === 'autenticado') {
    if (ENTORNO.problema) return <ConfiguracionInvalida problema={ENTORNO.problema} />
    return <ProveedorAutenticado>{children}</ProveedorAutenticado>
  }
  return <ProveedorDemo repositorio={repositorio}>{children}</ProveedorDemo>
}
