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
  // Left there it would count as newer. An upright arrangement leaves it for the wide one to go by.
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
  isFrame?: boolean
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

/** The two sizes an icon had, in cells of the older grid. */
const OLDER_UNITS = [4, 3]

/**
 * Whether everything covers exactly one screen, with widgets along its last column and row. Icons there would leave gaps,
 * since they don't grow.
 */
const isFull = (things: readonly Moved[]) => {
  const widgets = things.filter(({ isFixed }) => !isFixed)
  return (
    widgets.some(({ place }) => place[0] + place[2] === OLDER.columns) &&
    widgets.some(({ place }) => place[1] + place[3] === OLDER.rows) &&
    things.every(({ place }) => place[1] + place[3] <= OLDER.rows) &&
    things.reduce((sum, { place }) => sum + place[2] * place[3], 0) === OLDER.columns * OLDER.rows
  )
}

/**
 * The size of an icon where everything is one or two of it each way, in whole steps, and something is only one. None for
 * a full screen, which fewer cells would leave partly empty.
 */
const stepOf = (things: readonly Moved[]) =>
  things.some(({ isFrame }) => isFrame) || isFull(things)
    ? undefined
    : OLDER_UNITS.find(
        (unit) =>
          things.every(
            ({ place }) => place.every((each) => each % unit === 0) && Math.max(place[2], place[3]) <= 2 * unit
          ) && things.some(({ place }) => place[2] === unit || place[3] === unit)
      )

/**
 * An arrangement an older version saved, on this one's grid. Each edge goes to the nearest line, so what touched still
 * does and what filled the screen still fills it. Rows of icons and small widgets would come out uneven that way, so
 * there each step is a cell, unless they fill the screen. Only something that would be too small for its content goes elsewhere.
 */
export function fromOlder(things: readonly Moved[]): Places {
  const step = stepOf(things)
  const across = (column: number) => (step ? column / step : Math.round((column * WIDE.columns) / OLDER.columns))
  const down = (row: number) => (step ? row / step : Math.round((row * WIDE.rows) / OLDER.rows))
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

/**
 * A wide arrangement on an upright screen: in the order it is read in, each in the first space that fits. An app that runs
 * and is wider than half of it takes its whole width, since little fits beside one.
 */
export function turned(things: readonly Moved[]): Places {
  const made = new Map<string, Place>()
  for (const { id, place, isFrame } of inReadingOrder(things)) {
    const width = isFrame && place[2] > UPRIGHT.columns / 2 ? UPRIGHT.columns : place[2]
    made.set(id, first(width, place[3], [...made.values()], UPRIGHT))
  }
  return made
}
