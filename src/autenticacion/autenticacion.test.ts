import { describe, expect, test } from 'vitest'
import { destinoSeguro, problemaClave } from './destino'
import { esClavePrivada, leerEntorno } from './entorno'

const jwt = (carga: object) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify(carga)).replace(/=+$/, '')}.firma`
const BUENO = { VITE_PORTAL360_MODO: 'autenticado', VITE_SUPABASE_URL: 'https://abcdefgh.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc123' }

describe('entorno: separación entre demostración y modo autenticado', () => {
  test('sin pedir el modo autenticado siempre es demostración, aunque haya URL y clave', () => {
    expect(leerEntorno({})).toMatchObject({ modo: 'demo', url: '', clave: '' })
    expect(leerEntorno({ ...BUENO, VITE_PORTAL360_MODO: '' })).toMatchObject({ modo: 'demo', url: '', clave: '' })
    expect(leerEntorno({ ...BUENO, VITE_PORTAL360_MODO: 'demo' }).modo).toBe('demo')
  })
  test('modo autenticado con configuración válida', () => {
    expect(leerEntorno(BUENO)).toEqual({ modo: 'autenticado', url: 'https://abcdefgh.supabase.co', clave: 'sb_publishable_abc123', problema: null })
    expect(leerEntorno({ ...BUENO, VITE_SUPABASE_PUBLISHABLE_KEY: jwt({ role: 'anon' }) }).problema).toBeNull()
  })
  test('rechaza claves secretas o service_role y no expone la clave', () => {
    for (const clave of ['sb_secret_abc', jwt({ role: 'service_role' })]) {
      const e = leerEntorno({ ...BUENO, VITE_SUPABASE_PUBLISHABLE_KEY: clave })
      expect(e.problema).toMatch(/SECRETA/)
      expect(e.clave).toBe('')
      expect(esClavePrivada(clave)).toBe(true)
    }
    expect(esClavePrivada('sb_publishable_x')).toBe(false)
  })
  test('rechaza URLs que no son de Supabase', () => {
    for (const url of ['http://abcdefgh.supabase.co', 'https://malicioso.example', 'https://x.supabase.co/rest/v1', 'texto']) {
      expect(leerEntorno({ ...BUENO, VITE_SUPABASE_URL: url }).problema).toMatch(/VITE_SUPABASE_URL/)
    }
    expect(leerEntorno({ ...BUENO, VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }).problema).toBeNull()
    expect(leerEntorno({ ...BUENO, VITE_SUPABASE_URL: '' }).problema).toMatch(/Faltan/)
  })
})

describe('destinoSeguro: sin redirecciones a otros dominios ni a portales ajenos', () => {
  test('acepta rutas internas del propio rol', () => {
    expect(destinoSeguro('/portal/solicitudes', 'trabajador')).toBe('/portal/solicitudes')
    expect(destinoSeguro('/equipo/calendario', 'supervisor')).toBe('/equipo/calendario')
    expect(destinoSeguro('/rrhh/empleados?x=1', 'admin')).toBe('/rrhh/empleados')
  })
  test('rechaza dominios externos, trucos de ruta y portales de otro rol', () => {
    for (const v of ['https://malicioso.example', '//malicioso.example', '/\\malicioso.example', 'javascript:alert(1)', '/rrhh', '/rrhh/empleados', '/equipo', '/portalx', '', null, 42]) {
      expect(destinoSeguro(v, 'trabajador')).toBe('/portal')
    }
    expect(destinoSeguro('/rrhh', 'supervisor')).toBe('/portal')
    expect(destinoSeguro('https://malicioso.example/rrhh', 'admin')).toBe('/rrhh')
  })
})

describe('contraseña nueva', () => {
  test('exige longitud, letras y números, y confirmación', () => {
    expect(problemaClave('corta1', 'corta1')).toMatch(/10/)
    expect(problemaClave('solamenteletras', 'solamenteletras')).toMatch(/letras y números/)
    expect(problemaClave('Portal360seguro', 'Portal360segurO')).toMatch(/no coinciden/)
    expect(problemaClave('Portal360seguro', 'Portal360seguro')).toBeNull()
  })
})
