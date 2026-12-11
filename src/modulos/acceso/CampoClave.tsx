import { Eye, EyeOff } from 'lucide-react'
import { useId, useState } from 'react'

interface Props {
  etiqueta: string
  valor: string
  cambiar: (v: string) => void
  error?: string
  /** current-password al iniciar sesión; new-password al definir una nueva. */
  autocompletar: 'current-password' | 'new-password'
  ayuda?: string
}

/** Campo de contraseña con botón para mostrarla u ocultarla. */
export function CampoClave({ etiqueta, valor, cambiar, error, autocompletar, ayuda }: Props) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const descripcion = [error && `${id}-error`, ayuda && `${id}-ayuda`].filter(Boolean).join(' ') || undefined
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="campo-clave">
        <input id={id} type={visible ? 'text' : 'password'} autoComplete={autocompletar} value={valor} maxLength={72}
          spellCheck={false} autoCapitalize="none" aria-invalid={!!error} aria-describedby={descripcion}
          onChange={(e) => cambiar(e.target.value)} />
        <button type="button" className="icono ver-clave" aria-pressed={visible} aria-controls={id}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          onClick={() => setVisible((v) => !v)}>
          {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div>
      {ayuda && <small className="suave" id={`${id}-ayuda`}>{ayuda}</small>}
      {error && <span className="error" id={`${id}-error`} role="alert">{error}</span>}
    </div>
  )
}
