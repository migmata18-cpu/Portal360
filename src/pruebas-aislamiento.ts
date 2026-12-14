// Se carga antes de cada archivo de pruebas unitarias (vite.config.ts → test.setupFiles).
// Las pruebas unitarias nunca usan la red: si algo intentara conectarse a Supabase (o a cualquier
// otro servicio), la prueba falla en lugar de hacer una petición real.
function sinRed(que: string) {
  return function () {
    throw new Error(`Las pruebas unitarias no usan la red (${que}). Usa un cliente simulado.`)
  }
}

globalThis.fetch = ((entrada: RequestInfo | URL) =>
  Promise.reject(new Error(`Las pruebas unitarias no usan la red: ${String(entrada instanceof Request ? entrada.url : entrada)}. Usa un cliente simulado.`))) as typeof fetch
globalThis.WebSocket = sinRed('WebSocket') as unknown as typeof WebSocket
globalThis.EventSource = sinRed('EventSource') as unknown as typeof EventSource
