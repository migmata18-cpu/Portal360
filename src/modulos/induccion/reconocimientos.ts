import { Award, Medal, Star, Trophy } from 'lucide-react'
import { textoCorrecciones } from '@/dominio/induccion'
import type { TipoReconocimiento } from '@/tipos'

type Reconocible = { tipo: TipoReconocimiento; icono: typeof Award; criterio: string }

/** Criterios visibles; el de Onboarding Estrella usa el máximo configurado por RR. HH. */
export const reconocimientosCon = (maxCorrecciones: number): Reconocible[] => [
  { tipo: 'Campeón de inducción', icono: Trophy, criterio: 'Primera persona de su cohorte en completar todo el recorrido dentro del plazo (se compara la fecha de su última entrega, no la de validación).' },
  { tipo: 'Onboarding Estrella', icono: Star, criterio: `Completar todas las etapas dentro del plazo con ${maxCorrecciones === 0 ? 'ninguna corrección' : `un máximo de ${textoCorrecciones(maxCorrecciones)}`}.` },
  { tipo: 'Inducción completada', icono: Medal, criterio: 'Finalizar el recorrido con todas las tareas validadas por Recursos Humanos.' },
]
