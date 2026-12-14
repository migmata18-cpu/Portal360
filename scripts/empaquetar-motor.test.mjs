// @vitest-environment node
// El archivo de la Edge Function motor-calculo se genera desde src/: esta prueba falla si quedó desactualizado
// (solución: npm run motor) o si el paquete incluye algo que no debe ir al servidor.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DESTINO, empaquetar } from './empaquetar-motor.mjs'

describe('motor.generado.js', () => {
  it('está al día con el código fuente', async () => {
    expect(readFileSync(DESTINO, 'utf8'), 'Ejecuta «npm run motor» para regenerarlo.').toBe(await empaquetar())
  }, 60_000)

  it('no incluye código del navegador ni claves', () => {
    const codigo = readFileSync(DESTINO, 'utf8')
    for (const prohibido of ['localStorage', 'sessionStorage', 'document.', 'import.meta.env', 'sb_secret_', 'service_role'])
      expect(codigo, prohibido).not.toContain(prohibido)
  })
})
