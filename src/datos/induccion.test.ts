import { describe, expect, it } from 'vitest'
import { crearRuta, limiteEtapa, resumenRuta } from '@/dominio/induccion'
import { configSinFeriados, lunes } from '@/pruebas'
import type { Datos } from '@/tipos'
import { desdeHoy, hoy } from '@/utilidades/fechas'
import { crearDatosDemo } from './demo'
import type { Repositorio } from './repositorio'
import { crearRepositorioDemo } from './repositorioDemo'

const repo = (cambiar?: (d: Datos) => void) => {
  const d = { ...crearDatosDemo(), configuracion: configSinFeriados() }
  cambiar?.(d)
  return crearRepositorioDemo(d)
}
const pdf = { nombre: 'evidencia.pdf', tamano: 2048, tipo: 'application/pdf' }
const entrega = { nota: '', archivo: pdf }
const ruta = async (r: Repositorio, usuario: string, id: string) => (await r.cargar(usuario)).inducciones.find((x) => x.id === id)!
const tarea = async (r: Repositorio, usuario: string, rutaId: string, tareaId: string) =>
  (await ruta(r, usuario, rutaId)).etapas.flatMap((e) => e.tareas).find((t) => t.id === tareaId)!

/** Entrega y valida todo lo que falte, con la conformidad del supervisor cuando se exige. */
async function completarTodo(r: Repositorio, rutaId: string, empleadoId: string, supervisorId: string | null) {
  for (const e of (await ruta(r, 'e1', rutaId)).etapas) {
    for (const t of e.tareas) {
      if (t.estado === 'Validada') continue
      if (t.estado !== 'Realizada') await r.entregarTarea(empleadoId, rutaId, t.id, entrega)
      if (e.revisor === 'Supervisor y RR. HH.' && supervisorId && supervisorId !== 'e1' && !t.observaciones.some((o) => o.conformidad))
        await r.observarTarea(supervisorId, rutaId, t.id, { texto: 'Cumplida según lo acordado.', conformidad: true, archivo: null })
      await r.revisarTarea('e1', rutaId, t.id, true, '')
    }
  }
}

describe('inducción: primera validación (trabajador)', () => {
  it('solo la persona en inducción marca sus tareas, con la evidencia exigida', async () => {
    const r = repo()
    await expect(r.entregarTarea('e6', 'r-e2', 'evaluacion-1', entrega)).rejects.toThrow(/Solo la persona/)
    await expect(r.entregarTarea('e1', 'r-e2', 'evaluacion-1', entrega)).rejects.toThrow(/Solo la persona/)
    await expect(r.entregarTarea('e2', 'r-e2', 'evaluacion-1', { nota: '', archivo: null })).rejects.toThrow(/Adjunta la evidencia/)
    await expect(r.entregarTarea('e2', 'r-e2', 'evaluacion-1', { nota: '', archivo: { ...pdf, tipo: 'text/plain' } })).rejects.toThrow(/Formato/)
    await expect(r.entregarTarea('e2', 'r-e2', 'bienvenida-1', entrega)).rejects.toThrow(/ya fue entregada/)
    await r.entregarTarea('e2', 'r-e2', 'evaluacion-1', { nota: ' Hecho ', archivo: pdf })
    expect(await tarea(r, 'e2', 'r-e2', 'evaluacion-1')).toMatchObject({ estado: 'Realizada', nota: 'Hecho', archivo: pdf })
  })

  it('marcar no aumenta el progreso; validar sí', async () => {
    const r = repo()
    const antes = resumenRuta(await ruta(r, 'e2', 'r-e2'), hoy()).progreso
    await r.entregarTarea('e2', 'r-e2', 'evaluacion-1', entrega)
    expect(resumenRuta(await ruta(r, 'e2', 'r-e2'), hoy()).progreso).toBe(antes)
    await r.revisarTarea('e1', 'r-e2', 'evaluacion-1', true, '')
    expect(resumenRuta(await ruta(r, 'e2', 'r-e2'), hoy()).progreso).toBeGreaterThan(antes)
  })

  it('no permite entregar antes del inicio', async () => {
    const r = repo()
    await r.asignarInduccion('e1', { empleadoId: 'e4', plantillaId: 'p-general', inicio: desdeHoy(5) })
    const nueva = (await r.cargar('e4')).inducciones[0]
    await expect(r.entregarTarea('e4', nueva.id, 'bienvenida-1', entrega)).rejects.toThrow(/aún no ha comenzado/)
  })
})

describe('inducción: segunda validación (RR. HH.)', () => {
  it('solo RR. HH. valida; ni el trabajador ni el supervisor', async () => {
    const r = repo()
    await expect(r.revisarTarea('e2', 'r-e2', 'bienvenida-2', true, '')).rejects.toThrow(/exclusiva de Recursos Humanos/)
    await expect(r.revisarTarea('e6', 'r-e2', 'bienvenida-2', true, '')).rejects.toThrow(/exclusiva de Recursos Humanos/)
    await expect(r.revisarTarea('e1', 'r-e2', 'evaluacion-1', true, '')).rejects.toThrow(/no está pendiente/)
  })

  it('RR. HH. no valida su propia inducción', async () => {
    const r = repo((d) => { d.inducciones.push({ ...crearRuta('r-e1', d.plantillas[0], 'e1', hoy()) }) })
    await r.entregarTarea('e1', 'r-e1', 'bienvenida-1', entrega)
    await expect(r.revisarTarea('e1', 'r-e1', 'bienvenida-1', true, '')).rejects.toThrow(/propias tareas/)
    await expect(r.asignarInduccion('e1', { empleadoId: 'e1', plantillaId: 'p-general', inicio: hoy() })).rejects.toThrow(/propia inducción/)
  })

  it('rechazar exige observación, suma una corrección y permite volver a entregar', async () => {
    const r = repo()
    await r.entregarTarea('e2', 'r-e2', 'evaluacion-1', entrega)
    await expect(r.revisarTarea('e1', 'r-e2', 'evaluacion-1', false, '')).rejects.toThrow(/corregir/)
    await r.revisarTarea('e1', 'r-e2', 'evaluacion-1', false, 'Falta la firma.')
    expect(await tarea(r, 'e2', 'r-e2', 'evaluacion-1')).toMatchObject({ estado: 'Corrección', correcciones: 1, observacion: 'Falta la firma.' })
    await r.entregarTarea('e2', 'r-e2', 'evaluacion-1', entrega)
    await r.revisarTarea('e1', 'r-e2', 'evaluacion-1', true, '')
    expect(await tarea(r, 'e2', 'r-e2', 'evaluacion-1')).toMatchObject({ estado: 'Validada', validadaPor: 'e1', correcciones: 1 })
    const acciones = (await ruta(r, 'e1', 'r-e2')).historial.map((h) => h.accion)
    expect(acciones.slice(-4)).toEqual(['Tarea marcada como realizada', 'Corrección solicitada', 'Tarea entregada de nuevo', 'Tarea validada'])
  })

  it('exige la conformidad del supervisor donde corresponde, y solo el supervisor directo la da', async () => {
    const r = repo()
    await expect(r.revisarTarea('e1', 'r-e2', 'seguridad-2', true, '')).rejects.toThrow(/conformidad del supervisor \(José Paredes\)/)
    await expect(r.observarTarea('e10', 'r-e2', 'seguridad-2', { texto: 'Todo bien', conformidad: true, archivo: null })).rejects.toThrow(/supervisor directo/)
    await expect(r.observarTarea('e6', 'r-e2', 'seguridad-2', { texto: 'ok', conformidad: true, archivo: null })).rejects.toThrow(/5 caracteres/)
    await r.observarTarea('e6', 'r-e2', 'seguridad-2', { texto: 'Recorrido completado.', conformidad: true, archivo: null })
    await r.revisarTarea('e1', 'r-e2', 'seguridad-2', true, '')
    expect((await tarea(r, 'e2', 'r-e2', 'seguridad-2')).estado).toBe('Validada')
  })
})

describe('inducción: privacidad y visibilidad', () => {
  it('el supervisor ve a su equipo sin documentos personales ni justificaciones', async () => {
    const r = repo()
    await r.extenderPlazo('e1', 'r-e2', { dias: 2, atribuible: 'Ausencia protegida', motivo: 'Reposo médico confidencial' })
    const v = await r.cargar('e6')
    expect(v.inducciones.map((x) => x.empleadoId).sort()).toEqual(['e11', 'e2'])
    expect(v.plantillas).toEqual([])
    const luis = v.inducciones.find((x) => x.id === 'r-e2')!
    expect(luis.etapas[1].tareas.every((t) => t.restringida && !t.archivo)).toBe(true)
    expect(luis.etapas[0].tareas[1].archivo).toBeDefined()
    expect(JSON.stringify(luis)).not.toMatch(/confidencial/)
    expect(luis.extensiones[0].dias).toBe(2)
    const propia = (await r.cargar('e2')).inducciones[0]
    expect(propia.etapas[1].tareas[0].archivo).toBeDefined()
    expect(JSON.stringify(propia)).toMatch(/confidencial/)
  })

  it('un trabajador solo ve su ruta y sus reconocimientos', async () => {
    const v = await repo().cargar('e3')
    expect(v.inducciones.map((x) => x.empleadoId)).toEqual(['e3'])
    expect(v.reconocimientos).toEqual([])
    expect((await repo().cargar('e11')).reconocimientos.map((x) => x.tipo).sort()).toEqual(['Campeón de inducción', 'Inducción completada', 'Onboarding Estrella'])
  })
})

describe('inducción: asignación, plantillas y plazos', () => {
  it('asigna solo RR. HH., sin duplicar rutas en curso y con fechas razonables', async () => {
    const r = repo()
    const base = { empleadoId: 'e4', plantillaId: 'p-general', inicio: hoy() }
    await expect(r.asignarInduccion('e6', base)).rejects.toThrow(/Recursos Humanos/)
    await expect(r.asignarInduccion('e1', { ...base, empleadoId: 'e2' })).rejects.toThrow(/ya tiene una inducción en curso/)
    await expect(r.asignarInduccion('e1', { ...base, inicio: desdeHoy(-40) })).rejects.toThrow(/inicio/)
    await expect(r.asignarInduccion('e1', { ...base, empleadoId: 'e9' })).rejects.toThrow(/inactivo/)
    await r.asignarInduccion('e1', base)
    const nueva = (await r.cargar('e4')).inducciones[0]
    expect(nueva).toMatchObject({ plantillaNombre: 'Inducción general', cohorte: hoy().slice(0, 7) })
    expect(nueva.historial[0].accion).toBe('Inducción asignada')
    await expect(r.asignarInduccion('e1', base)).rejects.toThrow(/en curso/)
  })

  it('solo RR. HH. edita plantillas; se validan y no alteran rutas en curso', async () => {
    const r = repo()
    const p = (await r.cargar('e1')).plantillas[0]
    await expect(r.guardarPlantilla('e2', p)).rejects.toThrow(/Recursos Humanos/)
    await expect(r.guardarPlantilla('e1', { ...p, etapas: [] })).rejects.toThrow(/entre 1 y 10 etapas/)
    await r.guardarPlantilla('e1', { ...p, etapas: p.etapas.map((e, i) => (i === 0 ? { ...e, nombre: 'Bienvenida renovada', dia: 2 } : e)) })
    await r.guardarPlantilla('e1', { ...p, id: '', nombre: 'Inducción de Finanzas', departamento: 'Finanzas' })
    const v = await r.cargar('e1')
    expect(v.plantillas.find((x) => x.id === 'p-general')!.etapas[0].nombre).toBe('Bienvenida renovada')
    expect(v.plantillas).toHaveLength(4)
    expect(v.inducciones.find((x) => x.id === 'r-e7')!.etapas[0].nombre).toBe('Bienvenida')
  })

  it('las extensiones son solo de RR. HH., justificadas y quedan en el historial', async () => {
    const r = repo()
    const antes = await ruta(r, 'e1', 'r-e2')
    await expect(r.extenderPlazo('e6', 'r-e2', { dias: 3, atribuible: 'Supervisor', motivo: 'Reunión pospuesta por el supervisor' })).rejects.toThrow(/Recursos Humanos/)
    await expect(r.extenderPlazo('e1', 'r-e2', { dias: 3, atribuible: 'Supervisor', motivo: 'corto' })).rejects.toThrow(/Justifica/)
    await expect(r.extenderPlazo('e1', 'r-e2', { dias: 0, atribuible: 'Supervisor', motivo: 'Reunión pospuesta por el supervisor' })).rejects.toThrow(/1 a 30/)
    await expect(r.extenderPlazo('e1', 'r-e11', { dias: 3, atribuible: 'Otro', motivo: 'Ruta ya cerrada anteriormente' })).rejects.toThrow(/completa/)
    await r.extenderPlazo('e1', 'r-e2', { dias: 3, atribuible: 'Supervisor', motivo: 'Reunión pospuesta por el supervisor' })
    const despues = await ruta(r, 'e1', 'r-e2')
    expect(limiteEtapa(despues, despues.etapas[2])).toBe(desdeHoy(-9 + 6 + 3))
    expect(limiteEtapa(antes, antes.etapas[2])).toBe(desdeHoy(-9 + 6))
    expect(despues.historial.at(-1)).toMatchObject({ actorId: 'e1', accion: 'Plazo extendido 3 días', detalle: 'Supervisor: Reunión pospuesta por el supervisor' })
  })

  it('una ausencia protegida aprobada extiende los plazos automáticamente', async () => {
    const r = repo()
    const desde = lunes(0)
    await r.crearSolicitud('e2', { tipo: 'Permiso médico', desde, hasta: desde, motivo: 'Control médico programado', urgente: false })
    const s = (await r.cargar('e2')).solicitudes.find((x) => x.estado === 'Pendiente' && x.tipo === 'Permiso médico')!
    await r.resolverSolicitud('e1', s.id, true, '')
    const ext = (await ruta(r, 'e1', 'r-e2')).extensiones
    expect(ext).toEqual([expect.objectContaining({ dias: 1, atribuible: 'Ausencia protegida' })])
    // Las vacaciones no son una ausencia protegida.
    await r.crearSolicitud('e2', { tipo: 'Permiso personal', desde: lunes(0, 1), hasta: lunes(0, 1), motivo: 'Trámite personal pendiente', urgente: false })
    const p = (await r.cargar('e2')).solicitudes.find((x) => x.estado === 'Pendiente' && x.tipo === 'Permiso personal')!
    await r.resolverSolicitud('e1', p.id, true, '')
    expect((await ruta(r, 'e1', 'r-e2')).extensiones).toHaveLength(1)
  })

  it('el personaje se elige de la lista y solo para uno mismo', async () => {
    const r = repo()
    await expect(r.guardarAvatar('e2', { color: 9, estilo: 0 })).rejects.toThrow(/lista/)
    await r.guardarAvatar('e2', { color: 3, estilo: 2 })
    expect((await r.cargar('e2')).empleados[0].avatar).toEqual({ color: 3, estilo: 2 })
    expect((await r.cargar('e1')).empleados.find((e) => e.id === 'e3')?.avatar).toBeUndefined()
  })
})

describe('inducción: reconocimientos automáticos', () => {
  it('quien completa a tiempo recibe los tres, una sola vez, en el historial', async () => {
    const r = repo()
    await r.asignarInduccion('e1', { empleadoId: 'e4', plantillaId: 'p-general', inicio: hoy() })
    const id = (await r.cargar('e4')).inducciones[0].id
    await completarTodo(r, id, 'e4', 'e1')
    const propios = (await r.cargar('e4')).reconocimientos
    expect(propios.map((x) => x.tipo).sort()).toEqual(['Campeón de inducción', 'Inducción completada', 'Onboarding Estrella'])
    expect(propios.every((x) => x.bono === 'Pendiente de la fase 2F')).toBe(true)
    expect((await ruta(r, 'e1', id)).historial.filter((h) => h.accion === 'Reconocimiento otorgado')).toHaveLength(3)

    // Otras acciones no duplican, y el Campeón de la cohorte ya tiene dueño.
    await completarTodo(r, 'r-e3', 'e3', 'e10')
    const todos = (await r.cargar('e1')).reconocimientos
    expect(todos.filter((x) => x.empleadoId === 'e4')).toHaveLength(3)
    expect(todos.filter((x) => x.tipo === 'Campeón de inducción' && x.cohorte === hoy().slice(0, 7))).toHaveLength(1)
  })

  it('aplica el máximo de correcciones configurado por RR. HH.', async () => {
    for (const [maximo, esperado] of [[0, false], [1, true]] as const) {
      const r = repo((d) => { d.configuracion.induccion.maxCorrecciones = maximo })
      await r.asignarInduccion('e1', { empleadoId: 'e4', plantillaId: 'p-general', inicio: hoy() })
      const id = (await r.cargar('e4')).inducciones[0].id
      await r.entregarTarea('e4', id, 'bienvenida-1', entrega)
      await r.revisarTarea('e1', id, 'bienvenida-1', false, 'Falta la firma.')
      await completarTodo(r, id, 'e4', 'e1')
      const tipos = (await r.cargar('e4')).reconocimientos.map((x) => x.tipo)
      expect(tipos.includes('Onboarding Estrella')).toBe(esperado)
    }
  })

  it('con entregas fuera de plazo solo registra la inducción completada', async () => {
    const r = repo()
    await completarTodo(r, 'r-e2', 'e2', 'e6')
    expect((await r.cargar('e2')).reconocimientos.map((x) => x.tipo)).toEqual(['Inducción completada'])
  })

  it('RR. HH. puede anular con motivo y no se vuelve a otorgar', async () => {
    const r = repo()
    const [primero] = (await r.cargar('e1')).reconocimientos.filter((x) => x.empleadoId === 'e11')
    await expect(r.anularReconocimiento('e2', primero.id, 'Motivo de la anulación')).rejects.toThrow(/Recursos Humanos/)
    await expect(r.anularReconocimiento('e1', primero.id, 'corto')).rejects.toThrow(/Justifica/)
    await r.anularReconocimiento('e1', primero.id, 'Registrado por error en la carga inicial')
    await expect(r.anularReconocimiento('e1', primero.id, 'Registrado por error en la carga inicial')).rejects.toThrow(/ya fue anulado/)
    await r.entregarTarea('e2', 'r-e2', 'evaluacion-1', entrega)
    await r.revisarTarea('e1', 'r-e2', 'evaluacion-1', true, '')
    expect((await r.cargar('e11')).reconocimientos.filter((x) => x.tipo === primero.tipo)).toHaveLength(1)
  })
})
