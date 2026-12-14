import { ExternalLink } from 'lucide-react'
import { useSesion } from '@/contexto/sesion'
import type { Archivo } from '@/tipos'

/** Botón «Ver» de un archivo privado guardado en Supabase Storage (abre un enlace temporal). */
export function VerArchivo({ archivo }: { archivo: Archivo | undefined }) {
  const { abrirArchivo } = useSesion()
  if (!archivo?.almacen) return null
  return (
    <button type="button" className="enlace-boton ver-archivo" onClick={() => void abrirArchivo(archivo)} aria-label={`Ver ${archivo.nombre}`}>
      <ExternalLink size={14} aria-hidden />Ver
    </button>
  )
}
