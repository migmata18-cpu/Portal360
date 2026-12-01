import { Award, Medal, Star, Trophy } from 'lucide-react'
import { MAX_CORRECCIONES } from '@/dominio/induccion'
import type { TipoReconocimiento } from '@/tipos'

export const RECONOCIMIENTOS: { tipo: TipoReconocimiento; icono: typeof Award; criterio: string }[] = [
  { tipo: 'Campeón de inducción', icono: Trophy, criterio: 'Primera persona de su cohorte en completar todo el recorrido dentro del plazo (se compara la fecha de su última entrega, no la de validación).' },
  { tipo: 'Onboarding Estrella', icono: Star, criterio: `Completar todas las etapas dentro del plazo con un máximo de ${MAX_CORRECCIONES} corrección.` },
  { tipo: 'Inducción completada', icono: Medal, criterio: 'Finalizar el recorrido con todas las tareas validadas por Recursos Humanos.' },
]
