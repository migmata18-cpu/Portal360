#!/usr/bin/env node
// =====================================================================
// Portal360 | Pruebas reales contra Supabase (fase 3)
//
// Uso (desde la carpeta Portal360, en tu propia Terminal):
//   export SUPABASE_URL="https://TU-PROYECTO.supabase.co"
//   export SUPABASE_ANON_KEY="tu clave anon o publishable (es pública)"
//   node supabase/remoto/pruebas-reales.mjs
//
// * Las contraseñas de las 4 cuentas ficticias se escriben al ejecutar, sin mostrarse en pantalla.
//   No se guardan en ningún archivo, variable de entorno ni historial.
// * Nunca uses la clave service_role / secret: el script se niega a funcionar con ella.
// * Modifica datos de demostración (una solicitud nueva, un bono aprobado y otro pagado, un archivo):
//   ejecuta antes `1_respaldo.sql` y después `2_restaurar.sql` (ver supabase/PRUEBAS_REALES.md).
// * El resultado se guarda en respaldos/pruebas-reales/ (carpeta que no se sube a GitHub),
//   sin contraseñas, tokens ni la dirección del proyecto.
// =====================================================================
import { mkdirSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'

const URL_BASE = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
const CLAVE = (process.env.SUPABASE_ANON_KEY ?? '').trim()

const CORREOS = {
  luis: 'luis.fernandez@portal360.example',
  jose: 'jose.paredes@portal360.example',
  valeria: 'valeria.rojas@portal360.example',
  martin: 'martin.salazar@portal360.example',
}
const NOMBRES = { luis: 'Luis (trabajador)', jose: 'José (supervisor)', valeria: 'Valeria (RR. HH.)', martin: 'Martín (RR. HH.)' }

// ---------------------------------------------------------------------
// Comprobaciones previas: nunca con una clave privada.
// ---------------------------------------------------------------------
function salir(mensaje) {
  console.error(`\n${mensaje}\n`)
  process.exit(1)
}
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(URL_BASE)) {
  salir('Falta SUPABASE_URL o no tiene el formato https://xxxx.supabase.co (Project Settings → API).')
}
if (!CLAVE) salir('Falta SUPABASE_ANON_KEY (la clave anon o publishable de Project Settings → API).')
if (CLAVE.startsWith('sb_secret_')) salir('Esa es una clave SECRETA. Usa la clave publishable o anon. No la compartas con nadie.')
if (CLAVE.split('.').length === 3) {
  try {
    const carga = JSON.parse(Buffer.from(CLAVE.split('.')[1], 'base64url').toString('utf8'))
    if (carga.role !== 'anon') salir(`Esa clave tiene el rol «${carga.role}». Usa la clave anon (pública). No uses service_role.`)
  } catch {
    salir('La clave no parece válida. Copia la clave anon o publishable de Project Settings → API.')
  }
}
if (!process.stdin.isTTY) salir('Ejecuta el script directamente en la Terminal (las contraseñas se piden de forma oculta).')

// ---------------------------------------------------------------------
// Entrada de datos: confirmación visible y contraseñas ocultas.
// ---------------------------------------------------------------------
async function preguntar(texto) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const r = await rl.question(texto)
  rl.close()
  return r.trim()
}

function preguntarOculto(texto) {
  return new Promise((resolver) => {
    const entrada = process.stdin
    process.stdout.write(texto)
    entrada.setRawMode(true)
    entrada.resume()
    entrada.setEncoding('utf8')
    let valor = ''
    const alEscribir = (trozo) => {
      for (const c of trozo) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          entrada.setRawMode(false)
          entrada.pause()
          entrada.off('data', alEscribir)
          process.stdout.write('\n')
          resolver(valor)
          return
        }
        if (c === '\u0003') {
          entrada.setRawMode(false)
          process.stdout.write('\nCancelado.\n')
          process.exit(130)
        }
        if (c === '\u007f' || c === '\b') valor = valor.slice(0, -1)
        else valor += c
      }
    }
    entrada.on('data', alEscribir)
  })
}

// ---------------------------------------------------------------------
// Llamadas a Supabase (Auth, API REST y Storage) con la clave pública.
// ---------------------------------------------------------------------
async function pedir(ruta, { token, metodo = 'GET', cuerpo, cabeceras = {}, binario } = {}) {
  const h = { apikey: CLAVE, ...cabeceras }
  if (token) h.Authorization = `Bearer ${token}`
  let body
  if (binario !== undefined) body = binario
  else if (cuerpo !== undefined) {
    h['Content-Type'] = 'application/json'
    body = JSON.stringify(cuerpo)
  }
  try {
    const r = await fetch(URL_BASE + ruta, { method: metodo, headers: h, body })
    const texto = await r.text()
    let datos = null
    try {
      datos = texto ? JSON.parse(texto) : null
    } catch {
      datos = texto
    }
    return { estado: r.status, ok: r.ok, datos, texto }
  } catch (e) {
    return { estado: 0, ok: false, datos: null, texto: `Sin conexión: ${e.message}` }
  }
}
const leer = (token, tabla) => pedir(`/rest/v1/${tabla}`, { token })
const rpc = (token, funcion, args = {}) => pedir(`/rest/v1/rpc/${funcion}`, { token, metodo: 'POST', cuerpo: args })
const mensaje = (r) => {
  const d = r.datos
  const m = d && typeof d === 'object' ? (d.message ?? d.msg ?? d.error_description ?? d.error ?? JSON.stringify(d)) : String(r.texto ?? '')
  return `HTTP ${r.estado}: ${String(m).replace(/\s+/g, ' ').slice(0, 140)}`
}
const filasDe = (r) => (r.ok && Array.isArray(r.datos) ? r.datos : null)
/** Sin datos: la petición se rechaza o devuelve una lista vacía. */
const sinDatos = (r) => !r.ok || (Array.isArray(r.datos) && r.datos.length === 0)

// ---------------------------------------------------------------------
// Registro de resultados
// ---------------------------------------------------------------------
const resultados = []
let grupoActual = ''
function grupo(titulo) {
  grupoActual = titulo
  console.log(`\n== ${titulo} ==`)
}
function comprobar(id, descripcion, ok, detalle = '') {
  const linea = `${ok ? 'OK   ' : 'FALLA'} ${id.padEnd(4)} ${descripcion}${detalle ? `  [${detalle}]` : ''}`
  resultados.push({ grupo: grupoActual, id, descripcion, ok: !!ok, detalle, linea })
  console.log(linea)
}
function aviso(texto) {
  const linea = `AVISO      ${texto}`
  resultados.push({ grupo: grupoActual, id: '', descripcion: texto, ok: null, detalle: '', linea })
  console.log(linea)
}

const hoyCaracas = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Caracas' }))
const isoFecha = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const marca = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)

// =====================================================================
async function main() {
  console.log('Portal360 · pruebas reales contra Supabase')
  console.log('Proyecto: ' + URL_BASE.replace(/^https:\/\/([a-z0-9]{4})[a-z0-9-]*/, 'https://$1…'))
  console.log('\nEstas pruebas cambian algunos datos de demostración. Antes de seguir, ejecuta')
  console.log('supabase/remoto/1_respaldo.sql en el SQL Editor (crea una copia para restaurarlos).')
  const respaldo = await preguntar('¿Ya ejecutaste 1_respaldo.sql y terminó bien? Escribe SI para continuar: ')
  if (respaldo.toUpperCase() !== 'SI' && respaldo.toUpperCase() !== 'SÍ') salir('Cancelado: primero crea el respaldo.')

  console.log('\nEscribe las contraseñas de las cuentas ficticias (no se verán al escribir):')
  const claves = {}
  for (const k of Object.keys(CORREOS)) claves[k] = await preguntarOculto(`  Contraseña de ${CORREOS[k]}: `)

  // ===================================================================
  grupo('1. Autenticación de las cuatro cuentas')
  const T = {}
  for (const k of Object.keys(CORREOS)) {
    const r = await pedir('/auth/v1/token?grant_type=password', { metodo: 'POST', cuerpo: { email: CORREOS[k], password: claves[k] } })
    T[k] = r.ok ? r.datos?.access_token : null
    comprobar(`1.${Object.keys(CORREOS).indexOf(k) + 1}`, `${NOMBRES[k]} inicia sesión`, !!T[k], r.ok ? '' : mensaje(r))
    claves[k] = null
  }
  const malo = await pedir('/auth/v1/token?grant_type=password', { metodo: 'POST', cuerpo: { email: CORREOS.luis, password: `incorrecta-${marca}` } })
  comprobar('1.5', 'Una contraseña incorrecta no da acceso', !malo.ok, mensaje(malo))
  const registro = await pedir('/auth/v1/signup', { metodo: 'POST', cuerpo: { email: `registro-${marca}@portal360.example`, password: `Prueba-${marca}!` } })
  comprobar('1.6', 'El registro público está desactivado', !registro.ok && /signup|not allowed|disabled/i.test(registro.texto), mensaje(registro))
  if (registro.ok) aviso(`Se creó la cuenta registro-${marca}@portal360.example: bórrala en Authentication → Users y desactiva el registro público.`)
  if (!T.luis || !T.jose || !T.valeria || !T.martin) salir('No se pudo iniciar sesión con las cuatro cuentas. Revisa las contraseñas y vuelve a ejecutar (no se cambió ningún dato).')

  // Cada cuenta queda unida a su ficha con el rol correcto.
  const fichas = {}
  for (const [k, rolEsperado] of [['luis', 'trabajador'], ['jose', 'supervisor'], ['valeria', 'admin'], ['martin', 'admin']]) {
    const r = await leer(T[k], `empleados?select=id,nombre,rol,activo&correo=eq.${encodeURIComponent(CORREOS[k])}`)
    const f = filasDe(r)?.[0]
    fichas[k] = f
    comprobar(`1.${7 + Object.keys(fichas).length - 1}`, `${NOMBRES[k]} queda vinculado a su ficha con el rol «${rolEsperado}»`, f?.rol === rolEsperado && f?.activo === true, f ? `${f.nombre}, ${f.rol}` : mensaje(r))
  }
  const ID = Object.fromEntries(Object.entries(fichas).map(([k, f]) => [k, f?.id]))
  if (Object.values(ID).some((x) => !x)) salir('Alguna cuenta no está vinculada a su ficha: ejecuta 09_verificacion.sql y revisa la fila «Cuentas vinculadas».')

  // ===================================================================
  grupo('2. Acceso mediante la API de Supabase')
  const todos = filasDe(await leer(T.valeria, 'empleados?select=id,nombre,correo,rol,supervisor_id,dias_vacaciones,activo'))
  comprobar('2.1', 'RR. HH. lee las 12 fichas por la API REST', todos?.length === 12, `${todos?.length ?? 0} fichas`)
  const dir = await rpc(T.luis, 'directorio')
  const dirFilas = filasDe(dir) ?? []
  comprobar('2.2', 'El trabajador usa una operación de la API (directorio)', dir.ok && dirFilas.length > 1, dir.ok ? `${dirFilas.length} personas` : mensaje(dir))
  comprobar('2.3', 'El directorio no expone correos, salarios ni saldos', dir.ok && dirFilas.every((x) => !('correo' in x) && !('dias_vacaciones' in x) && !Object.keys(x).some((c) => /salari|monto/.test(c))))
  const privado = await rpc(T.valeria, 'es_rrhh')
  comprobar('2.4', 'El esquema interno «privado» no está publicado en la API', !privado.ok && (privado.estado === 404 || /PGRST202|not find|schema/i.test(privado.texto)), mensaje(privado))
  const falso = await leer(`${T.luis.slice(0, -6)}AAAAAA`, 'empleados?select=id')
  comprobar('2.5', 'Un token alterado no da acceso a la API', !falso.ok, mensaje(falso))

  // ===================================================================
  grupo('3. Restricciones efectivas de cada rol')
  const soloPropias = async (k, tabla, campo = 'empleado_id') => {
    const r = await leer(T[k], `${tabla}?select=${campo}`)
    const f = filasDe(r)
    return { ok: f !== null && f.every((x) => x[campo] === ID[k]), detalle: f ? `${f.length} filas` : mensaje(r) }
  }
  const luisFichas = filasDe(await leer(T.luis, 'empleados?select=id'))
  comprobar('3.1', 'Luis solo ve su propia ficha', luisFichas?.length === 1 && luisFichas[0].id === ID.luis, `${luisFichas?.length ?? 0} fichas`)
  for (const [i, t] of [['3.2', 'solicitudes'], ['3.3', 'bonos']]) {
    const s = await soloPropias('luis', t)
    comprobar(i, `Luis solo ve sus propias filas de «${t}»`, s.ok, s.detalle)
  }
  const joseFichas = filasDe(await leer(T.jose, 'empleados?select=id,supervisor_id'))
  comprobar('3.4', 'José ve su ficha y las de su equipo directo, nada más',
    !!joseFichas && joseFichas.length > 1 && joseFichas.every((x) => x.id === ID.jose || x.supervisor_id === ID.jose), `${joseFichas?.length ?? 0} fichas`)
  const s35 = await soloPropias('jose', 'solicitudes')
  comprobar('3.5', 'José no lee directamente las solicitudes de su equipo', s35.ok, s35.detalle)
  const aus = await rpc(T.jose, 'ausencias_visibles')
  comprobar('3.6', 'José ve las ausencias del equipo sin tipo ni motivo', aus.ok && (filasDe(aus) ?? []).every((x) => !('motivo' in x) && !('tipo' in x)), aus.ok ? `${filasDe(aus).length} ausencias` : mensaje(aus))
  for (const [i, k] of [['3.7', 'luis'], ['3.8', 'jose']]) {
    const r = await rpc(T[k], 'resolver_solicitud', { p_id: '00000000-0000-4000-8000-000000000000', p_aprobar: true, p_comentario: 'Prueba' })
    comprobar(i, `${NOMBRES[k]} no puede aprobar solicitudes`, !r.ok && /Recursos Humanos|42501/.test(r.texto), mensaje(r))
  }
  const pagoLuis = await rpc(T.luis, 'registrar_pago', { p_id: '00000000-0000-4000-8000-000000000000', p_referencia: 'PRUEBA', p_fecha: isoFecha(hoyCaracas()) })
  comprobar('3.9', 'Luis no puede registrar pagos', !pagoLuis.ok && /Recursos Humanos|42501/.test(pagoLuis.texto), mensaje(pagoLuis))
  for (const [i, k] of [['3.10', 'valeria'], ['3.11', 'martin']]) {
    const r = await rpc(T[k], 'registrar_calculo_bono', {
      p_plan: '00000000-0000-4000-8000-000000000000', p_periodo_desde: isoFecha(hoyCaracas()), p_empleado: ID.luis, p_calculado_por: ID[k],
      p_calculo: {}, p_monto: 999999, p_monto_usd: 999999, p_monto_bs: 999999, p_elegible: true, p_usos: [],
    })
    comprobar(i, `${NOMBRES[k]} no registra montos de bonos desde el navegador (solo el servidor)`, !r.ok && /permission denied|42501|PGRST202/i.test(r.texto), mensaje(r))
  }
  const audLuis = await leer(T.luis, 'auditoria?select=id')
  comprobar('3.12', 'Luis no lee la auditoría', sinDatos(audLuis), audLuis.ok ? `${audLuis.datos.length} filas` : mensaje(audLuis))
  const audVal = await leer(T.valeria, 'auditoria?select=id&limit=5')
  comprobar('3.13', 'RR. HH. sí lee la auditoría', audVal.ok, audVal.ok ? 'HTTP 200' : mensaje(audVal))
  const borrarAud = await pedir('/rest/v1/auditoria?id=gt.0', { token: T.valeria, metodo: 'DELETE', cabeceras: { Prefer: 'return=representation' } })
  comprobar('3.14', 'Ni RR. HH. puede borrar la auditoría', sinDatos(borrarAud), mensaje(borrarAud))
  const borrarHist = await pedir('/rest/v1/historial_eventos?id=gt.0', { token: T.valeria, metodo: 'DELETE', cabeceras: { Prefer: 'return=representation' } })
  comprobar('3.15', 'Ni RR. HH. puede borrar el historial', sinDatos(borrarHist), mensaje(borrarHist))
  const insHist = await pedir('/rest/v1/historial_eventos', { token: T.luis, metodo: 'POST', cuerpo: { entidad: 'solicitud', entidad_id: ID.luis, accion: 'Evento inventado' } })
  comprobar('3.16', 'Luis no puede inventar eventos del historial', !insHist.ok, mensaje(insHist))

  // ===================================================================
  grupo('4. Protección de salarios y documentos médicos')
  for (const [i, k, t] of [
    ['4.1', 'luis', 'salarios_mensuales'], ['4.2', 'luis', 'compensacion_condiciones'], ['4.3', 'luis', 'estimaciones_vacacionales'],
    ['4.4', 'jose', 'salarios_mensuales'], ['4.5', 'jose', 'compensacion_condiciones'], ['4.6', 'jose', 'estimaciones_vacacionales'],
  ]) {
    const s = await soloPropias(k, t)
    comprobar(i, `${NOMBRES[k]} solo ve sus propias filas de «${t}»`, s.ok, s.detalle)
  }
  const salVal = filasDe(await leer(T.valeria, 'salarios_mensuales?select=empleado_id'))
  comprobar('4.7', 'RR. HH. sí ve los salarios de varias personas', !!salVal && new Set(salVal.map((x) => x.empleado_id)).size > 1, `${salVal?.length ?? 0} filas`)
  const per = await rpc(T.jose, 'periodos_vacacionales', { p_empleado: ID.luis })
  comprobar('4.8', 'José no obtiene los períodos vacacionales de Luis por una función', !per.ok, mensaje(per))
  const bEq = await rpc(T.jose, 'bonos_equipo')
  comprobar('4.9', 'José ve el estado de los bonos del equipo sin montos', bEq.ok && (filasDe(bEq) ?? []).every((x) => !Object.keys(x).some((c) => /monto|calculo/.test(c))), bEq.ok ? `${filasDe(bEq).length} bonos` : mensaje(bEq))
  const bJose = await soloPropias('jose', 'bonos')
  comprobar('4.10', 'José no lee los montos de bonos ajenos', bJose.ok, bJose.detalle)
  const ajJose = await leer(T.jose, 'ajustes_pago?select=id')
  comprobar('4.11', 'José no ve ajustes de pago ajenos', sinDatos(ajJose), ajJose.ok ? `${ajJose.datos.length} filas` : mensaje(ajJose))
  const sopJose = await soloPropias('jose', 'soportes')
  comprobar('4.12', 'José no ve soportes médicos ni documentos de otras personas', sopJose.ok, sopJose.detalle)
  const sopLuis = await soloPropias('luis', 'soportes')
  comprobar('4.13', 'Luis solo ve sus propios soportes', sopLuis.ok, sopLuis.detalle)
  const sopVal = filasDe(await leer(T.valeria, 'soportes?select=empleado_id'))
  comprobar('4.14', 'RR. HH. sí ve los soportes para validarlos', !!sopVal && sopVal.length > 0, `${sopVal?.length ?? 0} soportes`)

  // ===================================================================
  grupo('5. Imposibilidad de modificar roles sin autorización')
  const p1 = await pedir(`/rest/v1/empleados?id=eq.${ID.luis}`, { token: T.luis, metodo: 'PATCH', cuerpo: { rol: 'admin' }, cabeceras: { Prefer: 'return=representation' } })
  comprobar('5.1', 'Luis no se da el rol de RR. HH. editando su ficha', sinDatos(p1), mensaje(p1))
  const p2 = await pedir(`/rest/v1/empleados?id=eq.${ID.luis}`, { token: T.luis, metodo: 'PATCH', cuerpo: { dias_vacaciones: 99 }, cabeceras: { Prefer: 'return=representation' } })
  comprobar('5.2', 'Luis no cambia su saldo de vacaciones', sinDatos(p2), mensaje(p2))
  const p3 = await rpc(T.luis, 'cambiar_rol', { p_id: ID.luis, p_rol: 'admin' })
  comprobar('5.3', 'Luis no usa la operación cambiar_rol', !p3.ok, mensaje(p3))
  const p4 = await rpc(T.jose, 'cambiar_rol', { p_id: ID.luis, p_rol: 'supervisor' })
  comprobar('5.4', 'José (supervisor) no cambia el rol de su equipo', !p4.ok, mensaje(p4))
  const p5 = await rpc(T.valeria, 'cambiar_rol', { p_id: ID.valeria, p_rol: 'trabajador' })
  comprobar('5.5', 'RR. HH. no cambia el rol de su propia cuenta', !p5.ok, mensaje(p5))
  const p6 = await pedir('/rest/v1/empleados', { token: T.luis, metodo: 'POST', cuerpo: { nombre: 'Intruso Ficticio', correo: `intruso-${marca}@portal360.example`, rol: 'admin', ingreso: isoFecha(hoyCaracas()) } })
  comprobar('5.6', 'Luis no crea una ficha nueva con rol de RR. HH.', !p6.ok, mensaje(p6))
  const p7 = await pedir(`/rest/v1/empleados?id=eq.${ID.jose}`, { token: T.jose, metodo: 'PATCH', cuerpo: { rol: 'admin' }, cabeceras: { Prefer: 'return=representation' } })
  comprobar('5.7', 'José no se da el rol de RR. HH.', sinDatos(p7), mensaje(p7))
  const despues = filasDe(await leer(T.valeria, 'empleados?select=id,rol,dias_vacaciones'))
  const rolDe = (id) => despues?.find((x) => x.id === id)
  const antesLuis = todos?.find((x) => x.id === ID.luis)
  comprobar('5.8', 'Los roles y el saldo siguen igual después de los intentos',
    rolDe(ID.luis)?.rol === 'trabajador' && rolDe(ID.jose)?.rol === 'supervisor' && rolDe(ID.valeria)?.rol === 'admin' && rolDe(ID.martin)?.rol === 'admin'
      && rolDe(ID.luis)?.dias_vacaciones === antesLuis?.dias_vacaciones && despues.length === 12,
    `Luis ${rolDe(ID.luis)?.rol}, José ${rolDe(ID.jose)?.rol}, Valeria ${rolDe(ID.valeria)?.rol}, Martín ${rolDe(ID.martin)?.rol}; ${despues?.length} fichas`)

  // ===================================================================
  grupo('6. Separación de funciones entre los dos administradores')
  const bonos = filasDe(await leer(T.valeria, 'bonos?select=id,estado,empleado_id,calculado_por,revisado_por,aprobado_por,pago_referencia&order=id')) ?? []
  const enRevision = bonos.find((b) => b.estado === 'En revisión' && (b.calculado_por === ID.valeria || b.revisado_por === ID.valeria)
    && b.calculado_por !== ID.martin && b.revisado_por !== ID.martin && b.empleado_id !== ID.martin && b.empleado_id !== ID.valeria)
  const aprobado = bonos.find((b) => b.estado === 'Aprobado' && b.empleado_id !== ID.valeria && b.empleado_id !== ID.martin)
  if (!enRevision) aviso('No hay un bono «En revisión» calculado por Valeria: ¿se ejecutó ya la prueba sin restaurar? Ejecuta 2_restaurar.sql y repite.')
  else {
    const v = await rpc(T.valeria, 'avanzar_bono', { p_id: enRevision.id, p_accion: 'aprobar' })
    comprobar('6.1', 'Valeria no aprueba un bono que ella calculó y revisó', !v.ok && /distinta/i.test(v.texto), mensaje(v))
    const [a, b] = await Promise.all([
      rpc(T.martin, 'avanzar_bono', { p_id: enRevision.id, p_accion: 'aprobar' }),
      rpc(T.martin, 'avanzar_bono', { p_id: enRevision.id, p_accion: 'aprobar' }),
    ])
    const exitos = [a, b].filter((x) => x.ok).length
    const otro = [a, b].find((x) => !x.ok)
    comprobar('6.2', 'Martín (otra persona de RR. HH.) sí lo aprueba', exitos >= 1)
    comprobar('6.3', 'Dos aprobaciones simultáneas del mismo bono: solo una cuenta', exitos === 1 && /no admite esa acción/i.test(otro?.texto ?? ''), otro ? mensaje(otro) : 'las dos respondieron OK')
    const fin = filasDe(await leer(T.valeria, `bonos?select=estado,aprobado_por&id=eq.${enRevision.id}`))?.[0]
    comprobar('6.4', 'El bono queda aprobado por Martín', fin?.estado === 'Aprobado' && fin?.aprobado_por === ID.martin, fin ? `${fin.estado}` : '')
  }

  // ===================================================================
  grupo('7. Concurrencia y prevención de operaciones duplicadas')
  const saldo = async () => filasDe(await leer(T.luis, `empleados?select=dias_vacaciones&id=eq.${ID.luis}`))?.[0]?.dias_vacaciones
  const saldoAntes = await saldo()
  // Un lunes dentro de unas 10 semanas (si es feriado, se prueba el siguiente).
  const base = hoyCaracas()
  base.setDate(base.getDate() + 70)
  base.setDate(base.getDate() + ((8 - (base.getDay() || 7)) % 7))
  let solicitud = null
  for (let intento = 0; intento < 4 && !solicitud; intento++) {
    const dia = isoFecha(base)
    const args = { p_tipo: 'Vacaciones', p_desde: dia, p_hasta: dia, p_motivo: `Prueba real de concurrencia ${marca} (dato ficticio).` }
    const [a, b] = await Promise.all([rpc(T.luis, 'crear_solicitud', args), rpc(T.luis, 'crear_solicitud', args)])
    if (!a.ok && !b.ok && [a, b].every((x) => /día hábil/i.test(x.texto))) {
      base.setDate(base.getDate() + 7)
      continue
    }
    const exitos = [a, b].filter((x) => x.ok)
    const otro = [a, b].find((x) => !x.ok)
    comprobar('7.1', 'Dos envíos simultáneos de la misma solicitud: solo se crea una', exitos.length === 1 && /Ya tienes una solicitud|saldo/i.test(otro?.texto ?? ''), otro ? mensaje(otro) : `${exitos.length} creadas`)
    solicitud = exitos.length ? exitos[0].datos : null
    if (exitos.length > 1) aviso('Se crearon dos solicitudes iguales: la restauración las borrará.')
  }
  if (!solicitud) aviso('No se pudo crear la solicitud de prueba; se omiten 7.2 y 7.3.')
  else {
    const [a, b] = await Promise.all([
      rpc(T.valeria, 'resolver_solicitud', { p_id: solicitud, p_aprobar: true, p_comentario: 'Prueba real A' }),
      rpc(T.martin, 'resolver_solicitud', { p_id: solicitud, p_aprobar: true, p_comentario: 'Prueba real B' }),
    ])
    const exitos = [a, b].filter((x) => x.ok).length
    const otro = [a, b].find((x) => !x.ok)
    comprobar('7.2', 'Valeria y Martín aprueban a la vez: solo una aprobación', exitos === 1 && /ya no está pendiente/i.test(otro?.texto ?? ''), otro ? mensaje(otro) : `${exitos} aprobaciones`)
    const saldoDespues = await saldo()
    comprobar('7.3', 'El saldo de Luis baja una sola vez (1 día)', saldoAntes - saldoDespues === 1, `antes ${saldoAntes}, después ${saldoDespues}`)
  }
  if (!aprobado) aviso('No hay un bono «Aprobado» de otra persona: se omite la prueba de pago doble.')
  else {
    const hoy = isoFecha(hoyCaracas())
    const [a, b] = await Promise.all([
      rpc(T.valeria, 'registrar_pago', { p_id: aprobado.id, p_referencia: `PRUEBA-A-${marca}`, p_fecha: hoy }),
      rpc(T.martin, 'registrar_pago', { p_id: aprobado.id, p_referencia: `PRUEBA-B-${marca}`, p_fecha: hoy }),
    ])
    const exitos = [a, b].filter((x) => x.ok).length
    const otro = [a, b].find((x) => !x.ok)
    comprobar('7.4', 'Dos pagos simultáneos del mismo bono: solo se registra uno', exitos === 1 && /Solo se registra el pago/i.test(otro?.texto ?? ''), otro ? mensaje(otro) : `${exitos} pagos`)
    const fin = filasDe(await leer(T.valeria, `bonos?select=estado,pago_referencia&id=eq.${aprobado.id}`))?.[0]
    comprobar('7.5', 'El bono queda con un único pago registrado', fin?.estado === 'Pago registrado' && /^PRUEBA-[AB]-/.test(fin?.pago_referencia ?? ''), fin ? `${fin.estado}` : '')
    const otraVez = await rpc(T.valeria, 'registrar_pago', { p_id: aprobado.id, p_referencia: `PRUEBA-C-${marca}`, p_fecha: hoy })
    comprobar('7.6', 'Un tercer intento de pago también se rechaza', !otraVez.ok, mensaje(otraVez))
  }

  // ===================================================================
  grupo('8. Storage privado, límites de archivos y enlaces firmados')
  const bucket = 'soportes-permisos'
  const ruta = `${ID.luis}/prueba-real-${marca}.pdf`
  const pdf = Buffer.from(`%PDF-1.4\n% Archivo ficticio de prueba de Portal360 ${marca}\n%%EOF\n`)
  const subir = (token, r, cuerpo, tipo, extra = {}) => pedir(`/storage/v1/object/${bucket}/${r}`, { token, metodo: 'POST', binario: cuerpo, cabeceras: { 'Content-Type': tipo, ...extra } })
  const firmar = (token, r) => pedir(`/storage/v1/object/sign/${bucket}/${r}`, { token, metodo: 'POST', cuerpo: { expiresIn: 60 } })

  const s1 = await subir(T.luis, ruta, pdf, 'application/pdf')
  comprobar('8.1', 'Luis sube un PDF pequeño a su carpeta privada', s1.ok, s1.ok ? 'HTTP 200' : mensaje(s1))
  const s2 = await subir(T.luis, `${ID.jose}/prueba-real-${marca}.pdf`, pdf, 'application/pdf')
  comprobar('8.2', 'Luis no sube archivos a la carpeta de otra persona', !s2.ok, mensaje(s2))
  const s3 = await subir(T.luis, `${ID.luis}/prueba-grande-${marca}.pdf`, Buffer.alloc(6 * 1024 * 1024, 32), 'application/pdf')
  comprobar('8.3', 'Un archivo de más de 5 MB se rechaza', !s3.ok, mensaje(s3))
  const s4 = await subir(T.luis, `${ID.luis}/prueba-${marca}.txt`, Buffer.from('texto'), 'text/plain')
  comprobar('8.4', 'Un tipo no permitido (.txt) se rechaza', !s4.ok, mensaje(s4))
  const s5 = await subir(T.luis, `${ID.luis}/prueba-${marca}.exe`, Buffer.from('MZ'), 'application/x-msdownload')
  comprobar('8.5', 'Un ejecutable (.exe) se rechaza', !s5.ok, mensaje(s5))
  const s6 = await subir(T.luis, ruta, Buffer.from('%PDF-1.4\n% reemplazo\n%%EOF\n'), 'application/pdf', { 'x-upsert': 'true' })
  comprobar('8.6', 'Luis no reemplaza un archivo ya cargado', !s6.ok, mensaje(s6))
  const s7 = await firmar(T.jose, ruta)
  comprobar('8.7', 'José (supervisor) no obtiene enlace del soporte de Luis', !s7.ok || !s7.datos?.signedURL, mensaje(s7))
  const lista = await pedir(`/storage/v1/object/list/${bucket}`, { token: T.jose, metodo: 'POST', cuerpo: { prefix: ID.luis, limit: 100 } })
  comprobar('8.8', 'José no ve el listado de archivos de Luis', sinDatos(lista), lista.ok ? `${lista.datos.length} archivos` : mensaje(lista))
  const s9 = await firmar(T.luis, ruta)
  let descarga = null
  if (s9.ok && s9.datos?.signedURL) descarga = await fetch(`${URL_BASE}/storage/v1${s9.datos.signedURL}`).then(async (r) => ({ ok: r.ok, cuerpo: Buffer.from(await r.arrayBuffer()) })).catch(() => null)
  comprobar('8.9', 'Luis obtiene un enlace firmado temporal de su archivo y lo descarga', !!descarga?.ok && descarga.cuerpo.equals(pdf), s9.ok ? 'enlace de 60 s' : mensaje(s9))
  const s10 = await firmar(T.valeria, ruta)
  comprobar('8.10', 'RR. HH. obtiene un enlace firmado para validar el soporte', s10.ok && !!s10.datos?.signedURL, s10.ok ? 'enlace de 60 s' : mensaje(s10))
  const s11 = await pedir(`/storage/v1/object/public/${bucket}/${ruta}`)
  comprobar('8.11', 'El archivo no tiene enlace público', !s11.ok, mensaje(s11))
  const s12 = await pedir(`/storage/v1/object/${bucket}/${ruta}`, { token: T.luis, metodo: 'DELETE' })
  const sigue = await firmar(T.valeria, ruta)
  comprobar('8.12', 'Luis no borra el archivo (forma parte del historial)', sigue.ok && !!sigue.datos?.signedURL, `borrado: ${mensaje(s12)}`)
  if (s9.ok && s9.datos?.signedURL) {
    const manipulada = s9.datos.signedURL.replace(/token=([^&]{10})/, 'token=XXXXXXXXXX')
    const r = await fetch(`${URL_BASE}/storage/v1${manipulada}`).catch(() => null)
    comprobar('8.13', 'Un enlace firmado alterado no funciona', !!r && !r.ok, r ? `HTTP ${r.status}` : 'sin respuesta')
  }

  // ===================================================================
  grupo('9. Ausencia de acceso anónimo a información privada')
  const tablasPrivadas = ['empleados', 'solicitudes', 'soportes', 'salarios_mensuales', 'compensacion_condiciones', 'estimaciones_vacacionales',
    'bonos', 'ajustes_pago', 'evaluaciones', 'evaluacion_contenido', 'historial_eventos', 'auditoria', 'configuracion']
  let n = 1
  for (const t of tablasPrivadas) {
    const r = await leer(null, `${t}?select=*&limit=1`)
    comprobar(`9.${n++}`, `Sin sesión no se lee «${t}»`, sinDatos(r), mensaje(r))
  }
  for (const [f, args] of [['directorio', {}], ['resolver_solicitud', { p_id: '00000000-0000-4000-8000-000000000000', p_aprobar: true }], ['bonos_equipo', {}]]) {
    const r = await rpc(null, f, args)
    comprobar(`9.${n++}`, `Sin sesión no se ejecuta «${f}»`, !r.ok, mensaje(r))
  }
  const anonFirma = await firmar(null, ruta)
  comprobar(`9.${n++}`, 'Sin sesión no se obtiene enlace de ningún archivo', !anonFirma.ok || !anonFirma.datos?.signedURL, mensaje(anonFirma))
  const anonSube = await subir(null, `${ID.luis}/anonimo-${marca}.pdf`, pdf, 'application/pdf')
  comprobar(`9.${n++}`, 'Sin sesión no se sube ningún archivo', !anonSube.ok, mensaje(anonSube))
  const anonLista = await pedir(`/storage/v1/object/list/${bucket}`, { metodo: 'POST', cuerpo: { prefix: ID.luis, limit: 100 } })
  comprobar(`9.${n++}`, 'Sin sesión no se listan archivos', sinDatos(anonLista), anonLista.ok ? `${anonLista.datos.length} archivos` : mensaje(anonLista))

  // ===================================================================
  const total = resultados.filter((r) => r.ok !== null)
  const fallos = total.filter((r) => !r.ok)
  const resumen = [
    '',
    `Resultado: ${total.length - fallos.length} de ${total.length} comprobaciones OK${fallos.length ? `, ${fallos.length} con FALLA` : ''}.`,
    fallos.length ? 'Comprobaciones con FALLA:\n' + fallos.map((f) => `  ${f.linea}`).join('\n') : '',
    '',
    'Siguiente paso: ejecuta supabase/remoto/2_restaurar.sql en el SQL Editor para devolver los datos de demostración',
    `a su estado anterior y borra desde Storage el archivo ${bucket}/${ruta}.`,
  ].join('\n')
  console.log(resumen)

  const carpeta = new URL('../../respaldos/pruebas-reales/', import.meta.url)
  mkdirSync(carpeta, { recursive: true })
  const archivo = new URL(`resultado-${marca}.txt`, carpeta)
  const encabezado = `Portal360 · pruebas reales contra Supabase · ${new Date().toLocaleString('es-VE', { timeZone: 'America/Caracas' })} (hora de Caracas)\n`
  let actual = ''
  const texto = resultados.map((r) => {
    const cab = r.grupo !== actual ? `\n== ${(actual = r.grupo)} ==\n` : ''
    return cab + r.linea
  }).join('\n')
  writeFileSync(archivo, encabezado + texto + '\n' + resumen + '\n')
  console.log(`\nInforme guardado en ${decodeURIComponent(archivo.pathname)} (sin contraseñas ni tokens; no se sube a GitHub).`)
}

main().catch((e) => salir(`Error inesperado: ${e.message}`))
