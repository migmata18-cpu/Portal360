// Pruebas de la base de datos (npm run test:sql). Separadas de `npm test` porque cargan PostgreSQL completo.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['supabase/pruebas/*.prueba.ts'], testTimeout: 60_000, hookTimeout: 120_000 },
})
