// Configuración aparte para generar supabase/07_datos_demo.sql (no forma parte de `npm test`).
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  test: { include: ['scripts/generar-semilla-sql.ts'] },
})
