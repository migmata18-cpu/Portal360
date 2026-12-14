/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

/**
 * Fase 4: ninguna clave privada puede terminar dentro de los archivos publicados.
 * Todo lo que empieza por VITE_ se copia al navegador, así que la compilación se detiene si
 * aparece una clave secreta (sb_secret_…), un JWT que no sea «anon» o un nombre sospechoso.
 */
export function revisarVariables(env: Record<string, string>): string[] {
  const problemas: string[] = []
  for (const [nombre, valor] of Object.entries(env)) {
    if (!nombre.startsWith('VITE_')) continue
    if (/SECRET|SERVICE_ROLE|PASSWORD|CONTRASENA/i.test(nombre)) problemas.push(`${nombre}: las variables VITE_ son públicas; no uses ese nombre.`)
    if (/^sb_secret_/i.test(valor)) problemas.push(`${nombre}: contiene una clave SECRETA de Supabase.`)
    const partes = valor.split('.')
    if (partes.length === 3 && partes[0].startsWith('eyJ')) {
      try {
        const carga = JSON.parse(Buffer.from(partes[1], 'base64url').toString()) as { role?: string }
        if (carga.role && carga.role !== 'anon') problemas.push(`${nombre}: contiene un token con rol «${carga.role}».`)
      } catch { /* no es un JWT */ }
    }
  }
  return problemas
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const problemas = revisarVariables(loadEnv(mode, process.cwd(), 'VITE_'))
  if (problemas.length) throw new Error(`Compilación detenida por seguridad:\n- ${problemas.join('\n- ')}\nRevoca esa clave en Supabase y usa la clave publicable (sb_publishable_…).`)
  return {
    plugins: [react()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    test: {
      // Las pruebas no dependen de las variables del sitio que se compila (Netlify define las
      // VITE_ del modo autenticado en portal360-auth): parten siempre del modo demostración y
      // cada prueba del modo autenticado define sus propias claves ficticias con vi.stubEnv.
      // La revisión de claves secretas de arriba sigue aplicándose a las variables reales.
      env: { VITE_PORTAL360_MODO: '', VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' },
      unstubEnvs: true,
      setupFiles: ['./src/pruebas-aislamiento.ts'],
    },
  }
})
