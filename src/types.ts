export type Career = 'LDG' | 'LAED' | 'LDM' | 'LINT' | 'LDI' | 'LA' | 'POSG'

export const CAREERS: { key: Career; name: string }[] = [
  { key: 'LDG', name: 'Diseño Gráfico' },
  { key: 'LAED', name: 'Animación y Efectos Digitales' },
  { key: 'LDM', name: 'Diseño de Modas' },
  { key: 'LINT', name: 'Diseño de Interiores' },
  { key: 'LDI', name: 'Diseño Industrial' },
  { key: 'LA', name: 'Artes' },
  { key: 'POSG', name: 'Posgrados' },
]

export interface Project {
  id: string
  career: Career
  /** Segunda carrera de un proyecto multidisciplinario: concursa y se vota en las dos. Su lugar en el piso va con `career`. */
  withCareer?: Career | null
  projectName: string
  teamName: string
  description: string
  coverUrl: string
  slotId?: string  // assigned floor plan slot (e.g., "LDG-3")
  /** Correos @udem.edu que pueden editar el proyecto (además de administración). */
  editors?: string[]
  createdAt: Date
}

/** "LDG" o, si es multidisciplinario, "LDG + LDM". */
export function careerLabel(p: Pick<Project, 'career' | 'withCareer'>): string {
  return p.withCareer && p.withCareer !== p.career ? `${p.career} + ${p.withCareer}` : p.career
}

/** El proyecto concursa en esa carrera, sea la principal o la segunda. */
export function inCareer(p: Pick<Project, 'career' | 'withCareer'>, career: Career): boolean {
  return p.career === career || p.withCareer === career
}

export interface Vote {
  id: string
  voterName: string
  voterUid?: string
  voterEmail?: string
  career: Career | 'general'
  projectId: string
  voteType: 'career' | 'general'
  createdAt: Date
}

export interface VotingSettings {
  votingOpen: boolean
  updatedAt: Date
}
