// Cliente de Supabase SIMULADO sobre PGlite, solo para pruebas locales (fase 5).
// Imita lo mínimo de supabase-js que usa Portal360 (from/select/order/range/eq/update/insert, rpc,
// storage y functions) y ejecuta cada petición como la persona indicada, con RLS activa: es lo que
// haría PostgREST con el JWT de la sesión. No hay red ni proyecto real.
import type { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import { identidad, type Quien } from './base'

type Resultado = { data: unknown; error: { message: string; code?: string } | null }
type Invocar = (nombre: string, cuerpo: unknown) => Promise<{ data: unknown; error: unknown }>

/** Relaciones incrustadas que usa la aplicación: cargos(nombre) y departamentos(nombre). */
const RELACIONES: Record<string, string> = { cargos: 'cargo_id', departamentos: 'departamento_id' }

const comillas = (c: string) => `"${c.replace(/"/g, '')}"`

function columnas(texto: string): string {
  return texto.split(/,(?![^(]*\))/).map((t) => t.trim()).map((t) => {
    if (t === '*') return 't.*'
    const m = /^(\w+)\(([^)]*)\)$/.exec(t)
    if (m) {
      const fk = RELACIONES[m[1]]
      if (!fk) throw new Error(`Relación no simulada: ${m[1]}`)
      const sub = m[2].split(',').map((c) => comillas(c.trim())).join(', ')
      return `(select to_jsonb(r) from (select ${sub} from public.${comillas(m[1])} where id = t.${fk}) r) as ${comillas(m[1])}`
    }
    return `t.${comillas(t)}`
  }).join(', ')
}

export interface Registro { tipo: 'from' | 'rpc' | 'storage' | 'funcion'; nombre: string; args?: unknown }

export function clientePglite(db: PGlite, quien: Quien, opciones: { invocar?: Invocar; registro?: Registro[] } = {}): SupabaseClient {
  const registro = opciones.registro ?? []

  /** Ejecuta una instrucción como la persona, en su propia transacción (los cambios se conservan). */
  async function ejecutar(sql: string, params: unknown[] = []): Promise<Resultado> {
    await db.exec('begin')
    try {
      await identidad(db, quien)
      const r = await db.query<{ r: unknown }>(sql, params)
      await db.exec('commit')
      return { data: r.rows.map((x) => x.r), error: null }
    } catch (e) {
      await db.exec('rollback')
      const err = e as { message?: string; code?: string }
      return { data: null, error: { message: err.message ?? String(e), code: err.code } }
    }
  }

  function from(tabla: string) {
    registro.push({ tipo: 'from', nombre: tabla })
    const estado = { modo: 'select' as 'select' | 'update' | 'insert', cols: '*', orden: [] as string[], desde: 0, hasta: 999_999, filtros: [] as [string, unknown][],
      cambios: {} as Record<string, unknown>, devolver: null as string | null, uno: false }
    const ejecutarConsulta = async (): Promise<Resultado> => {
      const params: unknown[] = []
      const p = (v: unknown) => { params.push(v); return `$${params.length}` }
      const donde = estado.filtros.length ? `where ${estado.filtros.map(([c, v]) => `t.${comillas(c)} = ${p(v)}`).join(' and ')}` : ''
      if (estado.modo === 'select') {
        const orden = estado.orden.length ? `order by ${estado.orden.map((c) => `t.${comillas(c)}`).join(', ')}` : ''
        const r = await ejecutar(`select to_jsonb(x) as r from (select ${columnas(estado.cols)} from public.${comillas(tabla)} t ${donde} ${orden}
          limit ${estado.hasta - estado.desde + 1} offset ${estado.desde}) x`, params)
        return estado.uno && !r.error ? { data: (r.data as unknown[])[0] ?? null, error: null } : r
      }
      if (estado.modo === 'update') {
        const sets = Object.entries(estado.cambios).map(([c, v]) => `${comillas(c)} = ${p(v)}`).join(', ')
        return ejecutar(`update public.${comillas(tabla)} t set ${sets} ${donde} returning to_jsonb(t) as r`, params)
      }
      const claves = Object.keys(estado.cambios)
      // insert() sin select(): PostgREST no pide la fila de vuelta (return=minimal), así que solo cuenta la política INSERT.
      const r = await ejecutar(`insert into public.${comillas(tabla)} (${claves.map(comillas).join(', ')}) values (${claves.map((c) => p(estado.cambios[c])).join(', ')})`, params)
      return r.error ? r : { data: null, error: null }
    }
    const constructor = {
      select(cols = '*') { if (estado.modo === 'select') estado.cols = cols; else estado.devolver = cols; return constructor },
      order(c: string) { estado.orden.push(c); return constructor },
      range(a: number, b: number) { estado.desde = a; estado.hasta = b; return constructor },
      eq(c: string, v: unknown) { estado.filtros.push([c, v]); return constructor },
      maybeSingle() { estado.uno = true; return constructor },
      update(cambios: Record<string, unknown>) { estado.modo = 'update'; estado.cambios = cambios; return constructor },
      insert(fila: Record<string, unknown>) { estado.modo = 'insert'; estado.cambios = fila; return constructor },
      then<A, B>(ok: (r: Resultado) => A, mal?: (e: unknown) => B) { return ejecutarConsulta().then(ok, mal) },
    }
    return constructor
  }

  const firmas = new Map<string, { nombres: string[]; tipos: string[]; conjunto: boolean; vacio: boolean }>()
  async function firma(nombre: string) {
    if (!firmas.has(nombre)) {
      const r = await db.query<{ nombres: string[] | null; tipos: string[] | null; conjunto: boolean; vacio: boolean }>(`
        select p.proargnames as nombres, array(select format_type(t, null) from unnest(p.proargtypes) t) as tipos, p.proretset as conjunto,
               p.prorettype = 'void'::regtype as vacio
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`, [nombre])
      if (r.rows.length !== 1) throw new Error(`La función public.${nombre} no existe (o tiene varias versiones).`)
      const f = r.rows[0]
      firmas.set(nombre, { nombres: f.nombres ?? [], tipos: f.tipos ?? [], conjunto: f.conjunto, vacio: f.vacio })
    }
    return firmas.get(nombre)!
  }

  async function rpc(nombre: string, args: Record<string, unknown> = {}): Promise<Resultado> {
    registro.push({ tipo: 'rpc', nombre, args })
    let f
    try { f = await firma(nombre) } catch (e) { return { data: null, error: { message: (e as Error).message, code: 'PGRST202' } } }
    const desconocidos = Object.keys(args).filter((k) => !f.nombres.includes(k))
    if (desconocidos.length) return { data: null, error: { message: `Parámetros desconocidos en ${nombre}: ${desconocidos.join(', ')}`, code: 'PGRST202' } }
    const params: unknown[] = []
    const argumentos = Object.entries(args).map(([k, v]) => {
      params.push(JSON.stringify(v ?? null))
      const tipo = f.tipos[f.nombres.indexOf(k)]
      const $ = `$${params.length}::jsonb`
      if (tipo === 'jsonb') return `${k} => ${$}`
      if (tipo.endsWith('[]')) return `${k} => (select array_agg(x)::${tipo} from jsonb_array_elements_text(${$}) x)`
      return `${k} => (${$} #>> '{}')::${tipo}`
    }).join(', ')
    const llamada = `public.${nombre}(${argumentos})`
    if (f.conjunto) return ejecutar(`select to_jsonb(r) as r from ${llamada} r`, params)
    if (f.vacio) { const r = await ejecutar(`select ${llamada}`, params); return r.error ? r : { data: null, error: null } }
    const r = await ejecutar(`select to_jsonb(${llamada}) as r`, params)
    return r.error ? r : { data: (r.data as unknown[])[0] ?? null, error: null }
  }

  const storage = {
    from(bucket: string) {
      return {
        async upload(ruta: string, contenido: Blob, o: { contentType?: string } = {}) {
          registro.push({ tipo: 'storage', nombre: `subir:${bucket}`, args: ruta })
          if (contenido.size > 5_242_880) return { data: null, error: { message: 'El archivo supera 5 MB' } }
          // Como Storage: subir exige solo la política INSERT (sin RETURNING, que pediría también SELECT).
          const r = await ejecutar(`insert into storage.objects (bucket_id, name, metadata) values ($1, $2, jsonb_build_object('mimetype', $3::text, 'size', $4::int))`,
            [bucket, ruta, o.contentType ?? '', contenido.size])
          return r.error ? { data: null, error: r.error } : { data: { path: ruta }, error: null }
        },
        async createSignedUrl(ruta: string, segundos: number) {
          registro.push({ tipo: 'storage', nombre: `enlace:${bucket}`, args: ruta })
          const r = await ejecutar(`select to_jsonb(name) as r from storage.objects where bucket_id = $1 and name = $2`, [bucket, ruta])
          if (r.error || !(r.data as unknown[]).length) return { data: null, error: { message: 'Object not found' } }
          return { data: { signedUrl: `https://proyectoficticio0000.supabase.co/storage/v1/object/sign/${bucket}/${ruta}?token=ficticio&expira=${segundos}` }, error: null }
        },
      }
    },
  }

  const functions = {
    async invoke(nombre: string, o: { body: unknown }) {
      registro.push({ tipo: 'funcion', nombre, args: o.body })
      if (!opciones.invocar) return { data: null, error: new Error('Edge Function no simulada') }
      return opciones.invocar(nombre, o.body)
    },
  }

  return { from, rpc, storage, functions } as unknown as SupabaseClient
}
