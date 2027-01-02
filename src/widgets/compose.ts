import type { Size } from '@/home/model'
import { CAP, CHEVRONS, DIGIT, MINUS, numberWidth, wordWidth } from './metrics'

/** A number to place, with widths as a share of its size. */
export interface Value {
  /** How wide its digits lately were, without a sign. They end at one place in this room. */
  room: number
  /** It has lately been negative. The sign hangs outside the room. */
  isSigned?: boolean
  /** It has a chevron on one side or the other. */
  isSided?: boolean
  /** The widest it gets, for a value with a known limit. */
  widest?: number
  unit?: string
  /** What it is, where its unit doesn't say. */
  label?: string
  /** How serious its state is. The least serious is left out first where there is no room for all. */
  severity?: number
}

export interface Lead extends Value {
  show: 'number' | 'level' | 'gauge' | 'graph'
  hasScale?: boolean
  isAngle?: boolean
  /** For a graph, how many other lines have their names and numbers with it. */
  keys?: number
}

export interface Content {
  /** The one that is larger than the rest. Without one they are all alike. */
  lead?: Lead
  rest: readonly Value[]
}

/** Where a number is, in pixels from the top left of the widget's body. */
export interface Figure {
  /** Where its digits end, and the line they stand on. */
  x: number
  y: number
  size: number
  /** Where its unit starts or, for one under its number, where it is centered. */
  unit?: { x: number; y: number; size: number; isCentered: boolean }
  /** Where its label starts or, for one under its number, where it is centered. */
  label?: { x: number; y: number; size: number; isCentered: boolean }
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface Composition {
  lead?: Figure
  /** One for each of the rest, and none for one there is no room for. */
  rest: (Figure | undefined)[]
  bar?: Box & { isUpright: boolean }
  /** `size` is how far it is across. `ends` is where the numbers at the ends of its range stand, when they are drawn. */
  dial?: { x: number; y: number; size: number; ends?: { y: number; size: number } }
  graph?: Box
  keys?: Box
}

// Every size follows from the main number's, and that follows from the tile, so two widgets in tiles of one shape match.
const other = (main: number, least = 14) => Math.max(least, main * 0.36)
const word = (main: number) => Math.max(12, main * 0.26)
/** The unit right after a main number. */
const mainUnit = (main: number) => Math.max(12, main * 0.45)
/** From a number's foot to the top of what is right under it, and belongs to it. */
const near = (size: number) => Math.max(4, size * 0.16)
/** From a main number, or its bar, to the readings under it. */
const apart = (main: number) => Math.max(11, main * 0.5)
const barHeight = (main: number) => Math.max(9, main * 0.24)
const barGap = (main: number) => Math.max(9, main * 0.34)
const unitGap = (size: number) => Math.max(3, size * 0.09)
/** The line of a graph's key, and the space between two. */
const KEY = { height: 15, gap: 2 }

/** A number as short as this has the room of one this long, so it doesn't move what is beside it as it gains a digit. */
const USUAL = numberWidth('88.8')
/** What a tile's main number is sized for: a level that is full, and readings with a label each. */
const FULL: Value = { room: numberWidth('100%') }
const LABELED: readonly Value[] = ['Voltage', 'Current', 'Battery', 'Temperature'].map((label) => ({
  room: USUAL,
  unit: 'V',
  label
}))
/** How many readings each size has besides a main one. */
const COUNT: Record<Size, number> = { '1x1': 1, '1x2': 1, '2x1': 2, '2x2': 4 }
/** How wide a body is that has four readings in one row. */
const ROW = 200
/** The smallest main number beside other readings. */
const LEAST = 23

const most = (numbers: readonly number[]) => Math.max(0, ...numbers)
const sides = ({ isSided }: Value) => (isSided ? CHEVRONS / 2 : 0)
/** How wide a number gets, from its sign or chevron to the end of its digits. */
const before = (value: Value, size: number) =>
  (Math.max(value.room, value.widest ?? 0) + (value.isSigned ? MINUS : 0) + sides(value)) * size
const unitWidth = ({ unit }: Value, size: number, unitSize: number) =>
  unit ? unitGap(size) + wordWidth(unit) * unitSize : 0
const after = (value: Value, size: number, unitSize: number) => sides(value) * size + unitWidth(value, size, unitSize)
const labelWidth = ({ label }: Value, size: number) => (label ? wordWidth(label) * size : 0)

/** The largest size from one to another that fits, where every smaller one does too. */
function largest(least: number, limit: number, fits: (size: number) => boolean) {
  if (!fits(least)) return undefined
  let [low, high] = [least, Math.max(least, limit)]
  while (high - low > 0.25) {
    const middle = (low + high) / 2
    if (fits(middle)) low = middle
    else high = middle
  }
  return low
}

/** A number whose digits end at `x`, with its unit after them. */
const figureAt = (value: Value, size: number, unitSize: number, x: number, y: number): Figure => ({
  x,
  y,
  size,
  ...(value.unit && { unit: { x: x + unitGap(size), y, size: unitSize, isCentered: false } })
})

/**
 * Readings under a main number: a row, each centered in an equal part of it with its label under it. Four are in two
 * rows where the tile is too narrow for one. Each keeps its center, so one that gains a digit moves no other.
 */
function row(values: readonly Value[], main: number, width: number) {
  const { length } = values
  const hasLabels = values.some(({ label }) => label)
  // By the tile and not by how many there are, so widgets in tiles of one shape match.
  const part = length > 1 ? width / 4 : width
  const small = Math.max(12, Math.min(word(main), part * 0.24))
  const from = Math.max(14, Math.min(other(main), part * 0.27))
  const wanted = length === 4 && width < ROW ? 2 : length
  for (const across of wanted > 2 ? [wanted, 2] : [wanted])
    for (let size = from; size >= 12; size--) {
      const pitch = width / across
      const centers = values.map((_, index) => pitch * ((index % across) + 0.5))
      const halves = values.map((value) => {
        // With its sign, or the spaces between them would differ.
        const number = before(value, size)
        const half = (number + after(value, size, small)) / 2
        const reach = Math.max(half, labelWidth(value, small) / 2)
        return { end: number - half, reach }
      })
      const fits = halves.every(({ reach }, index) => {
        const isLast = index % across === across - 1 || index === length - 1
        return (
          (index % across > 0 || reach <= centers[index]!) &&
          (isLast ? reach <= width - centers[index]! : reach + 4 + halves[index + 1]!.reach <= pitch)
        )
      })
      if (!fits) continue
      const cap = size * CAP
      const each = cap + (hasLabels ? near(size) + small * CAP : 0)
      const step = each + Math.max(9, size * 0.7)
      return {
        size,
        height: step * (Math.ceil(length / across) - 1) + each,
        draw: (y: number) =>
          values.map((value, index): Figure => {
            const [center, line] = [centers[index]!, y + cap + Math.floor(index / across) * step]
            return {
              ...figureAt(value, size, small, center + halves[index]!.end, line),
              ...(value.label && {
                label: { x: center, y: line + near(size) + small * CAP, size: small, isCentered: true }
              })
            }
          })
      }
    }
  return undefined
}

/**
 * Readings beside a main number, one under the other: their digits end on one line and their units start on one, with
 * their labels in a column before them or, in a narrow tile, each under its number.
 */
function column(values: readonly Value[], main: number, isNarrow: boolean, isPair: boolean, least?: number) {
  const hasLabels = values.some(({ label }) => label)
  const isBeside = !hasLabels || !isNarrow
  const [size, small] = [other(main, least), word(main)]
  const digits = most(values.map((value) => Math.max(hasLabels || isPair ? USUAL * size : 0, before(value, size))))
  const units = most(values.map((value) => after(value, size, small)))
  const labels = most(values.map((value) => labelWidth(value, small)))
  const gap = hasLabels ? Math.max(8, size * 0.55) : 0
  const [cap, smallCap] = [size * CAP, small * CAP]
  const each = isBeside ? cap : cap + near(size) + smallCap
  const step = !isBeside
    ? each + Math.max(9, size * 0.6)
    : // Two beside a main number are as tall as it, where they have room between them.
      isPair
      ? Math.max(main * CAP - cap, size * 1.25)
      : size * 1.55
  const width = isBeside ? labels + gap + digits + units : Math.max(labels, digits + units)
  return {
    width,
    /** From the top of the first to the line the last stands on, and to the end of what is under that. */
    last: step * (values.length - 1) + cap,
    height: step * (values.length - 1) + each,
    draw: (x: number, y: number) =>
      values.map((value, index): Figure => {
        const line = y + cap + index * step
        const end = isBeside ? x + labels + gap + digits : x + (width - digits - units) / 2 + digits
        return {
          ...figureAt(value, size, small, end, line),
          ...(value.label && {
            label: isBeside
              ? { x, y: line, size: small, isCentered: false }
              : { x: x + width / 2, y: line + near(size) + smallCap, size: small, isCentered: true }
          })
        }
      })
  }
}

interface Tile {
  width: number
  height: number
  top: number
  /** Readings are beside the main number, and not under it. */
  isWide: boolean
  /** A level stands up. */
  isTall: boolean
  /** Readings beside the main number have their labels under them. */
  isNarrow: boolean
  /** The size of the main number, and how many labeled readings fit besides it. */
  main: number
  count: number
}

/** What a tile's own shape decides, whatever widget is in it. */
function tileOf(size: Size, { width, height: given }: { width: number; height: number }): Tile {
  // A short tile has its numbers a little nearer its name.
  const isShort = given < 59
  const top = isShort ? -3 : 0
  const height = Math.max(1, given - top + (isShort ? 1 : -1))
  const isWide = width >= 140 && width > height * 1.6
  const isTall = COUNT[size] === 1 && height > 130 && height > width * 1.4
  const isNarrow = width < 180
  const fits = (main: number, count: number) => {
    const cap = main * CAP
    const bar = barGap(main) + barHeight(main)
    const lead = before(FULL, main)
    if (isWide) {
      const readings = count
        ? column(LABELED.slice(0, count), main, isNarrow, count < 3)
        : { width: 0, height: 0, last: 0 }
      const body = Math.max(cap, readings.last) + readings.height - readings.last
      return lead + Math.max(14, main * 0.38) + readings.width <= width && body + bar <= height
    }
    const readings = row(LABELED.slice(0, count), main, width)
    if (!readings) return false
    const under = count ? apart(main) + readings.height : 0
    if (isTall) return lead <= width && cap + under <= height * (height < 160 ? 0.44 : 0.34)
    return (
      lead <= width * (width < 120 ? 1 : 0.8) &&
      cap + bar + under <= height * (height < 100 ? 1 : 0.95) &&
      (height < 60 || cap <= height * 0.27)
    )
  }
  for (let count = COUNT[size]; count > 0; count--) {
    const main = largest(LEAST, height, (each) => fits(each, count))
    if (main) return { width, height, top, isWide, isTall, isNarrow, main, count }
  }
  const main = largest(1, height, (each) => fits(each, 0)) ?? 1
  return { width, height, top, isWide, isTall, isNarrow, main, count: 0 }
}

/**
 * Where a widget's numbers go, and the bar, dial or graph of the main one. The tile decides the arrangement and the
 * sizes, and the widget only what there is to arrange. `scale` is how much larger than usual someone has their text.
 * See "Layout belongs to the host" in docs/specs/widgets.md.
 */
export function compose(
  content: Content,
  size: Size,
  { width, height }: { width: number; height: number },
  scale = 1
): Composition {
  const tile = tileOf(size, { width: width / scale, height: height / scale })
  return scaled(content.lead ? ledBy(content.lead, content.rest, size, tile) : alike(content.rest, tile), scale)
}

/** Every length in a composition, times `scale`. */
function scaled<T>(placed: T, scale: number): T {
  if (scale === 1) return placed
  if (typeof placed === 'number') return (placed * scale) as T
  if (Array.isArray(placed)) return placed.map((each) => scaled(each as unknown, scale)) as T
  if (!placed || typeof placed !== 'object') return placed
  return Object.fromEntries(Object.entries(placed).map(([name, each]) => [name, scaled(each as unknown, scale)])) as T
}

/** The places in a list without the last of its least serious values. */
function withoutLeast(values: readonly Value[], kept: readonly number[]) {
  const least = Math.min(...kept.map((index) => values[index]!.severity ?? 0))
  const left = kept.findLast((index) => (values[index]!.severity ?? 0) === least)
  return kept.filter((index) => index !== left)
}

/** Draws as many of the values as there is room for, and says where each is by its place in the list. */
function asManyAsFit<T>(
  values: readonly Value[],
  most: number,
  draw: (shown: readonly Value[], isLast: boolean) => T | undefined,
  rest: (drawn: T) => Figure[]
) {
  let kept = values.map((_, index) => index)
  while (kept.length > most) kept = withoutLeast(values, kept)
  for (; ; kept = withoutLeast(values, kept)) {
    const drawn = draw(
      kept.map((index) => values[index]!),
      kept.length === 0
    )
    if (drawn) {
      const figures = rest(drawn)
      return { drawn, rest: values.map((_, index) => figures[kept.indexOf(index)]) }
    }
    if (!kept.length) return undefined
  }
}

/**
 * Numbers that matter alike, each as large as a main one: side by side in a wide tile, and under each other elsewhere.
 * All of them are drawn, however small they have to be.
 */
function alike(values: readonly Value[], { width, height, top, isWide, main }: Tile): Composition {
  const across = !isWide ? 1 : values.length === 4 ? 2 : values.length
  const down = Math.ceil(values.length / across)
  const hasLabels = values.some(({ label }) => label)
  const measure = (size: number) => {
    const [unitSize, small] = [Math.min(mainUnit(size), size), Math.min(word(size), size)]
    const digits = most(values.map((value) => Math.max(USUAL * size, before(value, size))))
    const units = most(values.map((value) => after(value, size, unitSize)))
    const labels = most(values.map((value) => labelWidth(value, small)))
    const under = hasLabels ? near(size) + small * CAP : 0
    const between = Math.max(Math.min(9, size), size * 0.4)
    return { unitSize, small, digits, units, labels, under, between, each: size * CAP + under }
  }
  const fits = (size: number) => {
    const { digits, units, labels, between, each } = measure(size)
    const own = Math.max(digits + units, labels)
    return own * across + size * 0.7 * (across - 1) <= width && each * down + between * (down - 1) <= height
  }
  const size = largest(1, main, fits) ?? 1
  const { unitSize, small, digits, units, under, between, each } = measure(size)
  const first = top + (height - each * down - between * (down - 1)) / 2 + size * CAP
  return {
    rest: values.map((value, index): Figure => {
      const center = (width * ((index % across) * 2 + 1)) / (across * 2)
      const y = first + Math.floor(index / across) * (each + between)
      return {
        ...figureAt(value, size, unitSize, center - (digits + units) / 2 + digits, y),
        ...(value.label && { label: { x: center, y: y + under, size: small, isCentered: true } })
      }
    })
  }
}

/** One number that is plainly larger than the rest, with its bar, dial or graph. */
function ledBy(lead: Lead, values: readonly Value[], size: Size, tile: Tile): Composition {
  const hasLabels = values.some(({ label }) => label)
  // A main number that is longer than the tile is wide gets smaller. One that fits hardly does, to keep a reading.
  const fitting = Math.min(1, tile.width / (before(lead, tile.main) + after(lead, tile.main, mainUnit(tile.main))))
  const smallest = Math.max(14, tile.main * fitting * 0.75)
  // Without labels, readings fit where labeled ones don't.
  const drawn = asManyAsFit(
    values,
    hasLabels ? tile.count : COUNT[size],
    (rest, isAlone) => {
      for (const least of isAlone ? [14] : [14, 12])
        for (let main = tile.main; main >= (isAlone ? 14 : smallest); main--) {
          const placed = place(lead, rest, main, tile, least)
          if (placed) return placed
        }
      return isAlone ? alone(lead, tile) : undefined
    },
    (placed) => placed.rest
  )
  return { ...drawn!.drawn, rest: drawn!.rest }
}

type Placed = Omit<Composition, 'rest'> & { rest: Figure[] }

/** Only the number, as large as fits, and a graph's lines and what each of them is: what is left where nothing else does. */
function alone(lead: Lead, { width, height, top }: Tile): Placed {
  const isGraph = lead.show === 'graph'
  const room = isGraph ? height * 0.35 : height
  const fits = (size: number) =>
    before(lead, size) + after(lead, size, Math.min(12, size)) <= width && size * CAP <= room * 0.9
  const size = largest(1, height, fits) ?? 1
  const unitSize = Math.min(12, size)
  const end = (width - before(lead, size) - after(lead, size, unitSize)) / 2 + before(lead, size)
  const needed = lead.keys ? lead.keys * KEY.height + (lead.keys - 1) * KEY.gap : 0
  // The lines come before what they are in a tile too short for both.
  const keys = height - room - needed >= 16 ? needed : 0
  const from = top + room + (keys && keys + KEY.gap)
  return {
    lead: figureAt(lead, size, unitSize, end, top + (room + size * CAP) / 2),
    rest: [],
    ...(isGraph && { graph: { x: 0, y: from, width, height: top + height - 2 - from } }),
    ...(keys && { keys: { x: 0, y: top + room, width, height: keys } })
  }
}

function place(lead: Lead, rest: readonly Value[], main: number, tile: Tile, least: number): Placed | undefined {
  const { width, height, top, isWide, isTall, isNarrow } = tile
  const middle = top + height / 2
  const cap = main * CAP
  const isLevel = lead.show === 'level' && lead.hasScale
  const isGauge = lead.show === 'gauge' && (lead.hasScale || lead.isAngle)
  const label = lead.show === 'number' ? lead.label : undefined
  // What is under the number and belongs to it.
  const tail = label ? near(main) + word(main) * CAP : 0
  const widthAt = (size: number) =>
    Math.max(before(lead, size) + after(lead, size, mainUnit(size)), label ? labelWidth(lead, word(size)) : 0)
  const own = widthAt(main)

  /** The number, with the room of its digits and its unit centered, and its sign held inside the tile. */
  const centered = (center: number, y: number, size = main): Figure => {
    const unitSize = mainUnit(size)
    const [digits, rest] = [(lead.room + sides(lead)) * size, after(lead, size, unitSize)]
    const end = Math.max(before(lead, size), Math.min(width - rest, center + (digits - rest) / 2))
    return {
      ...figureAt(lead, size, unitSize, end, y),
      ...(label && { label: { x: center, y: y + near(size) + word(size) * CAP, size: word(size), isCentered: true } })
    }
  }
  /** The number against the left edge. */
  const first = (y: number) => {
    const narrow = before(lead, main) + after(lead, main, mainUnit(main))
    const end = (own - narrow) / 2 + before(lead, main)
    return {
      ...figureAt(lead, main, mainUnit(main), end, y),
      ...(label && { label: { x: own / 2, y: y + tail, size: word(main), isCentered: true } })
    }
  }

  if (lead.show === 'graph') {
    const keys = lead.keys ? lead.keys * KEY.height + (lead.keys - 1) * KEY.gap : 0
    const under = keys ? near(main) + 2 + keys : 0
    if (isWide) {
      const side = Math.max(own, keys ? width * 0.38 : 0)
      if (own > width * 0.52 || cap + under > height) return
      const y = middle - (cap + under) / 2 + cap
      const from = side + Math.max(12, main * 0.3)
      return {
        lead: first(y),
        rest: [],
        graph: { x: from, y: top + 2, width: width - from, height: height - 4 },
        ...(keys && { keys: { x: 0, y: y + under - keys, width: side, height: keys } })
      }
    }
    if (own > width || cap > height * 0.42) return
    const y = top + Math.max(2, main * 0.14) + cap
    const from = y + under + barGap(main)
    return {
      lead: centered(width / 2, y),
      rest: [],
      graph: { x: 0, y: from, width, height: top + height - 2 - from },
      ...(keys && { keys: { x: 0, y: y + under - keys, width, height: keys } })
    }
  }

  if (!rest.length && !isLevel && !isGauge) {
    // The only thing to see, so it is a step larger.
    const size = Math.min(main * 1.3, (main * width * 0.94) / own, (height * 0.5) / CAP)
    if (size < 14) return
    const under = label ? near(size) + word(size) * CAP : 0
    return { lead: centered(width / 2, middle - (size * CAP + under) / 2 + size * CAP, size), rest: [] }
  }

  /** A dial as large as a box, its number and unit in the middle of it. */
  const dialIn = (x: number, y: number, across: number, down: number) => {
    const share = lead.isAngle ? 1 : 0.87
    const full = Math.min(across, down / share)
    const ends = !lead.isAngle && full >= 110 ? 13 : 0
    // Smaller by what its range takes under it, and no wider than it was.
    const ring = Math.min(across, (down - ends) / share)
    if (ring < 50) return undefined
    const from = y + (down - ring * share - ends) / 2
    const room = Math.max(lead.room, lead.widest ?? 0) + 2 * sides(lead) + (lead.isSigned ? 2 * MINUS : 0)
    const size = Math.min(ring * 0.28, (ring * 0.68) / room)
    const [unitSize, center] = [mainUnit(size), x + across / 2]
    const all = size * CAP + (lead.unit ? near(size) + 1 + unitSize * CAP : 0)
    const line = from + ring / 2 - all / 2 + size * CAP
    return {
      size,
      height: ring * share + ends,
      // The ring is this much of the picture it is drawn in.
      dial: {
        x: center - ring / 2 / RING,
        y: from - (1 - RING) * (ring / 2 / RING),
        size: ring / RING,
        ...(ends && { ends: { y: from + ring * share + ends, size: 12 } })
      },
      lead: {
        x: center + (lead.room * size) / 2,
        y: line,
        size,
        ...(lead.unit && {
          unit: { x: center, y: line + near(size) + 1 + unitSize * CAP, size: unitSize, isCentered: true }
        })
      }
    }
  }
  /** What is with a dial is plainly smaller than the number in it. */
  const isPlain = (size: number, inDial: number) => size <= Math.max(14, inDial * 0.62)

  if (isWide && rest.length) {
    const isPair = rest.length < 3
    const readings = column(rest, main, isNarrow, isPair, least)
    const right = width - readings.width
    if (isGauge) {
      const room = right - Math.max(12, main * 0.3)
      const drawn = dialIn(0, top, Math.min(room, height / (lead.isAngle ? 1 : 0.87)), height)
      if (!drawn || !isPlain(other(main, least), drawn.size) || readings.height > height) return
      return { dial: drawn.dial, lead: drawn.lead, rest: readings.draw(right, middle - readings.height / 2) }
    }
    // Two stand with the last on the main number's line. More are taller than it, and it is level with their middle.
    const over = isPair ? Math.max(readings.last, cap) : Math.max(readings.height / 2 + cap / 2, cap)
    const body = over + Math.max(tail, isPair ? readings.height - readings.last : readings.height / 2 - cap / 2)
    const whole = body + (isLevel ? barGap(main) + barHeight(main) : 0)
    if (own + Math.max(12, main * 0.3) > right || whole > height) return
    const y = middle - whole / 2
    return {
      lead: first(y + over),
      rest: readings.draw(right, isPair ? y + over - readings.last : y + over - cap / 2 - readings.height / 2),
      ...(isLevel && { bar: { x: 0, y: y + body + barGap(main), width, height: barHeight(main), isUpright: false } })
    }
  }

  const readings = rest.length ? row(rest, main, width) : undefined
  if (rest.length && !readings) return
  const gap = readings ? apart(main) : 0
  const under = readings ? gap + readings.height : 0
  if (isGauge) {
    const drawn = dialIn(0, top, width, height - under)
    if (!drawn || (readings && !isPlain(readings.size, drawn.size))) return
    // The dial and the readings are centered together.
    const from = top + (height - under + drawn.height) / 2 + gap
    return { dial: drawn.dial, lead: drawn.lead, rest: readings?.draw(from) ?? [] }
  }
  if (own > width) return
  if (isLevel && isTall) {
    const space = barGap(main) * 1.2
    const across = Math.min(width * 0.42, 56)
    const long = height - cap - space - under
    return {
      bar: { x: (width - across) / 2, y: top, width: across, height: long, isUpright: true },
      lead: centered(width / 2, top + long + space + cap),
      rest: readings?.draw(top + height - readings.height) ?? []
    }
  }
  const bar = isLevel ? barGap(main) + barHeight(main) : 0
  const whole = cap + tail + bar + under
  if (whole > height) return
  const y = middle - whole / 2
  return {
    lead: centered(width / 2, y + cap),
    ...(isLevel && {
      bar: { x: 0, y: y + cap + barGap(main), width, height: barHeight(main), isUpright: false }
    }),
    rest: readings?.draw(y + whole - readings.height) ?? []
  }
}

/** How much of the picture of a dial its ring is across. */
const RING = 0.87

/** How much longer a number may lately have been, and still have that room: a digit, and a little. */
export const SPARE = DIGIT * 1.1
