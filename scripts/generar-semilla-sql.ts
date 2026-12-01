// Genera supabase/07_datos_demo.sql a partir de los MISMOS datos ficticios del modo demostración.
// Uso: npm run semilla:sql
//
// * Identificadores deterministas (UUID derivados del id de la demostración).
// * Fechas relativas: se expresan como «hoy ± n días» y se resuelven al ejecutar el SQL,
//   así la demostración siempre parece actual.
// * Sin tasas BCV inventadas, sin contraseñas y sin cuentas de acceso.
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'

// Fecha fija de generación: el archivo resultante es reproducible.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date(2026, 5, 3, 12, 0, 0))

const { crearDatosDemo } = await import('@/datos/demo')
const { hoy } = await import('@/utilidades/fechas')

type Valor = string | number | boolean | null | undefined

const HOY = hoy()
const diasDesdeHoy = (fecha: string) => Math.round((Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10)) - Date.UTC(+HOY.slice(0, 4), +HOY.slice(5, 7) - 1, +HOY.slice(8, 10))) / 864e5)
const mesesDesdeHoy = (mes: string) => (+mes.slice(0, 4) - +HOY.slice(0, 4)) * 12 + (+mes.slice(5, 7) - +HOY.slice(5, 7))

export const uuid = (id: string) => {
  const h = createHash('md5').update(`portal360-demo:${id}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}

const texto = (v: Valor) => (v === null || v === undefined ? 'null' : typeof v === 'string' ? `'${v.replaceAll("'", "''")}'` : String(v))
const id = (v: string | null | undefined) => (v && v !== 'sistema' ? `'${uuid(v)}'` : 'null')
const D = (fecha: string | null | undefined) => (fecha ? `pg_temp.d(${diasDesdeHoy(fecha)})` : 'null')
const T = (momento: string | null | undefined) => (momento ? `pg_temp.t(${diasDesdeHoy(momento.slice(0, 10))}, '${momento.slice(11, 19)}')` : 'null')
const MES = (mes: string) => `pg_temp.mes(${mesesDesdeHoy(mes)})`
const dep = (nombre: string | null | undefined) => (nombre ? `(select id from public.departamentos where nombre = ${texto(nombre)})` : 'null')
const cargo = (nombre: string | null | undefined) => (nombre ? `(select id from public.cargos where nombre = ${texto(nombre)})` : 'null')
const arreglo = (xs: string[]) => `array[${xs.map(texto).join(', ')}]::text[]`

test('genera supabase/07_datos_demo.sql', () => {
  const d = crearDatosDemo()

  // Ids de la demostración que se convierten en UUID también dentro de los JSON congelados.
  const conocidos = new Set<string>([
    ...d.empleados, ...d.solicitudes, ...d.inducciones, ...d.plantillas, ...d.reconocimientos, ...d.matrices, ...d.objetivos, ...d.ciclos,
    ...d.evaluaciones, ...d.planes, ...d.bonos, ...d.distinciones, ...d.incidencias, ...d.soportes, ...d.postergaciones,
  ].map((x) => x.id))
  const mapear = (v: unknown): unknown => {
    if (typeof v === 'string') {
      if (conocidos.has(v)) return uuid(v)
      const m = /^([a-z]+):(.+)$/.exec(v)
      return m && conocidos.has(m[2]) ? `${m[1]}:${uuid(m[2])}` : v
    }
    if (Array.isArray(v)) return v.map(mapear)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapear(x)]))
    return v
  }
  // Fechas dentro de JSON: se marcan como @@n@@ y pg_temp.j() las resuelve al cargar.
  const J = (v: unknown) => texto(JSON.stringify(mapear(v)).replace(/\d{4}-\d{2}-\d{2}(?=[T"])/g, (f) => `@@${diasDesdeHoy(f)}@@`)).replace(/^'/, 'pg_temp.j(\'') + ')'

  const sql: string[] = []
  const fila = (tabla: string, valores: Record<string, string>) =>
    sql.push(`insert into public.${tabla} (${Object.keys(valores).join(', ')}) values (${Object.values(valores).join(', ')});`)
  const seccion = (t: string) => sql.push('', `-- ---------- ${t} ----------`)
  const evento = (entidad: string, entidadId: string, e: { fecha: string; actorId: string; accion: string; detalle?: string }, privado = false) =>
    fila('historial_eventos', { entidad: texto(entidad), entidad_id: id(entidadId), actor_id: id(e.actorId), accion: texto(e.accion), detalle: texto(e.detalle), privado: String(privado), fecha: T(e.fecha) })

  // ---------- Organización ----------
  seccion('Departamentos y cargos')
  for (const n of ['Recursos Humanos', 'Tecnología', 'Ventas', 'Finanzas', 'Operaciones']) fila('departamentos', { nombre: texto(n) })
  const cargos = new Map<string, string>()
  for (const e of d.empleados) if (!cargos.has(e.cargo)) cargos.set(e.cargo, e.departamento)
  for (const [n, dp] of cargos) fila('cargos', { nombre: texto(n), departamento_id: dep(dp) })

  seccion('Empleados (12 personas ficticias; correos en el dominio reservado .example)')
  const pendientes = [...d.empleados]
  const insertados = new Set<string>()
  while (pendientes.length) {
    const i = pendientes.findIndex((e) => !e.supervisorId || insertados.has(e.supervisorId))
    expect(i).toBeGreaterThanOrEqual(0)
    const [e] = pendientes.splice(i, 1)
    fila('empleados', {
      id: id(e.id), nombre: texto(e.nombre), correo: texto(e.correo), cargo_id: cargo(e.cargo), departamento_id: dep(e.departamento), rol: texto(e.rol),
      supervisor_id: id(e.supervisorId), ingreso: D(e.ingreso), dias_vacaciones: String(e.diasVacaciones), activo: String(e.activo),
      avatar_color: texto(e.avatar?.color), avatar_estilo: texto(e.avatar?.estilo),
    })
    insertados.add(e.id)
  }

  // ---------- Configuración ----------
  seccion('Configuración (valores predeterminados de la aplicación; mínimos de la LOTTT)')
  const c = d.configuracion
  const v = c.vacaciones
  fila('configuracion', {
    id: '1', dias_laborables: `'{${c.diasLaborables.join(',')}}'`, umbral_bono: String(c.desempeno.umbralBono), max_correcciones: String(c.induccion.maxCorrecciones),
    separacion_estricta: String(c.bonos.separacionEstricta), vac_dias_base: String(v.diasBase), vac_incremento: String(v.incrementoAnual), vac_maximo: String(v.maximoVacaciones),
    vac_bono_base: String(v.bonoBase), vac_bono_incremento: String(v.bonoIncremento), vac_bono_maximo: String(v.maximoBono), vac_criterio_bono: texto(v.criterioBonoPrimerAnio),
    vac_divisor: String(v.divisorDiario), vac_remunerar_descansos: String(v.remunerarDescansos), vac_plazo_meses: String(v.plazoMeses), vac_max_acumulados: String(v.maximoAcumulados),
    vac_dias_adicionales_empresa: String(v.diasAdicionalesEmpresa), vac_bono_adicional_empresa: String(v.bonoAdicionalEmpresa), vac_convenio_empresa: texto(v.convenioEmpresa),
  })
  for (const p of c.permisos) fila('config_permisos', {
    tipo: texto(p.tipo), requiere_soporte: String(p.requiereSoporte), documento: texto(p.documento), plazo_dias: String(p.plazoDias), protegido: String(p.protegido), retroactivo_dias: String(p.retroactivoDias),
  })
  for (const [n, u] of Object.entries(c.umbrales)) fila('umbrales_cobertura', { departamento_id: dep(n), atencion: String(u.atencion), critica: String(u.critica) })
  for (const x of c.desempeno.categorias) fila('categorias_desempeno', { nombre: texto(x.nombre), minimo: String(x.minimo) })
  sql.push('-- Feriados nacionales de referencia del año en curso y del siguiente (Carnaval y Semana Santa se calculan desde la Pascua).')
  sql.push('insert into public.feriados (fecha, nombre, origen) select fecha, nombre, \'Nacional\'::public.origen_feriado from pg_temp.feriados(extract(year from privado.hoy())::integer) union all select fecha, nombre, \'Nacional\'::public.origen_feriado from pg_temp.feriados(extract(year from privado.hoy())::integer + 1);')

  // ---------- Solicitudes ----------
  seccion('Solicitudes, soportes e incidencias')
  for (const s of d.solicitudes) {
    const resolucion = s.historial.find((h) => h.accion.startsWith('Solicitud ') && h.accion !== 'Solicitud enviada')
    fila('solicitudes', {
      id: id(s.id), empleado_id: id(s.empleadoId), tipo: texto(s.tipo), desde: D(s.desde), hasta: D(s.hasta), motivo: texto(s.motivo), estado: texto(s.estado),
      urgente: String(s.urgente), creada_en: T(s.historial[0].fecha), resuelta_por: id(s.resueltaPor), resuelta_en: T(resolucion?.fecha), comentario: texto(s.comentario),
    })
  }
  const rutaArchivo = (empleado: string, prefijo: string, nombre: string) => `${uuid(empleado)}/${prefijo}-${nombre}`
  for (const x of d.soportes) fila('soportes', {
    id: id(x.id), solicitud_id: id(x.solicitudId), empleado_id: id(x.empleadoId), version: String(x.version), ruta_archivo: texto(rutaArchivo(x.empleadoId, x.id, x.archivo.nombre)),
    nombre_archivo: texto(x.archivo.nombre), tamano: String(x.archivo.tamano), tipo_mime: texto(x.archivo.tipo), cargado_en: T(x.cargadoEn), fuera_de_plazo: String(x.fueraDePlazo),
    estado: texto(x.estado), observacion: texto(x.observacion), revisado_por: id(x.revisadoPor), revisado_en: T(x.revisadoEn),
  })
  for (const s of d.solicitudes) for (const h of s.historial) evento('solicitud', s.id, h, h.accion.startsWith('Soporte'))
  for (const i of d.incidencias) fila('incidencias', {
    id: id(i.id), empleado_id: id(i.empleadoId), tipo: texto(i.tipo), fecha: D(i.fecha), descripcion: texto(i.descripcion), registrada_por: id('e1'),
  })

  // ---------- Inducción ----------
  seccion('Plantillas de inducción')
  for (const p of d.plantillas) {
    fila('plantillas_induccion', { id: id(p.id), nombre: texto(p.nombre), descripcion: texto(p.descripcion), departamento_id: dep(p.departamento), cargo_id: cargo(p.cargo), actualizada: D(p.actualizada) })
    p.etapas.forEach((e, i) => {
      fila('plantilla_etapas', {
        id: id(`${p.id}:${e.id}`), plantilla_id: id(p.id), clave: texto(e.id), orden: String(i + 1), dia: String(e.dia), nombre: texto(e.nombre), objetivo: texto(e.objetivo),
        explicacion: texto(e.explicacion), instrucciones: texto(e.instrucciones), criterios: arreglo(e.criterios.filter((x) => x.trim())), revisor: texto(e.revisor),
      })
      e.tareas.forEach((t, j) => fila('plantilla_tareas', {
        id: id(`${p.id}:${e.id}:${t.id}`), etapa_id: id(`${p.id}:${e.id}`), clave: texto(t.id), orden: String(j + 1), titulo: texto(t.titulo), descripcion: texto(t.descripcion),
        evidencia: texto(t.evidencia), restringida: String(t.restringida),
      }))
    })
  }
  seccion('Rutas de inducción, entregas, observaciones y reconocimientos')
  for (const r of d.inducciones) {
    // La cohorte de las rutas en curso es el mes de «hoy − 9 días»: se mantiene relativa.
    const cohorteRelativa = r.cohorte === r.inicio.slice(0, 7) ? `to_char(${D(r.inicio)}, 'YYYY-MM')` : `to_char(pg_temp.d(-9), 'YYYY-MM')`
    if (r.cohorte !== r.inicio.slice(0, 7)) expect(r.cohorte).toBe(hoyMenos(9).slice(0, 7))
    fila('rutas_induccion', {
      id: id(r.id), empleado_id: id(r.empleadoId), plantilla_id: id(r.plantillaId), plantilla_nombre: texto(r.plantillaNombre), plantilla_version: '1', inicio: D(r.inicio), cohorte: cohorteRelativa,
    })
    r.etapas.forEach((e, i) => {
      const etapa = `${r.id}:${e.id}`
      fila('ruta_etapas', {
        id: id(etapa), ruta_id: id(r.id), clave: texto(e.id), orden: String(i + 1), dia: String(e.dia), nombre: texto(e.nombre), objetivo: texto(e.objetivo), explicacion: texto(e.explicacion),
        instrucciones: texto(e.instrucciones), criterios: arreglo(e.criterios), revisor: texto(e.revisor),
      })
      e.tareas.forEach((t, j) => {
        const tarea = `${etapa}:${t.id}`
        fila('ruta_tareas', {
          id: id(tarea), etapa_id: id(etapa), clave: texto(t.id), orden: String(j + 1), titulo: texto(t.titulo), descripcion: texto(t.descripcion), evidencia: texto(t.evidencia),
          restringida: String(t.restringida), estado: texto(t.estado), entregada_en: T(t.entregadaEn), validada_por: id(t.validadaPor), validada_en: T(t.validadaEn), correcciones: String(t.correcciones),
        })
        if (t.archivo || t.nota || t.observacion) fila('ruta_tarea_detalle', {
          tarea_id: id(tarea), ruta_archivo: texto(t.archivo ? rutaArchivo(r.empleadoId, uuid(tarea).slice(0, 8), t.archivo.nombre) : null), nombre_archivo: texto(t.archivo?.nombre),
          tamano: texto(t.archivo?.tamano), tipo_mime: texto(t.archivo?.tipo), nota: texto(t.nota), observacion: texto(t.observacion),
        })
        for (const o of t.observaciones) fila('tarea_observaciones', {
          tarea_id: id(tarea), actor_id: id(o.actorId), texto: texto(o.texto), conformidad: String(o.conformidad), fecha: T(o.fecha),
        })
      })
    })
    for (const h of r.historial) evento('ruta', r.id, h)
  }
  for (const x of d.reconocimientos) fila('reconocimientos_induccion', {
    id: id(x.id), empleado_id: id(x.empleadoId), tipo: texto(x.tipo), ruta_id: id(x.rutaId),
    cohorte: `(select cohorte from public.rutas_induccion where id = ${id(x.rutaId)})`, fecha: T(x.fecha), detalle: texto(x.detalle),
  })

  // ---------- Desempeño ----------
  seccion('Matrices de evaluación y sus versiones')
  for (const m of d.matrices) {
    fila('matrices', {
      id: id(m.id), nombre: texto(m.nombre), descripcion: texto(m.descripcion), alcance: texto(m.alcance), departamento_id: dep(m.departamento), cargo_id: cargo(m.cargo),
      empleado_id: id(m.empleadoId), estado: texto(m.estado), version: String(m.version), actualizada: D(m.actualizada),
    })
    m.indicadores.forEach((x, i) => fila('matriz_indicadores', {
      matriz_id: id(m.id), clave: texto(x.id), orden: String(i + 1), nombre: texto(x.nombre), descripcion: texto(x.descripcion), objetivo: texto(x.objetivo), tipo: texto(x.tipo),
      unidad: texto(x.unidad), meta: texto(x.meta), sentido: texto(x.sentido), peso: String(x.peso), criterio: texto(x.criterio), evidencia: texto(x.evidencia), responsable: texto(x.responsable),
    }))
    if (m.estado !== 'Borrador') fila('matriz_versiones', {
      matriz_id: id(m.id), version: String(m.version), contenido: J({ id: m.id, nombre: m.nombre, version: m.version, indicadores: m.indicadores }), guardada_por: id('e1'), guardada_en: T(`${m.actualizada}T12:00:00`),
    })
  }
  seccion('Ciclos y objetivos')
  for (const x of d.ciclos) fila('ciclos', { id: id(x.id), nombre: texto(x.nombre), periodicidad: texto(x.periodicidad), inicio: D(x.inicio), cierre: D(x.cierre), estado: texto(x.estado) })
  for (const o of d.objetivos) {
    fila('objetivos', {
      id: id(o.id), titulo: texto(o.titulo), descripcion: texto(o.descripcion), alcance: texto(o.alcance), empleado_id: id(o.empleadoId), cargo_id: cargo(o.cargo),
      departamento_id: dep(o.departamento), unidad: texto(o.unidad), meta: String(o.meta), sentido: texto(o.sentido), alcanzado: String(o.alcanzado), limite: D(o.limite), creado_por: id(o.creadoPor),
    })
    for (const a of o.avances) fila('objetivo_avances', { objetivo_id: id(o.id), actor_id: id(a.actorId), valor: String(a.valor), observacion: texto(a.observacion), fecha: T(a.fecha) })
  }
  seccion('Evaluaciones (copia congelada de la matriz, calificaciones y envíos)')
  for (const e of d.evaluaciones) {
    fila('evaluaciones', {
      id: id(e.id), ciclo_id: id(e.cicloId), empleado_id: id(e.empleadoId), evaluador_id: id(e.evaluadorId), estado: texto(e.estado), validada_por: id(e.validadaPor),
      validada_en: T(e.validadaEn), cerrada_por: id(e.cerradaPor), cerrada_en: T(e.cerradaEn), creada_en: T(e.historial[0].fecha),
    })
    fila('evaluacion_contenido', {
      evaluacion_id: id(e.id), matriz_id: id(e.matriz.id), matriz_copia: J(e.matriz), fortalezas: texto(e.fortalezas), mejoras: texto(e.mejoras), observaciones: texto(e.observaciones),
      puntuacion: texto(e.resultado?.puntuacion), categoria: texto(e.resultado?.categoria), resultado: e.resultado ? J(e.resultado) : 'null',
    })
    for (const x of e.calificaciones) fila('calificaciones', {
      evaluacion_id: id(e.id), indicador_clave: texto(x.indicadorId), nota: texto(x.nota), alcanzado: texto(x.alcanzado), comentario: texto(x.comentario),
    })
    e.envios.forEach((x, i) => fila('evaluacion_envios', {
      evaluacion_id: id(e.id), numero: String(i + 1), actor_id: id(x.actorId), calificaciones: J(x.calificaciones), puntuacion: String(x.resultado.puntuacion),
      categoria: texto(x.resultado.categoria), resultado: J(x.resultado), fecha: T(x.fecha),
    }))
    for (const h of e.historial) evento('evaluacion', e.id, h)
  }

  // ---------- Bonos ----------
  seccion('Planes de bono y sus versiones')
  for (const p of d.planes) {
    fila('planes_bono', {
      id: id(p.id), nombre: texto(p.nombre), descripcion: texto(p.descripcion), alcance: texto(p.alcance), departamento_id: dep(p.departamento), cargo_id: cargo(p.cargo),
      empleado_id: id(p.empleadoId), periodicidad: texto(p.periodicidad), vigencia_desde: D(p.vigenciaDesde), vigencia_hasta: D(p.vigenciaHasta), monto_maximo: String(p.montoMaximo),
      moneda: texto(p.moneda), modalidad: texto(p.modalidad), meta_fija: texto(p.metaFija), redondeo: texto(p.redondeo), modo_redondeo: texto(p.modoRedondeo), estado: texto(p.estado),
      version: String(p.version), actualizada: D(p.actualizada),
    })
    for (const x of p.variables) fila('plan_variables', { plan_id: id(p.id), clave: texto(x.id), tipo: texto(x.tipo), peso: String(x.peso), meta: texto(x.meta), penalizacion: texto(x.penalizacion) })
    for (const x of p.condiciones) fila('plan_condiciones', { plan_id: id(p.id), clave: texto(x.id), tipo: texto(x.tipo), valor: texto(x.valor), descripcion: texto(x.descripcion) })
    for (const x of p.escala) fila('plan_tramos', { plan_id: id(p.id), desde: String(x.desde), porcentaje: String(x.porcentaje) })
    if (p.estado !== 'Borrador') {
      const { estado: _e, actualizada: _a, ...copia } = p
      fila('plan_versiones', { plan_id: id(p.id), version: String(p.version), contenido: J(copia), guardada_por: id('e1'), guardada_en: T(`${p.actualizada}T12:00:00`) })
    }
  }
  seccion('Bonos definitivos del trimestre anterior (sin tasa BCV: no se inventan tasas)')
  for (const b of d.bonos) {
    fila('bonos', {
      id: id(b.id), plan_id: id(b.planId), periodo_desde: D(b.periodo.desde), periodo_hasta: D(b.periodo.hasta), empleado_id: id(b.empleadoId), plan_copia: J(b.plan),
      calculo: J(b.calculo), moneda: texto(b.plan.moneda), monto: String(b.calculo.monto ?? 0), monto_usd: texto(b.calculo.montoUsd), monto_bs: texto(b.calculo.montoBs),
      estado: texto(b.estado), calculado_por: id(b.calculadoPor), calculado_en: T(b.calculadoEn), revisado_por: id(b.revisadoPor), revisado_en: T(b.revisadoEn),
      aprobado_por: id(b.aprobadoPor), aprobado_en: T(b.aprobadoEn), pago_fecha: D(b.pago?.fecha), pago_referencia: texto(b.pago?.referencia), pago_por: id(b.pago?.actorId),
    })
    if (b.estado !== 'No elegible') for (const u of b.usos) fila('bono_usos', { clave: texto(mapear(u) as string), bono_id: id(b.id) })
    for (const h of b.historial) evento('bono', b.id, h)
  }
  seccion('Reconocimientos propuestos y validados')
  for (const x of d.distinciones) {
    fila('distinciones', {
      id: id(x.id), empleado_id: id(x.empleadoId), categoria: texto(x.categoria), titulo: texto(x.titulo), motivo: texto(x.motivo), fecha: D(x.fecha),
      periodo: `to_char(${D(x.fecha)}, 'YYYY-MM')`, ruta_evidencia: texto(x.evidencia ? rutaArchivo(x.empleadoId, x.id, x.evidencia.nombre) : null), nombre_evidencia: texto(x.evidencia?.nombre),
      propuesto_por: id(x.propuestoPor), propuesto_en: T(x.propuestoEn), estado: texto(x.estado), revisado_por: id(x.revisadoPor), revisado_en: T(x.revisadoEn), justificacion: texto(x.justificacion),
    })
    for (const h of x.historial) evento('distincion', x.id, h)
  }

  // ---------- Compensación y vacaciones ----------
  seccion('Condiciones y salarios FICTICIOS (en bolívares) y postergaciones')
  for (const k of d.compensaciones) {
    for (const x of k.condiciones) fila('compensacion_condiciones', {
      empleado_id: id(k.empleadoId), vigente_desde: D(x.vigenteDesde), modalidad: texto(x.modalidad), moneda: texto(x.moneda), dias_adicionales_vacaciones: String(x.diasAdicionalesVacaciones),
      dias_adicionales_bono: String(x.diasAdicionalesBono), convenio: texto(x.convenio), alimentacion_mensual: texto(x.alimentacionMensual), comida_alojamiento_mensual: texto(x.comidaAlojamientoMensual),
      registrado_por: id(x.registradoPor), registrado_en: T(x.registradoEn),
    })
    for (const x of k.salarios) fila('salarios_mensuales', {
      empleado_id: id(k.empleadoId), mes: MES(x.mes), monto: String(x.monto), nota: texto(x.nota), registrado_por: id(x.registradoPor), registrado_en: T(x.registradoEn),
    })
  }
  for (const x of d.postergaciones) fila('postergaciones', {
    id: id(x.id), empleado_id: id(x.empleadoId), periodo: String(x.periodo), motivo: texto(x.motivo), justificacion: texto(x.justificacion),
    solicitada_por_trabajador: String(x.solicitadaPorTrabajador), registrada_por: id(x.registradaPor), fecha: T(x.fecha),
  })

  const salida = `-- =====================================================================
-- Portal360 | 07 de 09: datos de demostración COMPLETAMENTE FICTICIOS
-- Ejecutar después de 06_storage.sql, una sola vez, desde el SQL Editor.
-- ARCHIVO GENERADO: no editar a mano. Se regenera con «npm run semilla:sql»
-- a partir de los mismos datos del modo demostración (src/datos).
--
-- * No crea cuentas de acceso ni contraseñas (ver 08_usuarios_demo.sql).
-- * No incluye tasas BCV: RR. HH. las registra con su fuente.
-- * Las fechas son relativas al día en que se ejecuta (hoy ± n días).
-- =====================================================================
begin;

do $$
begin
  if exists (select 1 from public.empleados) then
    raise exception 'La base ya tiene empleados: los datos de demostración solo se cargan en una base vacía.';
  end if;
end $$;

-- Permite cargar historial ya validado o cerrado. Solo funciona sin sesión de usuario
-- (SQL Editor) y se desactiva sola al terminar la transacción.
select set_config('portal360.cargando', 'si', true);

create function pg_temp.d(n integer) returns date language sql stable as $f$ select privado.hoy() + n $f$;
create function pg_temp.t(n integer, h text) returns timestamptz language sql stable as $f$ select ((privado.hoy() + n) + h::time) at time zone 'UTC' $f$;
create function pg_temp.mes(k integer) returns text language sql stable as $f$
  select to_char((date_trunc('month', privado.hoy()::timestamp) + make_interval(months => k))::date, 'YYYY-MM') $f$;
create function pg_temp.j(t text) returns jsonb language plpgsql stable as $f$
declare m text[];
begin
  loop
    m := regexp_match(t, '@@(-?\\d+)@@');
    exit when m is null;
    t := replace(t, '@@' || m[1] || '@@', to_char(privado.hoy() + m[1]::integer, 'YYYY-MM-DD'));
  end loop;
  return t::jsonb;
end $f$;
-- Domingo de Pascua (algoritmo gregoriano anónimo) y feriados nacionales de referencia.
create function pg_temp.pascua(y integer) returns date language plpgsql immutable as $f$
declare
  a integer := y % 19; b integer := y / 100; c integer := y % 100; d integer := b / 4; e integer := b % 4;
  f integer := (b + 8) / 25; g integer := (b - f + 1) / 3; h integer := (19 * a + b - d - g + 15) % 30;
  i integer := c / 4; k integer := c % 4; l integer := (32 + 2 * e + 2 * i - h - k) % 7; m integer := (a + 11 * h + 22 * l) / 451;
begin
  return make_date(y, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
end $f$;
create function pg_temp.feriados(y integer) returns table (fecha date, nombre text) language sql immutable as $f$
  select make_date(y, 1, 1), 'Año Nuevo' union all
  select pg_temp.pascua(y) - 48, 'Lunes de Carnaval' union all
  select pg_temp.pascua(y) - 47, 'Martes de Carnaval' union all
  select pg_temp.pascua(y) - 3, 'Jueves Santo' union all
  select pg_temp.pascua(y) - 2, 'Viernes Santo' union all
  select make_date(y, 4, 19), 'Declaración de la Independencia' union all
  select make_date(y, 5, 1), 'Día del Trabajador' union all
  select make_date(y, 6, 24), 'Batalla de Carabobo' union all
  select make_date(y, 7, 5), 'Día de la Independencia' union all
  select make_date(y, 7, 24), 'Natalicio del Libertador' union all
  select make_date(y, 10, 12), 'Día de la Resistencia Indígena' union all
  select make_date(y, 12, 24), 'Nochebuena' union all
  select make_date(y, 12, 25), 'Navidad' union all
  select make_date(y, 12, 31), 'Fin de año'
$f$;
${sql.join('\n')}

select set_config('portal360.cargando', '', true);
commit;
`
  writeFileSync(new URL('../supabase/07_datos_demo.sql', import.meta.url), salida)
  expect(salida).not.toMatch(/tasas_bcv/)
  expect(salida).not.toMatch(/password|contraseña:/i)
})

function hoyMenos(n: number) {
  const f = new Date()
  f.setDate(f.getDate() - n)
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`
}
