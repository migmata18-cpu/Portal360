import type { Avatar } from '@/tipos'
import { COLORES } from './personajes'

/** Personaje en SVG: figura geométrica y abstracta, sin rasgos infantiles. */
export function Personaje({ avatar, tamano = 44, titulo }: { avatar: Avatar; tamano?: number; titulo?: string }) {
  const color = COLORES[avatar.color] ?? COLORES[0]
  return (
    <svg className="personaje" width={tamano} height={tamano} viewBox="0 0 48 48" role={titulo ? 'img' : undefined} aria-hidden={titulo ? undefined : true} aria-label={titulo}>
      <circle cx="24" cy="24" r="23" fill="#fff" stroke={color} strokeWidth="2" />
      <path d="M9 44.5c1.8-8.2 8.1-12.5 15-12.5s13.2 4.3 15 12.5A23 23 0 0 1 9 44.5Z" fill={color} />
      <circle cx="24" cy="19" r="8.5" fill="#dbe5f0" stroke={color} strokeWidth="1.5" />
      {avatar.estilo === 1 && <path d="M15.6 18.2c.4-5.6 4.1-8.7 8.4-8.7s8 3.1 8.4 8.7c-2.6-2.4-5.4-3.4-8.4-3.4s-5.8 1-8.4 3.4Z" fill={color} />}
      {avatar.estilo === 2 && (
        <g fill="none" stroke={color} strokeWidth="1.6">
          <circle cx="20.5" cy="19.5" r="2.6" /><circle cx="27.5" cy="19.5" r="2.6" /><path d="M23.1 19.5h1.8" />
        </g>)}
      {avatar.estilo === 3 && <path d="M24 32.5l2.2 2.4-2.2 7.6-2.2-7.6Z" fill="#fff" />}
    </svg>
  )
}
