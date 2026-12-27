import type { Size } from './model'

/** Where something is on a dashboard, in whole cells: its top left column and row, counted from 0, and its size. */
export type Place = readonly [column: number, row: number, width: number, height: number]
export type Places = ReadonlyMap<string, Place>

/** The cells of a dashboard that fills the screen. One with more on it than fits has more rows, and scrolls. */
export const COLUMNS = 24
export const ROWS = 16

/** Something that needs a place: the smallest it can be, and what it takes when nobody has said. */
export interface Thing {
  id: string
  /** Where it was saved, when that can be read. */
  place?: Place
  min: readonly [width: number, height: number]
  /** In the units of `Size`, which two cells or more make one of. */
  units: readonly [width: number, height: number]
  /** An app that runs takes a share of the screen, and not a number of units. */
  isFrame?: boolean
  /** Stays the size it is, so nothing makes it smaller to make way. */
  isFixed?: boolean
}

// How many cells make one unit each way. The larger is used while everything fits the screen in it.
const UNITS = [4, 3] as const

/** A place as it was saved, or nothing when it isn't one. */
export function readPlace(value: unknown): Place | undefined {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((each) => Number.isInteger(each))) return undefined
  const [column, row, width, height] = value as [number, number, number, number]
  // Far more rows than anyone makes, so a mistake in storage can't make a dashboard that never ends.
  const isInside = column >= 0 && row >= 0 && column + width <= COLUMNS && row + height <= 1000
  return isInside && width > 0 && height > 0 ? [column, row, width, height] : undefined
}

export const overlaps = (a: Place, b: Place) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]

const isFree = (place: Place, taken: readonly Place[]) => !taken.some((each) => overlaps(place, each))

/** How many rows a dashboard has: the screen's, or as many as reach what is lowest. */
export const rowsOf = (places: Places) =>
  Math.max(ROWS, ...[...places.values()].map(([, row, , height]) => row + height))

/** Puts each thing in the first space it fits, by row and then from the left. */
function flow(
  things: readonly Thing[],
  [across, down]: readonly [number, number],
  taken: readonly Place[],
  from: number
): Map<string, Place> {
  const all = [...taken]
  const made = new Map<string, Place>()
  for (const { id, units, isFrame } of things) {
    const width = isFrame ? 12 : Math.min(units[0] * across, COLUMNS - from)
    const height = isFrame ? 8 : units[1] * down
    let place: Place | undefined
    for (let row = 0; !place; row++)
      for (let column = from; !place && column + width <= COLUMNS; column++) {
        const here: Place = [column, row, width, height]
        if (isFree(here, all)) place = here
      }
    all.push(place)
    made.set(id, place)
  }
  return made
}

/**
 * Where everything on a dashboard is. What was saved with a place has it, and the rest goes in the first space that fits.
 * On a dashboard with no places at all, the apps that run share two thirds of the screen, or all of it with nothing else.
 */
export function placesOf(things: readonly Thing[]): Places {
  const places = new Map<string, Place>()
  for (const { id, place } of things) if (place && isFree(place, [...places.values()])) places.set(id, place)
  let from = 0
  if (!places.size) {
    const frames = things.filter(({ isFrame }) => isFrame)
    const width = frames.length < things.length ? 16 : COLUMNS
    const lines = Math.ceil(frames.length / 2)
    const height = Math.max(4, Math.floor(ROWS / lines))
    for (const [index, { id }] of frames.entries()) {
      // Two to a row, and the last of an odd number has a row to itself.
      const isAlone = index === frames.length - 1 && index % 2 === 0
      const across = isAlone ? width : width / 2
      places.set(id, [index % 2 ? across : 0, Math.floor(index / 2) * height, across, height])
    }
    if (frames.length) from = width
  }
  const rest = things.filter(({ id }) => !places.has(id))
  if (!rest.length) return places
  const taken = [...places.values()]
  // Beside the apps two still fill the width, and only get shorter.
  const beside = from ? UNITS[0] : UNITS[1]
  const large = flow(rest, [UNITS[0], UNITS[0]], taken, from)
  for (const [id, place] of rowsOf(large) <= rowsOf(places) ? large : flow(rest, [beside, UNITS[1]], taken, from))
    places.set(id, place)
  return places
}

/** The ids in the order they are read in: by row, then from the left. */
export const readingOrder = (places: Places): string[] =>
  [...places].sort(([, a], [, b]) => a[1] - b[1] || a[0] - b[0]).map(([id]) => id)

type Mins = ReadonlyMap<string, readonly [number, number]>
export const minsOf = (things: readonly Thing[], places: Places): Mins =>
  new Map(
    things.map(({ id, min, isFixed }) => {
      const place = isFixed && places.get(id)
      return [id, place ? [place[2], place[3]] : min]
    })
  )

/** The nearest place to where something is that it fits in, when there is one. `weights` say which way is further. */
function nearest(
  was: Place,
  taken: readonly Place[],
  rows: number,
  [across, down]: readonly [number, number] = [1, 1]
) {
  const [column, row, width, height] = was
  let found: { place: Place; distance: number } | undefined
  for (let r = 0; r + height <= rows; r++)
    for (let c = 0; c + width <= COLUMNS; c++) {
      const distance = Math.abs(c - column) * across + Math.abs(r - row) * down
      if (found && distance >= found.distance) continue
      const place: Place = [c, r, width, height]
      if (isFree(place, taken)) found = { place, distance }
    }
  return found
}

/** The largest part of a place that is clear of another and no smaller than `min`. */
function trimmed([column, row, width, height]: Place, by: Place, [least, lowest]: readonly [number, number]) {
  const right = column + width
  const bottom = row + height
  const parts: Place[] = [
    [column, row, by[0] - column, height],
    [by[0] + by[2], row, right - by[0] - by[2], height],
    [column, row, width, by[1] - row],
    [column, by[1] + by[3], width, bottom - by[1] - by[3]]
  ]
  return parts.filter(([, , w, h]) => w >= least && h >= lowest).sort((a, b) => b[2] * b[3] - a[2] * a[3])[0]
}

interface Around {
  places: Places
  /** How far the others went, in cells. */
  cost: number
}

/** What a place covers, largest first, since that is the hardest to find room for. */
const under = (places: Places, id: string, target: Place) =>
  [...places]
    .filter(([other, place]) => other !== id && overlaps(place, target))
    .sort(([, a], [, b]) => b[2] * b[3] - a[2] * a[3])

/** Puts something in a place and moves what is there to the nearest space. Nothing when there is no room for it. */
function around(
  places: Places,
  id: string,
  target: Place,
  rows: number,
  weights?: readonly [number, number],
  mins?: Mins
): Around | undefined {
  const next = new Map(places).set(id, target)
  const hit = under(places, id, target)
  for (const [other] of hit) next.delete(other)
  let cost = 0
  for (const [other, was] of hit) {
    const taken = [...next.values()]
    const near = nearest(was, taken, rows, weights)
    // Only when there is nowhere to go is it made smaller, to make way.
    const part = !near && mins ? trimmed(was, target, mins.get(other) ?? [1, 1]) : undefined
    const place = near?.place ?? (part && isFree(part, taken) ? part : undefined)
    if (!place) return undefined
    next.set(other, place)
    cost += near?.distance ?? 0
  }
  return { places: next, cost }
}

const clamp = (value: number, to: number) => Math.max(0, Math.min(value, to))
// How far from where it is held something can land, so it falls into line without being lined up to the cell.
const REACH = 2

/**
 * Everything's place once something is let go of near a cell. What is there moves to the nearest space, or is made
 * smaller when there is none. Nothing when there is no room even so.
 */
export function moveNear(places: Places, id: string, column: number, row: number, mins: Mins): Places | undefined {
  const was = places.get(id)
  if (!was) return undefined
  const rows = rowsOf(places)
  const [, , width, height] = was
  const wanted = (dc = 0, dr = 0): Place => [
    clamp(column + dc, COLUMNS - width),
    clamp(row + dr, rows - height),
    width,
    height
  ]
  if (!under(places, id, wanted()).length) return new Map(places).set(id, wanted())
  let best: Around | undefined
  for (let dc = -REACH; dc <= REACH; dc++)
    for (let dr = -REACH; dr <= REACH; dr++) {
      const made = around(places, id, wanted(dc, dr), rows)
      const cost = (made?.cost ?? 0) + 3 * (Math.abs(dc) + Math.abs(dr))
      if (made && (!best || cost < best.cost)) best = { places: made.places, cost }
    }
  return (best ?? around(places, id, wanted(), rows, undefined, mins))?.places
}

/** Which edges of something are being dragged. */
export type Edges = { left?: boolean; top?: boolean; right?: boolean; bottom?: boolean }

/** A place with some of its edges moved, no smaller than it can be and no further than the dashboard goes. */
export function stretched(
  was: Place,
  edges: Edges,
  by: readonly [number, number],
  min: readonly [number, number],
  rows: number
) {
  const [column, row, width, height] = was
  const [right, bottom] = [column + width, row + height]
  // Something saved smaller than it can be now isn't made larger by moving another edge.
  const [least, lowest] = [Math.min(width, min[0]), Math.min(height, min[1])]
  const left = edges.left ? Math.max(0, Math.min(column + by[0], right - least)) : column
  const top = edges.top ? Math.max(0, Math.min(row + by[1], bottom - lowest)) : row
  const end = edges.right ? Math.min(COLUMNS, Math.max(right + by[0], column + least)) : right
  const foot = edges.bottom ? Math.min(rows, Math.max(bottom + by[1], row + lowest)) : bottom
  return [left, top, end - left, foot - top] as Place
}

/**
 * Everything's place once something has another size. What it grows over is pushed ahead where there is space, or else
 * made smaller, so an edge between two things moves for both. Nothing when there is no room for it.
 */
export function resize(places: Places, id: string, target: Place, mins: Mins): Places | undefined {
  const was = places.get(id)
  if (!was) return undefined
  const rows = Math.max(rowsOf(places), target[1] + target[3])
  const next = new Map(places).set(id, target)
  const hit = under(places, id, target)
  for (const [other] of hit) next.delete(other)
  for (const [other, place] of hit) {
    const taken = [...next.values()]
    const [column, row, width, height] = place
    const pushed: Place[] = []
    if (target[0] + target[2] > was[0] + was[2]) pushed.push([target[0] + target[2], row, width, height])
    if (target[0] < was[0]) pushed.push([target[0] - width, row, width, height])
    if (target[1] + target[3] > was[1] + was[3]) pushed.push([column, target[1] + target[3], width, height])
    if (target[1] < was[1]) pushed.push([column, target[1] - height, width, height])
    const [ahead] = pushed
      .filter(([c, r, w, h]) => c >= 0 && r >= 0 && c + w <= COLUMNS && r + h <= rows)
      .filter((each) => isFree(each, taken))
      .sort((a, b) => distance(place, a) - distance(place, b))
    const part = ahead ?? trimmed(place, target, mins.get(other) ?? [1, 1])
    const to = part && isFree(part, taken) ? part : nearest(place, taken, rows)?.place
    if (!to) return undefined
    next.set(other, to)
  }
  return next
}
const distance = (a: Place, b: Place) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])

export type Way = 'left' | 'right' | 'up' | 'down'
const WAYS: Record<Way, readonly [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }

/**
 * One step from a menu: a cell into empty space, or far enough to trade places with what is in the way. Nothing when it
 * can go no further that way.
 */
export function step(places: Places, id: string, way: Way): Places | undefined {
  const was = places.get(id)
  if (!was) return undefined
  const rows = rowsOf(places)
  const [across, down] = WAYS[way]
  const [column, row, width, height] = was
  let best: Around | undefined
  for (let by = 1; ; by++) {
    const target: Place = [column + across * by, row + down * by, width, height]
    if (target[0] < 0 || target[1] < 0 || target[0] + width > COLUMNS || target[1] + height > rows) break
    if (by === 1 && !under(places, id, target).length) return new Map(places).set(id, target)
    // Others make way along the same line, rather than off to one side.
    const made = around(places, id, target, rows, [across ? 1 : 4, down ? 1 : 4])
    const cost = (made?.cost ?? 0) + by / 2
    if (made && (!best || cost < best.cost)) best = { places: made.places, cost }
  }
  return best?.places
}

export type Stretch = 'wider' | 'narrower' | 'taller' | 'shorter'

/** One step in size from a menu: to the right or down, or the other way where the dashboard ends. */
export function stretch(places: Places, id: string, how: Stretch, mins: Mins): Places | undefined {
  const was = places.get(id)
  const min = mins.get(id)
  if (!was || !min) return undefined
  const isAcross = how === 'wider' || how === 'narrower'
  const by = how === 'wider' || how === 'taller' ? 1 : -1
  const sides: [Edges, number][] = isAcross
    ? [
        [{ right: true }, by],
        [{ left: true }, -by]
      ]
    : [
        [{ bottom: true }, by],
        [{ top: true }, -by]
      ]
  for (const [edges, move] of by > 0 ? sides : sides.slice(0, 1)) {
    const target = stretched(was, edges, isAcross ? [move, 0] : [0, move], min, rowsOf(places))
    if (target.every((each, index) => each === was[index])) continue
    const next = resize(places, id, target, mins)
    if (next) return next
  }
  return undefined
}

/**
 * Where something new goes: in the space it fits, the largest when there are several, no larger than it wants to be.
 * Nothing when there is only less space than `min`.
 */
export function spaceFor(
  places: Places,
  want: readonly [number, number],
  min: readonly [number, number]
): Place | undefined {
  const rows = rowsOf(places)
  const taken = Array.from({ length: rows }, () => Array<boolean>(COLUMNS).fill(false))
  for (const [column, row, width, height] of places.values())
    for (let r = row; r < row + height; r++) taken[r]!.fill(true, column, column + width)
  let best: { place: Place; isWhole: boolean; area: number } | undefined
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < COLUMNS; column++) {
      let width = COLUMNS - column
      for (let height = 1; row + height <= rows && width >= min[0]; height++) {
        const line = taken[row + height - 1]!
        let free = 0
        while (free < width && !line[column + free]) free++
        width = free
        if (width < min[0] || height < min[1]) continue
        const isWhole = width >= want[0] && height >= want[1]
        const area = width * height
        if (best && (best.isWhole !== isWhole ? best.isWhole : best.area >= area)) continue
        best = { place: [column, row, Math.min(width, want[0]), Math.min(height, want[1])], isWhole, area }
      }
    }
  return best?.place
}

/** The size a widget is drawn at in a place: the largest it comes in that the place has room for. */
export function drawnAt([, , width, height]: Place, sizes: readonly Size[]): Size {
  const [first] = sizes
  const fitting = sizes.filter((size) => {
    const [across, down] = unitsOf(size)
    return width >= across * UNITS[1] && height >= down * UNITS[1]
  })
  const isWide = width >= height
  const rank = (size: Size) => {
    const [across, down] = unitsOf(size)
    return across * down * 2 + (across > down === isWide ? 1 : 0)
  }
  return fitting.sort((a, b) => rank(b) - rank(a))[0] ?? first ?? '1x1'
}

export const unitsOf = (size: Size) => size.split('x').map(Number) as [number, number]

/** The cells a size takes, for a widget that is given one by name. */
export const cellsOf = (size: Size, unit: number = UNITS[0]): [number, number] => {
  const [across, down] = unitsOf(size)
  return [across * unit, down * unit]
}

/** The smallest a widget can be that comes in these sizes. */
export const leastOf = (sizes: readonly Size[]): [number, number] => {
  const each = sizes.map(unitsOf)
  return [Math.min(...each.map(([across]) => across)) * UNITS[1], Math.min(...each.map(([, down]) => down)) * UNITS[1]]
}
