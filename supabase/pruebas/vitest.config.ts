// Pruebas de la base de datos (npm run test:sql). Separadas de `npm test` porque cargan PostgreSQL completo.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // La integración de la fase 5 usa el repositorio real de la aplicación (src/), que importa con «@/».
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
  test: { include: ['supabase/pruebas/*.prueba.ts'], testTimeout: 60_000, hookTimeout: 120_000 },
})
