// Empaqueta src/servidor/empaquetado.ts (motor + reglas de src/dominio + lectura de Supabase) en un solo
// archivo JavaScript para la Edge Function «motor-calculo». Uso: npm run motor
// La prueba scripts/empaquetar-motor.test.mjs comprueba que el archivo publicado está al día.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'

export const DESTINO = fileURLToPath(new URL('../supabase/functions/motor-calculo/motor.generado.js', import.meta.url))

export async function empaquetar() {
  const paquete = await rolldown({
    input: fileURLToPath(new URL('../src/servidor/empaquetado.ts', import.meta.url)),
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    // Solo se usan tipos de supabase-js: el cliente lo crea index.ts.
    external: [/^@supabase\//],
    platform: 'neutral',
    treeshake: true,
  })
  const { output } = await paquete.generate({ format: 'esm', minify: false, comments: false })
  await paquete.close()
  return `// ARCHIVO GENERADO por «npm run motor» a partir de src/servidor y src/dominio. No editar a mano.\n${output[0].code}`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(DESTINO, await empaquetar())
  console.log('motor.generado.js actualizado.')
}
