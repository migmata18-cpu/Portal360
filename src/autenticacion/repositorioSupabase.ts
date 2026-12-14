// Repositorio del modo autenticado: todos los módulos conectados a Supabase (fases 4 y 5).
//
// Reglas que sigue este archivo:
// * La identidad y el rol salen SIEMPRE de la base (mi_cuenta), nunca del navegador.
// * Las lecturas pasan por RLS (src/datos/supabase/lectura.ts): cada persona recibe solo lo suyo.
// * Las escrituras usan las funciones de la base (04, 10 y 12), que vuelven a validar permisos y
//   reglas de negocio y registran el historial. Las validaciones de aquí solo adelantan mensajes.
// * Los archivos se suben a buckets PRIVADOS, en la carpeta de la persona titular; se ven con
//   enlaces firmados temporales.
// * Los montos definitivos (bonos y vacaciones) los calcula y registra el servidor (Edge Function
//   motor-calculo). Las cuentas se gestionan con la Edge Function gestionar-acceso.
import type { SupabaseClient } from '@supabase/supabase-js'
import { AccesoDenegado, ErrorPortal, type Repositorio } from '@/datos/repositorio'
import { ErrorLectura, aAcceso, aEmpleado, leerDatos } from '@/datos/supabase/lectura'
import { validarCiclo, validarMatriz, validarObjetivo } from '@/dominio/desempeno'
import { validarArchivo } from '@/dominio/documentos'
import { validarConfiguracion } from '@/dominio/configuracion'
import { validarPlantilla } from '@/dominio/induccion'
import { validarPlanBono, validarTasa } from '@/dominio/bonos'
import { calendarioDe, saldosVacacionales } from '@/dominio/vacaciones'
import type { Archivo, Bucket, Datos, Rol } from '@/tipos'
import { hoy } from '@/utilidades/fechas'
import { esEstadoCuenta, mensajeBase, mensajeCuenta, type EstadoCuenta } from './mensajes'

export { aAcceso, aEmpleado }

interface Catalogo { id: number; nombre: string; departamento_id?: number | null }

/** Estado de la cuenta en sesión según la base (nunca según el navegador). */
export async function leerMiCuenta(cliente: SupabaseClient): Promise<{ estado: EstadoCuenta; empleadoId: string | null; rol: Rol | null }> {
  const { data, error } = await cliente.rpc('mi_cuenta')
  if (error) throw new ErrorPortal(mensajeBase(error))
  const fila = (Array.isArray(data) ? data[0] : data) as { estado?: unknown; empleado_id?: string | null; rol?: Rol | null } | undefined
  if (!fila || !esEstadoCuenta(fila.estado)) throw new ErrorPortal('No se pudo comprobar tu cuenta. Inténtalo de nuevo.')
  const activa = fila.estado === 'activa'
  return { estado: fila.estado, empleadoId: activa ? (fila.empleado_id ?? null) : null, rol: activa ? (fila.rol ?? null) : null }
}

/** Lee la respuesta de una Edge Function, también cuando responde con un error HTTP. */
async function respuestaFuncion(data: unknown, error: unknown, nombre: string): Promise<{ ok: boolean; mensaje: string; aviso?: string }> {
  if (!error) return (data ?? { ok: false, mensaje: '' }) as { ok: boolean; mensaje: string; aviso?: string }
  const contexto = (error as { context?: unknown }).context
  if (contexto instanceof Response) {
    const cuerpo = (await contexto.json().catch(() => null)) as { mensaje?: string } | null
    if (cuerpo?.mensaje) return { ok: false, mensaje: cuerpo.mensaje }
  }
  const servicio = nombre === 'gestionar-acceso' ? 'el servicio de cuentas' : 'el motor de cálculo'
  return { ok: false, mensaje: `No se pudo contactar ${servicio} (Edge Function ${nombre}). Revisa que esté publicada.` }
}

const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }

export function crearRepositorioSupabase(cliente: SupabaseClient): Repositorio {
  let catalogo: { cargos: Catalogo[]; departamentos: Catalogo[] } | null = null
  /** Últimos datos leídos (solo para adelantar validaciones y ubicar archivos; la base decide). */
  let ultimo: Datos | null = null

  const exigir = <T>(r: { data: T | null; error: { message?: string; code?: string } | null }): T => {
    if (r.error) throw new ErrorPortal(mensajeBase(r.error))
    return r.data as T
  }
  const rpc = async (nombre: string, args: Record<string, unknown> = {}) => exigir(await cliente.rpc(nombre, args))
  /** Una actualización directa que RLS no permite no da error: simplemente no cambia filas. */
  const actualizar = async (tabla: string, cambios: Record<string, unknown>, id: string) => {
    const filas = exigir(await cliente.from(tabla).update(cambios).eq('id', id).select('id') as { data: unknown[] | null; error: { message?: string; code?: string } | null })
    if (!filas?.length) throw new ErrorPortal('No tienes permiso para modificar este registro o ya no existe.')
  }
  const validar = (errores: string[] | Record<string, string | undefined>) => {
    const primero = Array.isArray(errores) ? errores[0] : Object.values(errores).find(Boolean)
    if (primero) throw new ErrorPortal(primero)
  }

  const cargarCatalogo = async () => {
    if (catalogo) return catalogo
    const [c, d] = await Promise.all([
      cliente.from('cargos').select('id, nombre, departamento_id').order('nombre'),
      cliente.from('departamentos').select('id, nombre').order('nombre'),
    ])
    catalogo = { cargos: exigir(c as { data: Catalogo[] | null; error: null }), departamentos: exigir(d as { data: Catalogo[] | null; error: null }) }
    return catalogo
  }
  const idDepartamento = async (nombre: string | null) => {
    if (!nombre) return null
    const d = (await cargarCatalogo()).departamentos.find((x) => x.nombre === nombre)
    if (!d) throw new ErrorPortal('Elige un departamento existente.')
    return d.id
  }
  const idCargo = async (nombre: string | null, departamento?: number | null) => {
    if (!nombre?.trim()) return null
    const lista = (await cargarCatalogo()).cargos.filter((x) => x.nombre.toLowerCase() === nombre.trim().toLowerCase())
    const c = lista.find((x) => (x.departamento_id ?? null) === (departamento ?? null)) ?? lista[0]
    if (!c) throw new ErrorPortal('Elige un cargo del catálogo.')
    return c.id
  }

  /** Sube el archivo elegido a la carpeta privada de la persona titular y devuelve su ruta. */
  const subir = async (bucket: Bucket, titularId: string, archivo: Archivo): Promise<string> => {
    if (archivo.almacen) return archivo.almacen.ruta // ya estaba guardado
    const error = validarArchivo(archivo)
    if (error) throw new ErrorPortal(error)
    if (!archivo.contenido) throw new ErrorPortal('Vuelve a elegir el archivo: no se pudo leer su contenido.')
    const ruta = `${titularId}/${crypto.randomUUID()}.${EXTENSION[archivo.tipo] ?? 'bin'}`
    const r = await cliente.storage.from(bucket).upload(ruta, archivo.contenido, { contentType: archivo.tipo, upsert: false })
    if (r.error) throw new ErrorPortal('No se pudo subir el archivo. Revisa que sea PDF, JPG o PNG de hasta 5 MB e inténtalo de nuevo.')
    return ruta
  }
  const datosCargados = () => {
    if (!ultimo) throw new ErrorPortal('Vuelve a cargar la página e inténtalo de nuevo.')
    return ultimo
  }
  const motor = async (cuerpo: Record<string, unknown>) => {
    const { data, error } = await cliente.functions.invoke('motor-calculo', { body: cuerpo })
    const r = await respuestaFuncion(data, error, 'motor-calculo')
    if (!r.ok) throw new ErrorPortal(r.mensaje || 'No se pudo completar el cálculo.')
  }

  const repositorio: Repositorio = {
    async cargar(usuarioId) {
      const cuenta = await leerMiCuenta(cliente)
      if (cuenta.estado !== 'activa') throw new AccesoDenegado(mensajeCuenta(cuenta.estado))
      if (cuenta.empleadoId !== usuarioId) throw new AccesoDenegado('La sesión cambió. Inicia sesión de nuevo.')
      try {
        ultimo = await leerDatos(cliente, { usuarioId, rol: cuenta.rol ?? undefined })
      } catch (e) {
        if (e instanceof ErrorLectura) throw new ErrorPortal(mensajeBase(e.causa))
        throw e
      }
      catalogo = null
      return ultimo
    },

    /* ---------- Empleados y cuentas (fase 4) ---------- */
    async guardarEmpleado(_u, id, c) {
      const departamento = await idDepartamento(c.departamento)
      await rpc('actualizar_empleado', {
        p_id: id, p_nombre: c.nombre, p_cargo_id: await idCargo(c.cargo, departamento), p_departamento_id: departamento,
        p_supervisor_id: c.supervisorId, p_dias_vacaciones: c.diasVacaciones, p_activo: c.activo,
      })
    },
    async crearEmpleado(_u, n) {
      const departamento = await idDepartamento(n.departamento)
      await rpc('crear_empleado', {
        p_nombre: n.nombre.trim(), p_correo: n.correo.trim().toLowerCase(), p_cargo_id: await idCargo(n.cargo, departamento), p_departamento_id: departamento,
        p_rol: n.rol, p_supervisor_id: n.supervisorId, p_ingreso: n.ingreso, p_dias_vacaciones: n.diasVacaciones,
      })
    },
    cambiarRol: async (_u, id, rol) => { await rpc('cambiar_rol', { p_id: id, p_rol: rol }) },
    // Operación privilegiada: la ejecuta la Edge Function con service_role, que vuelve a comprobar en la base
    // que la persona en sesión es de RR. HH. activa y que no actúa sobre sí misma.
    async gestionarAcceso(_u, empleadoId, accion, motivo) {
      const { data, error } = await cliente.functions.invoke('gestionar-acceso', { body: { accion, empleadoId, motivo } })
      const r = await respuestaFuncion(data, error, 'gestionar-acceso')
      if (!r.ok) throw new ErrorPortal(r.mensaje || 'No se pudo completar la acción.')
      if (r.aviso) throw new ErrorPortal(`${r.mensaje} Atención: ${r.aviso}`)
    },
    guardarAvatar: async (_u, a) => { await rpc('guardar_avatar', { p_color: a.color, p_estilo: a.estilo }) },

    /* ---------- Permisos, vacaciones y soportes ---------- */
    crearSolicitud: async (_u, d) => {
      await rpc('crear_solicitud', { p_tipo: d.tipo, p_desde: d.desde, p_hasta: d.hasta, p_motivo: d.motivo.trim(), p_urgente: d.tipo !== 'Vacaciones' && d.urgente })
    },
    async planificarVacaciones(_u, periodos, motivo) {
      if (periodos.length < 1 || periodos.length > 3) throw new ErrorPortal('Planifica entre 1 y 3 períodos.')
      await rpc('planificar_vacaciones', { p_desdes: periodos.map((p) => p.desde), p_hastas: periodos.map((p) => p.hasta), p_motivo: motivo.trim() })
    },
    resolverSolicitud: async (_u, id, aprobar, comentario) => { await rpc('resolver_solicitud', { p_id: id, p_aprobar: aprobar, p_comentario: comentario.trim() }) },
    async cargarSoporte(usuarioId, solicitudId, archivo) {
      const ruta = await subir('soportes-permisos', usuarioId, archivo)
      await rpc('registrar_soporte', { p_solicitud: solicitudId, p_ruta_archivo: ruta, p_nombre: archivo.nombre.trim(), p_tamano: archivo.tamano, p_tipo_mime: archivo.tipo })
    },
    revisarSoporte: async (_u, id, accion, observacion) => { await rpc('revisar_soporte', { p_id: id, p_accion: accion, p_observacion: observacion.trim() }) },

    /* ---------- Configuración ---------- */
    async guardarConfiguracion(_u, configuracion) {
      validar(validarConfiguracion(configuracion))
      await rpc('guardar_configuracion', { p: configuracion })
    },

    /* ---------- Inducción ---------- */
    async guardarPlantilla(_u, plantilla) {
      validar(validarPlantilla(plantilla))
      const existe = datosCargados().plantillas.some((p) => p.id === plantilla.id)
      await rpc('guardar_plantilla_induccion', { p_id: existe ? plantilla.id : null, p: plantilla })
    },
    asignarInduccion: async (_u, n) => { await rpc('asignar_induccion', { p_empleado: n.empleadoId, p_plantilla: n.plantillaId, p_inicio: n.inicio }) },
    async entregarTarea(usuarioId, _rutaId, tareaId, entrega) {
      if (entrega.nota.length > 300) throw new ErrorPortal('La nota admite hasta 300 caracteres.')
      const ruta = entrega.archivo ? await subir('evidencias-induccion', usuarioId, entrega.archivo) : null
      await rpc('entregar_tarea', {
        p_tarea: tareaId, p_nota: entrega.nota.trim(), p_ruta_archivo: ruta, p_nombre: entrega.archivo?.nombre.trim() ?? null,
        p_tamano: entrega.archivo?.tamano ?? null, p_tipo_mime: entrega.archivo?.tipo ?? null,
      })
    },
    revisarTarea: async (_u, _r, tareaId, aprobar, observacion) => { await rpc('revisar_tarea', { p_tarea: tareaId, p_aprobar: aprobar, p_observacion: observacion.trim() }) },
    async observarTarea(_u, rutaId, tareaId, obs) {
      // La evidencia del supervisor se guarda en la carpeta de la persona en inducción.
      const titular = datosCargados().inducciones.find((r) => r.id === rutaId)?.empleadoId
      if (!titular) throw new ErrorPortal('La inducción no existe.')
      const ruta = obs.archivo ? await subir('evidencias-induccion', titular, obs.archivo) : null
      await rpc('observar_tarea', { p_tarea: tareaId, p_texto: obs.texto.trim(), p_conformidad: obs.conformidad, p_ruta_archivo: ruta, p_nombre: obs.archivo?.nombre.trim() ?? null })
    },
    extenderPlazo: async (_u, rutaId, x) => { await rpc('extender_plazo', { p_ruta: rutaId, p_dias: x.dias, p_atribuible: x.atribuible, p_motivo: x.motivo.trim() }) },
    anularReconocimiento: async (_u, id, motivo) => { await rpc('anular_reconocimiento_induccion', { p_id: id, p_motivo: motivo.trim() }) },

    /* ---------- Desempeño ---------- */
    async guardarMatriz(_u, matriz) {
      validar(validarMatriz(matriz))
      const existe = datosCargados().matrices.some((m) => m.id === matriz.id)
      await rpc('guardar_matriz', { p_id: existe ? matriz.id : null, p: matriz })
    },
    async cambiarEstadoMatriz(_u, id, estado, revisionConfirmada = false) {
      if (estado === 'Activa') {
        if (!revisionConfirmada) throw new ErrorPortal('Confirma que revisaste que ningún indicador mide permisos, ausencias protegidas ni información sensible.')
        await rpc('activar_matriz', { p_id: id, p_revision_confirmada: true })
      } else await actualizar('matrices', { estado }, id)
    },
    async guardarObjetivo(usuarioId, o) {
      if (o.empleadoId === usuarioId) throw new ErrorPortal('No puedes definir tus propios objetivos.')
      const actual = datosCargados().objetivos.find((x) => x.id === o.id)
      validar(validarObjetivo({ ...o, alcanzado: actual?.alcanzado ?? 0 }))
      const comunes = { titulo: o.titulo.trim(), descripcion: o.descripcion.trim(), unidad: o.unidad.trim(), meta: o.meta, sentido: o.sentido, limite: o.limite }
      if (actual) return actualizar('objetivos', comunes, actual.id)
      // El alcance y la persona no cambian después de creado (el avance queda asociado a ellos).
      const departamento = o.alcance === 'Departamento' || o.alcance === 'Cargo' ? await idDepartamento(o.departamento) : null
      exigir(await cliente.from('objetivos').insert({
        ...comunes, alcance: o.alcance, empleado_id: o.alcance === 'Empleado' ? o.empleadoId : null,
        cargo_id: o.alcance === 'Cargo' ? await idCargo(o.cargo, departamento) : null, departamento_id: o.alcance === 'Departamento' ? departamento : null,
        creado_por: usuarioId,
      }))
    },
    registrarAvance: async (_u, id, valor, observacion) => { await rpc('registrar_avance', { p_objetivo: id, p_valor: valor, p_observacion: observacion.trim() }) },
    async presentarEvidencia(usuarioId, objetivoId, archivo, nota) {
      if (nota.length > 300) throw new ErrorPortal('La nota admite hasta 300 caracteres.')
      const ruta = await subir('evidencias-desempeno', usuarioId, archivo)
      await rpc('presentar_evidencia_objetivo', { p_objetivo: objetivoId, p_ruta_archivo: ruta, p_nombre: archivo.nombre.trim(), p_tamano: archivo.tamano, p_tipo_mime: archivo.tipo, p_nota: nota.trim() })
    },
    async guardarCiclo(_u, ciclo) {
      validar(validarCiclo(ciclo))
      const r = await cliente.from('ciclos').insert({ nombre: ciclo.nombre.trim(), periodicidad: ciclo.periodicidad, inicio: ciclo.inicio, cierre: ciclo.cierre })
      if (r.error?.code === '23P01') throw new ErrorPortal('Se solapa con otro ciclo abierto de la misma periodicidad.')
      exigir(r)
    },
    cerrarCiclo: async (_u, id) => { await rpc('cerrar_ciclo', { p_ciclo: id }) },
    asignarEvaluaciones: async (_u, cicloId, ids, matrizId) => {
      if (!ids.length) throw new ErrorPortal('Selecciona al menos una persona.')
      await rpc('asignar_evaluaciones', { p_ciclo: cicloId, p_empleados: ids, p_matriz: matrizId })
    },
    reasignarEvaluador: async (_u, id) => { await rpc('reasignar_evaluador', { p_evaluacion: id }) },
    async guardarEvaluacion(_u, id, b) { await rpc('guardar_evaluacion', await borrador(id, b)) },
    async enviarEvaluacion(_u, id, b) { await rpc('enviar_evaluacion', await borrador(id, b)) },
    revisarEvaluacion: async (_u, id, aprobar, observacion) => { await rpc('revisar_evaluacion', { p_evaluacion: id, p_aprobar: aprobar, p_observacion: observacion.trim() }) },
    cerrarEvaluacion: async (_u, id) => { await rpc('cerrar_evaluacion', { p_evaluacion: id }) },
    observarEvaluacion: async (_u, id, texto) => { await rpc('observar_evaluacion', { p_evaluacion: id, p_texto: texto.trim() }) },
    // Las observaciones se numeran desde 1 en el orden en que se presentaron.
    responderObservacion: async (_u, id, indice, texto) => { await rpc('responder_observacion', { p_evaluacion: id, p_numero: indice + 1, p_texto: texto.trim() }) },

    /* ---------- Bonos, reconocimientos y tasa BCV ---------- */
    async guardarPlan(_u, plan) {
      validar(validarPlanBono(plan))
      const existe = datosCargados().planes.some((p) => p.id === plan.id)
      await rpc('guardar_plan_bono', { p_id: existe ? plan.id : null, p: plan })
    },
    async cambiarEstadoPlan(_u, id, estado, revisionConfirmada = false) {
      if (estado === 'Activa') {
        if (!revisionConfirmada) throw new ErrorPortal('Confirma que revisaste que el plan no condiciona ni penaliza permisos, ausencias protegidas ni datos sensibles.')
        await rpc('activar_plan', { p_id: id, p_revision_confirmada: true })
      } else await actualizar('planes_bono', { estado }, id)
    },
    async registrarTasa(_u, tasa) {
      validar(validarTasa(tasa, hoy()))
      await rpc('registrar_tasa', { p_fecha: tasa.fecha, p_valor: tasa.valor, p_fuente: tasa.fuente.trim() })
    },
    verificarCondicion: async (_u, v) => {
      await rpc('verificar_condicion', { p_plan: v.planId, p_condicion: v.condicionId, p_empleado: v.empleadoId, p_periodo_desde: v.periodo, p_cumple: v.cumple, p_nota: v.nota.trim() })
    },
    // El navegador solo pide el cálculo: el monto lo calcula y lo registra el servidor.
    calcularBonos: async (_u, planId, periodo, empleadoIds) => {
      if (!empleadoIds.length) throw new ErrorPortal('Selecciona al menos una persona.')
      await motor({ accion: 'bonos', planId, periodo, empleadoIds })
    },
    avanzarBono: async (_u, id, accion, justificacion) => { await rpc('avanzar_bono', { p_id: id, p_accion: accion, p_justificacion: justificacion.trim() }) },
    registrarPago: async (_u, id, referencia, fecha) => { await rpc('registrar_pago', { p_id: id, p_referencia: referencia.trim(), p_fecha: fecha }) },
    anularBono: async (_u, id, motivo) => { await rpc('anular_bono', { p_id: id, p_motivo: motivo.trim() }) },
    ajustarPago: async (_u, id, a) => { await rpc('ajustar_pago', { p_id: id, p_tipo: a.tipo, p_monto: a.monto, p_referencia: a.referencia.trim(), p_motivo: a.motivo.trim() }) },
    async proponerReconocimiento(_u, d) {
      // El documento lo aporta quien propone, en la carpeta de la persona reconocida.
      const ruta = d.evidencia ? await subir('documentos-reconocimientos', d.empleadoId, d.evidencia) : null
      await rpc('proponer_reconocimiento', {
        p_empleado: d.empleadoId, p_categoria: d.categoria, p_titulo: d.titulo.trim(), p_motivo: d.motivo.trim(), p_fecha: d.fecha,
        p_ruta_evidencia: ruta, p_nombre_evidencia: d.evidencia?.nombre.trim() ?? null,
      })
    },
    revisarReconocimiento: async (_u, id, aprobar, justificacion) => { await rpc('revisar_reconocimiento', { p_id: id, p_aprobar: aprobar, p_justificacion: justificacion.trim() }) },
    anularDistincion: async (_u, id, motivo) => { await rpc('anular_distincion', { p_id: id, p_motivo: motivo.trim() }) },

    /* ---------- Compensación y vacaciones (LOTTT) ---------- */
    guardarCondiciones: async (_u, empleadoId, c) => {
      await rpc('guardar_condiciones', {
        p_empleado: empleadoId, p_vigente_desde: c.vigenteDesde, p_modalidad: c.modalidad, p_moneda: c.moneda, p_dias_vacaciones: c.diasAdicionalesVacaciones,
        p_dias_bono: c.diasAdicionalesBono, p_convenio: c.convenio.trim(), p_alimentacion: c.alimentacionMensual, p_comida: c.comidaAlojamientoMensual,
      })
    },
    registrarSalario: async (_u, empleadoId, mes, monto, nota) => { await rpc('registrar_salario', { p_empleado: empleadoId, p_mes: mes, p_monto: monto, p_nota: nota.trim() }) },
    async registrarPostergacion(_u, x) {
      // Mismas comprobaciones que la demostración (días pendientes y máximo de acumulación, art. 199).
      const d = datosCargados()
      const e = d.empleados.find((y) => y.id === x.empleadoId)
      if (e) {
        const s = saldosVacacionales(e, d.solicitudes, d.postergaciones, d.compensaciones.find((c) => c.empleadoId === e.id), d.configuracion.vacaciones, calendarioDe(d.configuracion), hoy())
        const per = s.periodos.find((p) => p.numero === x.periodo)
        if (per && per.pendientes <= 0) throw new ErrorPortal('El período no tiene días pendientes.')
        if (s.periodos.filter((p) => p.pendientes > 0).length > d.configuracion.vacaciones.maximoAcumulados)
          throw new ErrorPortal('Ya hay más períodos pendientes de los que la ley permite acumular (art. 199).')
      }
      await rpc('registrar_postergacion', { p_empleado: x.empleadoId, p_periodo: x.periodo, p_motivo: x.motivo, p_justificacion: x.justificacion.trim(), p_solicitada: x.solicitadaPorTrabajador })
    },
    guardarEstimacion: async (_u, entrada) => { await motor({ accion: 'estimacion', entrada }) },
    anularEstimacion: async (_u, id, motivo) => { await rpc('anular_estimacion', { p_id: id, p_motivo: motivo.trim() }) },
    conciliarSaldo: async (_u, empleadoId, motivo) => { await rpc('conciliar_saldo', { p_empleado: empleadoId, p_motivo: motivo.trim() }) },

    /* ---------- Incidencias ---------- */
    registrarIncidencia: async (_u, i) => {
      await rpc('registrar_incidencia', { p_empleado: i.empleadoId, p_tipo: i.tipo, p_fecha: i.fecha, p_descripcion: i.descripcion.trim() })
    },
  }

  /** Calificaciones del borrador; las evidencias nuevas se suben a la carpeta de la persona evaluada. */
  async function borrador(id: string, b: Parameters<Repositorio['guardarEvaluacion']>[2]) {
    const ev = datosCargados().evaluaciones.find((x) => x.id === id)
    if (!ev) throw new ErrorPortal('La evaluación no existe.')
    if ([b.fortalezas, b.mejoras, b.observaciones].some((t) => t.length > 1000)) throw new ErrorPortal('Cada texto admite hasta 1000 caracteres.')
    const calificaciones = []
    for (const c of b.calificaciones) {
      const ruta = c.archivo ? await subir('evidencias-desempeno', ev.empleadoId, c.archivo) : null
      calificaciones.push({ indicadorId: c.indicadorId, nota: c.nota, alcanzado: c.alcanzado, comentario: c.comentario.trim(), rutaArchivo: ruta, nombreArchivo: c.archivo?.nombre.trim() ?? null })
    }
    return { p_evaluacion: id, p_calificaciones: calificaciones, p_fortalezas: b.fortalezas.trim(), p_mejoras: b.mejoras.trim(), p_observaciones: b.observaciones.trim() }
  }

  return repositorio
}

/** Enlace firmado y temporal (1 minuto) para ver un archivo privado. Storage aplica las mismas reglas de acceso. */
export async function enlaceArchivo(cliente: SupabaseClient, archivo: Archivo): Promise<string> {
  if (!archivo.almacen) throw new ErrorPortal('Este archivo no está guardado en Portal360.')
  const { data, error } = await cliente.storage.from(archivo.almacen.bucket).createSignedUrl(archivo.almacen.ruta, 60)
  if (error || !data?.signedUrl) throw new ErrorPortal('No tienes acceso a este archivo o ya no existe.')
  return data.signedUrl
}
