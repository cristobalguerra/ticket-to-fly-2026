import type { Career } from '../types'

// Plano del 6.º piso. Es fijo: las mesas largas, su numeración por carrera y
// los ejes del espacio (15, 13… arriba; 18, 16… abajo) se copiaron de la hoja
// de asignación y no se editan desde la plataforma. Lo único que cambia es
// qué proyecto ocupa cada lugar (`Project.slotId`, p. ej. "LDG-3").
//
// La retícula mide 29 × 35 celdas. Cada mesa larga es de 2 filas; un lugar
// ocupa una celda y la celda de enfrente queda para los pósters.

export const COLS = 29
export const ROWS = 35

export interface Slot {
  id: string
  career: Career
  n: number
  x: number
  y: number
  /** Fila de arriba de su mesa: el lugar abarca las dos filas de esa columna. */
  top: number
}

export interface Table {
  x: number
  y: number
  w: number
  career: Career | null
}

type Row = number[]
// [x, y, ancho, carrera, fila de arriba, fila de abajo]; 0 = celda sin lugar.
const TABLES: [number, number, number, Career | null, Row, Row][] = [
  [0, 0, 5, 'LDI', [0, 18, 0, 16, 0], [19, 0, 17, 0, 15]],
  [6, 0, 5, 'LDI', [14, 0, 12, 0, 10], [0, 13, 0, 11, 0]],
  [12, 0, 5, 'LINT', [13, 0, 0, 0, 11], [0, 0, 12, 0, 0]],
  [18, 0, 5, null, [], []],
  [24, 0, 5, null, [], []],

  [0, 4, 5, 'LDI', [0, 0, 0, 3, 0], [1, 0, 2, 0, 4]],
  [6, 4, 5, 'LDI', [5, 0, 7, 0, 9], [0, 6, 0, 8, 0]],
  [12, 4, 5, 'LINT', [0, 2, 0, 4, 0], [1, 0, 3, 0, 5]],
  [18, 4, 5, 'LINT', [6, 0, 8, 0, 10], [0, 7, 0, 9, 0]],
  [24, 4, 5, 'POSG', [0, 2, 0, 0, 4], [1, 0, 0, 3, 0]],

  [1, 8, 4, 'LDM', [0, 0, 2, 0], [0, 1, 0, 3]],
  [24, 8, 4, 'LDM', [0, 0, 0, 0], [6, 0, 7, 0]],
  [1, 25, 4, 'LDM', [0, 4, 0, 5], [0, 0, 0, 0]],
  [24, 25, 4, 'LDM', [8, 0, 9, 0], [0, 0, 0, 0]],

  [0, 29, 5, 'LDG', [1, 0, 3, 0, 5], [0, 2, 0, 4, 0]],
  [6, 29, 5, 'LDG', [6, 0, 8, 0, 10], [0, 7, 0, 9, 0]],
  [12, 29, 5, 'LDG', [11, 0, 13, 0, 15], [0, 12, 0, 14, 0]],
  [18, 29, 5, 'LA', [1, 0, 3, 0, 5], [0, 2, 0, 4, 0]],
  [24, 29, 5, 'POSG', [0, 6, 0, 0, 8], [5, 0, 0, 7, 0]],

  [0, 33, 5, 'LDG', [24, 0, 23, 0, 21], [0, 0, 0, 22, 0]],
  [6, 33, 5, 'LDG', [20, 0, 18, 0, 16], [0, 19, 0, 17, 0]],
  [12, 33, 5, 'LAED', [0, 2, 0, 3, 0], [1, 0, 0, 0, 4]],
  [18, 33, 5, 'LAED', [5, 0, 0, 0, 7], [0, 0, 6, 0, 0]],
  [24, 33, 5, null, [], []],
]

export const tables: Table[] = TABLES.map(([x, y, w, career]) => ({ x, y, w, career }))

export const slots: Slot[] = TABLES.flatMap(([x, y, , career, top, bottom]) =>
  career
    ? [top, bottom].flatMap((row, dy) =>
        row.flatMap((n, dx) => (n ? [{ id: `${career}-${n}`, career, n, x: x + dx, y: y + dy, top: y }] : [])),
      )
    : [],
)

export const slotIds = new Set(slots.map((s) => s.id))

/** Ejes del espacio, de izquierda a derecha, centrados sobre cada columna de mesas. */
export const AXIS_TOP = [15, 13, 11, 9, 7]
export const AXIS_BOTTOM = [18, 16, 14, 12, 10]

/** Centro del piso: sirve de referencia para ubicarse. Celdas [x, y, ancho, alto]. */
export const CORE = { x: 6, y: 8, w: 17, h: 19 }
export const STAIRS = { x: 16, y: 8, w: 4, h: 4 }
export const LANDING = { x: 20, y: 8, w: 3, h: 19 }

export function slotsOf(career: Career): Slot[] {
  return slots.filter((s) => s.career === career).sort((a, b) => a.n - b.n)
}
