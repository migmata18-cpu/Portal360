import { useState, type FormEvent } from 'react'
import { Campo, ErrorFormulario } from '@/componentes/Basicos'
import { Modal } from '@/componentes/Modal'
import { useSesion } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { diasHabiles } from '@/dominio/calendario'
import type { Solicitud } from '@/tipos'
import { textoDias } from '@/utilidades/fechas'

export function Resolver({ solicitud, nombre, aprobar, cerrar }: { solicitud: Solicitud; nombre: string; aprobar: boolean; cerrar: () => void }) {
  const { resolverSolicitud, avisar, configuracion } = useSesion()
  const [comentario, setComentario] = useState('')
  const [falta, setFalta] = useState('')
  const { enviando, error, enviar } = useEnvio()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!aprobar && comentario.trim().length < 5) return setFalta('Explica el motivo del rechazo.')
    setFalta('')
    if (await enviar(() => resolverSolicitud(solicitud.id, aprobar, comentario))) {
      avisar(aprobar ? 'Solicitud aprobada.' : 'Solicitud rechazada.')
      cerrar()
    }
  }

  return (
    <Modal titulo={aprobar ? 'Aprobar solicitud' : 'Rechazar solicitud'} cerrar={cerrar}>
      <form noValidate onSubmit={guardar}>
        <p><strong>{nombre}</strong>: {solicitud.tipo}, {textoDias(diasHabiles(solicitud.desde, solicitud.hasta, configuracion))}.</p>
        <Campo etiqueta={aprobar ? 'Comentario (opcional)' : 'Motivo del rechazo'} error={falta}><textarea rows={3} maxLength={300} value={comentario} onChange={(e) => setComentario(e.target.value)} /></Campo>
        <ErrorFormulario mensaje={error} />
        <div className="acciones"><button type="button" className="boton secundario" onClick={cerrar}>Cancelar</button><button disabled={enviando} className={aprobar ? 'boton' : 'boton peligro'}>{aprobar ? 'Confirmar aprobación' : 'Confirmar rechazo'}</button></div>
      </form>
    </Modal>
  )
}
