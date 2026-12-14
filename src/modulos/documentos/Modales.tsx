import { FileUp } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, ErrorFormulario } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { configDe } from '@/dominio/configuracion'
import { fechaLimite, validarArchivo } from '@/dominio/documentos'
import type { AccionRevision, Archivo, Solicitud, Soporte } from '@/tipos'
import { formatear, hoy } from '@/utilidades/fechas'
import { tamanoLegible } from '@/utilidades/texto'
import { VerArchivo } from '@/componentes/VerArchivo'

/** SIMULACIÓN: el archivo no sale del navegador; solo se registran nombre, tipo y tamaño. */
export function CargarSoporte({ solicitud, cerrar }: { solicitud: Solicitud; cerrar: () => void }) {
  const { cargarSoporte, avisar, configuracion } = useSesion()
  const [archivo, setArchivo] = useState<Archivo | null>(null)
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const limite = fechaLimite(solicitud, configuracion)

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const problema = archivo ? validarArchivo(archivo) : 'Selecciona un archivo.'
    setFalta(problema ?? '')
    if (problema || !archivo) return
    if (await enviar(() => cargarSoporte(solicitud.id, archivo))) { avisar('Soporte enviado a Recursos Humanos.'); cerrar() }
  }

  return (
    <Modal titulo="Cargar soporte" cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p>{solicitud.tipo}: <strong>{configDe(solicitud.tipo, configuracion)?.documento}</strong>.</p>
        {limite && <p className={hoy() > limite ? 'alerta' : 'nota'}>{hoy() > limite ? `El plazo venció el ${formatear(limite)}. Aún puedes enviarlo; quedará marcado como fuera de plazo.` : `Plazo: hasta el ${formatear(limite)}.`}</p>}
        <Campo etiqueta="Archivo (PDF, JPG o PNG, máximo 5 MB)" error={falta}>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => { const f = e.target.files?.[0]; setArchivo(f ? { nombre: f.name, tamano: f.size, tipo: f.type, contenido: f } : null) }} />
        </Campo>
        {archivo && <p className="suave"><FileUp size={16} aria-hidden /> {archivo.nombre}, {tamanoLegible(archivo.tamano)}</p>}
        <p className="nota secundaria">Demostración: el archivo no se sube a ningún servidor; solo se registra su nombre. El almacenamiento privado llegará con Supabase.</p>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className="boton" disabled={enviando}>Enviar soporte</button></div>
      </form>
    </Modal>
  )
}

export function RevisarSoporte({ soporte, accion, cerrar }: { soporte: Soporte; accion: AccionRevision; cerrar: () => void }) {
  const { revisarSoporte, avisar } = useSesion()
  const [observacion, setObservacion] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()
  const titulo = { iniciar: 'Iniciar revisión', validar: 'Validar soporte', rechazar: 'Rechazar soporte' }[accion]

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (accion === 'rechazar' && observacion.trim().length < 5) return setFalta('Explica qué debe corregir la persona.')
    setFalta('')
    if (await enviar(() => revisarSoporte(soporte.id, accion, observacion))) {
      avisar({ iniciar: 'Revisión iniciada.', validar: 'Soporte validado.', rechazar: 'Soporte rechazado.' }[accion])
      cerrar()
    }
  }

  return (
    <Modal titulo={titulo} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p>{soporte.archivo.nombre} (versión {soporte.version}, {tamanoLegible(soporte.archivo.tamano)}){soporte.fueraDePlazo ? ', enviado fuera de plazo' : ''}.<VerArchivo archivo={soporte.archivo} /></p>
        {accion !== 'iniciar' && (
          <Campo etiqueta={accion === 'rechazar' ? 'Observación para la persona' : 'Observación (opcional)'} error={falta}>
            <textarea rows={3} maxLength={300} value={observacion} onChange={(e) => setObservacion(e.target.value)} />
          </Campo>)}
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button className={accion === 'rechazar' ? 'boton peligro' : 'boton'} disabled={enviando}>{titulo}</button></div>
      </form>
    </Modal>
  )
}
