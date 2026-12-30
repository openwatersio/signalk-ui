import type { LayoutItem } from './model'
import { overlaps, readPlace, UPRIGHT, WIDE, type Grid, type Place, type Places } from './places'

/* Where an item is saved, and how an arrangement goes from one grid to another. */

/** The grid versions 0.3 and older saved a `place` on. */
const OLDER = { columns: 24, rows: 16 }

const placesIn = ({ places }: LayoutItem) =>
  places && typeof places === 'object' && !Array.isArray(places) ? (places as Record<string, unknown>) : {}

/** Where an item was saved on a grid. */
export const placeIn = (item: LayoutItem, grid: Grid): Place | undefined => readPlace(placesIn(item)[grid.id], grid)

/** Where an older version saved an item, on the grid it had. */
export const olderPlaceOf = (item: LayoutItem): Place | undefined => readPlace(item.place, OLDER)

export function withPlace<T extends LayoutItem>(item: T, grid: Grid, place: Place): T {
  const next = { ...item, places: { ...placesIn(item), [grid.id]: [...place] } }
  // An upright screen can be arranged first, and the wide one then still goes by where the older version had it.
  if (grid.id === WIDE.id) delete next.place
  return next
}

/** Something to be put on another grid, no smaller than `min` there. */
interface Moved {
  id: string
  place: Place
  min: readonly [width: number, height: number]
  /** Takes `min` whatever it had. */
  isFixed?: boolean
}

const inReadingOrder = (things: readonly Moved[]) =>
  things.toSorted(({ place: a }, { place: b }) => a[1] - b[1] || a[0] - b[0])

/** The free place nearest to this one, further down when the screen is full. */
function nearest([column, row, width, height]: Place, taken: readonly Place[], { columns, rows }: Grid): Place {
  let best: { place: Place; distance: number } | undefined
  for (let depth = rows; !best; depth += height)
    for (let r = 0; r + height <= depth; r++)
      for (let c = 0; c + width <= columns; c++) {
        const place: Place = [c, r, width, height]
        const distance = Math.abs(c - column) + Math.abs(r - row)
        if ((!best || distance < best.distance) && !taken.some((each) => overlaps(place, each)))
          best = { place, distance }
      }
  return best.place
}

/**
 * An arrangement an older version saved, on this one's grid. Each edge goes to the nearest line, so what touched still
 * does and what filled the screen still fills it. Only something that would be too small for its content goes elsewhere.
 */
export function fromOlder(things: readonly Moved[]): Places {
  const across = (column: number) => Math.round((column * WIDE.columns) / OLDER.columns)
  const down = (row: number) => Math.round((row * WIDE.rows) / OLDER.rows)
  const made = new Map<string, Place>()
  for (const { id, place, min, isFixed } of inReadingOrder(things)) {
    const [left, top] = [across(place[0]), down(place[1])]
    const [width, height] = [across(place[0] + place[2]) - left, down(place[1] + place[3]) - top]
    const size = isFixed ? min : [Math.max(min[0], width), Math.max(min[1], height)]
    made.set(id, nearest([left, top, size[0]!, size[1]!], [...made.values()], WIDE))
  }
  return made
}

/** The first free place of this size, by row and then from the left. */
function first(wide: number, height: number, taken: readonly Place[], { columns }: Grid): Place {
  const width = Math.min(wide, columns)
  for (let row = 0; ; row++)
    for (let column = 0; column + width <= columns; column++) {
      const place: Place = [column, row, width, height]
      if (!taken.some((each) => overlaps(place, each))) return place
    }
}

/** A wide arrangement on an upright screen: in the order it is read in, each in the first space that fits. */
export function turned(things: readonly Moved[]): Places {
  const made = new Map<string, Place>()
  for (const { id, place } of inReadingOrder(things))
    made.set(id, first(place[2], place[3], [...made.values()], UPRIGHT))
  return made
}
