import { CAP, CHEVRONS, DIGIT, MINUS, numberWidth, wordWidth } from './metrics'
import type { Size } from '@/home/model'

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
  /** What it is, right under it. */
  word?: string
  /** The largest its word can be, where there is little room for it. */
  wordLimit?: number
}

export interface Content {
  /** The one that is larger than the rest. Without one they are all alike. */
  lead?: Value & { show: 'number' | 'level' | 'gauge'; hasScale?: boolean; isAngle?: boolean }
  rest: readonly Value[]
  /** The longest form of each line of words under the numbers. */
  lines: readonly string[]
}

/** Where a number is, in pixels from the top left of the widget's body. */
export interface Figure {
  /** Where its digits end, and the line they stand on. */
  x: number
  y: number
  size: number
  /** Where its unit starts or, for one under its number, where it is centered. */
  unit?: { x: number; y: number; size: number; isCentered: boolean }
  /** Centered on `x`. */
  word?: { x: number; y: number; size: number }
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface Composition {
  lead?: Figure
  rest: Figure[]
  lines: { y: number; size: number }[]
  bar?: Box & { isUpright: boolean }
  /** `ends` is the size of the numbers at the ends of its range, when there is room for them. */
  dial?: { x: number; y: number; size: number; ends?: number }
}

/** The smallest a word is drawn, and a reading where there is a choice. */
const SMALLEST = 12
const READABLE = 14
/** What the rest are drawn at beside the lead, as a share of it. */
const HALF = 0.5
/** The body starts this far below the line the widget's name stands on, and ends this much past the last line in it. */
const ABOVE = 10.5
const BELOW = 2
/** The tile around the body: its name and its own edges. */
const AROUND = 41
/** A number as short as this is sized as if it were this long, so one that gains a digit rarely changes size. */
const USUAL = numberWidth('88.8')
/** The same for a level, which is most often a percentage. */
const LEVEL = numberWidth('88%')

const sum = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0)
const most = (numbers: readonly number[]) => Math.max(0, ...numbers)

/** The largest size that fits, where every smaller one does too. */
function largest(limit: number, fits: (size: number) => boolean, least = 1) {
  if (fits(limit)) return limit
  let [low, high] = [least, limit]
  while (high - low > 0.1) {
    const middle = (low + high) / 2
    if (fits(middle)) low = middle
    else high = middle
  }
  return low
}

const small = (size: number, share = HALF) => Math.max(SMALLEST, size * share)
const unitGap = (size: number) => Math.max(3, size * 0.09)
const unitWidth = (unit: string | undefined, size: number, share = HALF) =>
  unit ? unitGap(size) + wordWidth(unit) * small(size, share) : 0
/** From the line a number stands on to the line its word stands on. The space between is at most half a digit's height. */
const wordDrop = (size: number) => Math.min(size * CAP * 0.42 + 2, size * CAP * 0.5) + small(size) * CAP
/** How large the others are beside a main number: a share of it, and as large as can be read well while that is no more than two thirds of it. */
const lesser = (lead: number, share: number) =>
  Math.max(lead * share, Math.min(READABLE, Math.max(SMALLEST, (lead * 2) / 3)))
const heightOf = (values: readonly Value[], size: number) =>
  size * CAP + (values.some(({ word }) => word) ? wordDrop(size) : 0)

const sidesOf = ({ isSided }: Value) => (isSided ? CHEVRONS : 0)
/** The room to size a number for, with its sign or its chevrons. */
const roomOf = (value: Value) => Math.max(value.room + (value.isSigned ? MINUS : 0), value.widest ?? 0) + sidesOf(value)

/** Numbers under each other: their digits end on one line, their units start on one, and together they are centered. */
const blockWidth = (values: readonly Value[], size: number, share?: number) =>
  most(values.map((value) => value.room + sidesOf(value) / 2)) * size +
  most(values.map(({ unit, ...value }) => unitWidth(unit, size, share) + (sidesOf(value) / 2) * size))
const endOf = (center: number, values: readonly Value[], size: number, share?: number) =>
  center - blockWidth(values, size, share) / 2 + most(values.map((value) => value.room + sidesOf(value) / 2)) * size

/** Moves a number no further than it takes to have its sign and its unit between two edges. */
function held(end: number, value: Value, size: number, left: number, right: number, share?: number) {
  const before = roomOf(value) * size - (sidesOf(value) / 2) * size
  const after = unitWidth(value.unit, size, share) + (sidesOf(value) / 2) * size
  return Math.max(left + before, Math.min(right - after, end))
}

/** How wide a column has to be for its numbers and words, with `signs` of room for a sign to come. */
const columnWidth = (values: readonly Value[], size: number, signs: number) =>
  Math.max(
    Math.max(signs ? USUAL : 0, ...values.map(({ room, widest = 0 }) => Math.max(room, widest))) * size +
      most(values.map(({ unit }) => unitWidth(unit, size))) +
      // The numbers are centered without their sign, so it takes its room on both sides.
      (signs > 1 || values.some(({ isSigned }) => isSigned) ? 2 * MINUS * size * 0.8 : 0) +
      most(values.map(sidesOf)) * size,
    ...values.map(({ word }) => (word ? wordWidth(word) * small(size) : 0))
  )

interface Grid {
  size: number
  rows: Value[][]
  centers: number[]
}

/** The middle of each column: of equal columns where they fit, or else of ones as wide as what is in them. */
function centersOf(rows: Value[][], count: number, left: number, width: number, size: number, signs: number) {
  const needs = Array.from({ length: count }, (_, column) =>
    columnWidth(
      rows.flatMap((row) => row[column] ?? []),
      size,
      signs
    )
  )
  const gap = Math.max(8, size * 0.45)
  if (needs.every((need) => need <= (width - (count - 1) * gap) / count))
    return needs.map((_, column) => left + (width * (column + 0.5)) / count)
  const space = (width - sum(needs)) / count
  if (space < (size <= READABLE ? 4 : gap)) return undefined
  let at = left + space / 2
  return needs.map((need) => {
    const center = at + need / 2
    at += need + space
    return center
  })
}

/** The rest in rows, in the first number of columns that they can be read in, as large as fits. */
function gridOf(
  values: readonly Value[],
  left: number,
  width: number,
  limit: number,
  columns: number[],
  readable = Math.min(READABLE, limit)
): Grid {
  const counts = [...new Set(columns.map((count) => Math.min(count, values.length)))]
  const rowsOf = (count: number) =>
    Array.from({ length: Math.ceil(values.length / count) }, (_, row) => values.slice(row * count, (row + 1) * count))
  for (const count of counts)
    for (const signs of [2, 1, 0]) {
      const rows = rowsOf(count)
      const fits = (size: number) => !!centersOf(rows, count, left, width, size, signs)
      if (!fits(readable)) continue
      const size = largest(limit, fits, readable)
      return { size, rows, centers: centersOf(rows, count, left, width, size, signs)! }
    }
  // Too long to be read at a good size, and still whole. A word that is too long gets smaller by itself.
  const count = counts.at(-1)!
  const rows = rowsOf(count)
  const wordless = rows.map((row) => row.map((value) => ({ ...value, word: undefined })))
  const size = largest(readable, (each) => !!centersOf(wordless, count, left, width, each, 0), 6)
  const even = rows[0]!.map((_, column) => left + (width * (column + 0.5)) / count)
  const fitted = rows.map((row) =>
    row.map((value) => ({ ...value, wordLimit: (width / count - 4) / wordWidth(value.word || '0') }))
  )
  return { size, rows: fitted, centers: centersOf(wordless, count, left, width, size, 0) ?? even }
}

/** A number whose digits end at `x` and stand on `y`, with its unit after it. */
function figure(x: number, y: number, size: number, { unit }: Value, share = HALF): Figure {
  return { x, y, size, ...(unit && { unit: { x: x + unitGap(size), y, size: small(size, share), isCentered: false } }) }
}
const withWord = (drawn: Figure, { word, wordLimit = Infinity }: Value, center: number): Figure =>
  word
    ? {
        ...drawn,
        word: { x: center, y: drawn.y + wordDrop(drawn.size), size: Math.min(small(drawn.size), wordLimit) }
      }
    : drawn

const rowGap = ({ size }: Grid, share: number) => size * CAP * share
const gridHeight = (grid: Grid, share: number) =>
  sum(grid.rows.map((row) => heightOf(row, grid.size))) + (grid.rows.length - 1) * rowGap(grid, share)

function drawGrid(grid: Grid, top: number, left: number, width: number, share: number): Figure[] {
  const { size, rows, centers } = grid
  const full = rows.filter((row) => row.length === centers.length)
  let y = top
  return rows.flatMap((row) => {
    const base = y + size * CAP
    y += heightOf(row, size) + rowGap(grid, share)
    // A row of its own that isn't full is centered in the tile.
    const isShort = row.length < centers.length
    return row.map((value, column) => {
      const center = isShort ? left + (width * (column + 0.5)) / row.length : centers[column]!
      const inColumn = isShort ? [value] : full.map((each) => each[column]!)
      // All of a column moves together, so its digits still end on one line.
      const end = inColumn.reduce((at, each) => held(at, each, size, left, left + width), endOf(center, inColumn, size))
      return withWord(figure(end, base, size, value), value, center)
    })
  })
}

interface Item {
  height: number
  draw: (top: number) => void
}

/**
 * Places what a widget shows, in a body of a size in pixels. Numbers are sized and placed for how long they lately
 * were, so they stay where they are as they change. See "Numbers that change" in docs/design/README.md.
 *
 * `scale` is how much larger than usual the person's text is.
 */
export function compose(content: Content, size: Size, body: { width: number; height: number }, scale = 1): Composition {
  const placed = place(content, size, body.width / scale, body.height / scale)
  if (scale === 1) return placed
  const grown = (value: unknown): unknown =>
    typeof value === 'number'
      ? value * scale
      : Array.isArray(value)
        ? value.map(grown)
        : value && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([key, each]) => [key, grown(each)]))
          : value
  return grown(placed) as Composition
}

function place({ lead: main, rest, lines }: Content, given: Size, width: number, height: number): Composition {
  // A large tile that is much wider than it is tall is arranged as a wide one, with as many numbers as a large one.
  const size = given === '2x2' && width > height * 1.6 ? '2x1' : given
  // A long word under the main number gets smaller before the number does.
  const lead = main && { ...main, wordLimit: width / wordWidth(main.word || '0') }
  const top = -ABOVE
  const bottom = height - BELOW
  const room = bottom - top
  const tile = height + AROUND
  const middle = width / 2
  const out: Composition = { rest: [], lines: [] }

  /** Draws things under each other with the same space over each, down to the bottom. */
  const stack = (items: Item[]) => {
    const spare = Math.max(0, room - sum(items.map((item) => item.height)))
    // One thing alone is in the middle.
    const gap = spare / (items.length === 1 ? 2 : items.length)
    let y = top
    for (const item of items) {
      y += gap
      item.draw(y)
      y += item.height
    }
  }
  const lineItems = (limit: number): Item[] =>
    lines.map((line, index) => {
      const lineSize = Math.max(SMALLEST, Math.min(limit, width / wordWidth(line)))
      return {
        height: lineSize * CAP,
        draw: (y) => (out.lines[index] = { y: y + lineSize * CAP, size: lineSize })
      }
    })
  const gridItem = (grid: Grid, share = 0.95): Item => ({
    height: gridHeight(grid, share),
    draw: (y) => (out.rest = drawGrid(grid, y, 0, width, share))
  })

  if (!lead) {
    const isWide = size === '2x1' && width > height * 1.6
    const columns = isWide ? [rest.length] : size === '2x2' && rest.length > 2 ? [2] : [1]
    const count = Math.ceil(rest.length / columns[0]!)
    const tallest = (each: number) =>
      count * heightOf(rest, each) + count * Math.max(10, each * CAP * (count > 1 ? 0.25 : 0.55)) <= room
    const limit = largest(400, tallest)
    // Beside each other they are far enough apart to be told from one long number.
    const alike = gridOf(rest, 0, width, limit, columns)
    const across = Math.max(1, columns[0]!)
    const wide = (each: number) =>
      Math.max(USUAL, ...rest.map(roomOf)) * each + most(rest.map(({ unit }) => unitWidth(unit, each))) <=
      width / across - (across > 1 ? Math.max(8, each * 0.45) : 0)
    const fitting = largest(limit, wide, 6)
    const even = Array.from({ length: across }, (_, column) => (width * (column + 0.5)) / across)
    const grid = { ...alike, size: fitting, centers: even }
    if (count === 1) {
      const block = heightOf(rest, fitting)
      out.rest = drawGrid(grid, top + (room - block) / 2, 0, width, 0)
    } else {
      const rows = grid.rows.map((row, index): Item => {
        return {
          height: heightOf(row, fitting),
          draw: (y) => {
            const drawn = drawGrid(grid, 0, 0, width, 0)
            const start = index * across
            const from = drawn[start]!.y - fitting * CAP
            for (let at = start; at < start + row.length; at++) out.rest[at] = moved(drawn[at]!, y - from)
          }
        }
      })
      stack(rows)
    }
    return out
  }

  if (lead.show === 'gauge' && !(size === '1x1' && rest.length)) return placeDial(lead)

  const isLevel = lead.show === 'level' && !!lead.hasScale && !(size === '1x1' && rest.length)
  const barHeight = Math.max(12, tile * 0.045)
  const bar: Item = {
    height: barHeight,
    draw: (y) => (out.bar = { x: 0, y, width, height: barHeight, isUpright: false })
  }
  const leadHeight = (each: number) => heightOf([lead], each)
  const leadItem = (each: number, center = middle, share = HALF): Item => ({
    height: leadHeight(each),
    draw: (y) =>
      (out.lead = withWord(
        figure(
          held(endOf(center, [lead], each, share), lead, each, 0, width, share),
          y + each * CAP,
          each,
          lead,
          share
        ),
        lead,
        center
      ))
  })
  const isNarrow = size === '1x1' || size === '1x2'
  const leadRoom = Math.max(roomOf(lead), lead.show === 'level' ? LEVEL : USUAL)
  // A word is no wider than the tile, down to the smallest it is drawn. After that it is the word that gives way.
  const isWordWideEnough = (each: number) => small(each) <= Math.max(SMALLEST, lead.wordLimit)
  const isWideEnough = (each: number) =>
    leadRoom * each + unitWidth(lead.unit, each) <= width * (width > 90 ? 0.86 : 1) && isWordWideEnough(each)
  /** The largest lead that leaves the others their room, with a gap over each part. */
  const leadBeside = (others: number, count: number) =>
    largest(
      400,
      (each) => isWideEnough(each) && leadHeight(each) + others + count * Math.max(10, each * CAP * 0.25) <= room,
      6
    )

  if (size === '1x2' && isLevel) {
    const close = Math.max(10, tile * 0.035)
    const gridFor = (each: number) => (rest.length ? gridOf(rest, 0, width, each * HALF, [1]) : undefined)
    const under = (each: number) => {
      const grid = gridFor(each)
      return leadHeight(each) + (grid ? close + gridHeight(grid, 0.6) : 0) + lines.length * (close + each * 0.3 * CAP)
    }
    // The level keeps a good part of the height, since how full it is says the most.
    const number = largest(
      400,
      (each) => leadRoom * each + unitWidth(lead.unit, each) <= width * 0.9 && under(each) <= room * 0.6,
      6
    )
    const grid = gridFor(number)
    let y = bottom
    const texts = lineItems(number * 0.3)
    for (const text of [...texts].reverse()) {
      y -= text.height
      text.draw(y)
      y -= close
    }
    if (grid) {
      const readings = gridItem(grid, 0.6)
      y -= readings.height
      readings.draw(y)
      y -= close
    }
    leadItem(number).draw(y - leadHeight(number))
    y -= leadHeight(number) + Math.max(12, tile * 0.045)
    out.bar = { x: middle - width / 6, y: 0, width: width / 3, height: Math.max(0, y), isUpright: true }
    return out
  }

  if (!rest.length) {
    if (!isLevel && !lines.length) {
      const share = size === '1x1' ? 0.36 : HALF
      const each = largest(
        400,
        (s) =>
          Math.max(roomOf(lead), USUAL) * s + unitWidth(lead.unit, s, share) <= width * (isNarrow ? 1 : 0.86) &&
          isWordWideEnough(s) &&
          leadHeight(s) <= Math.max(SMALLEST, (tile - 32) * (lead.word ? 0.75 : 0.62)),
        6
      )
      leadItem(each, middle, share).draw(top + (room - leadHeight(each)) / 2)
      return out
    }
    const count = lines.length + (isLevel ? 1 : 0)
    const each = leadBeside((isLevel ? barHeight : 0) + lines.length * Math.max(9, tile * 0.06), count + 1)
    const number = lines.length ? each * 0.86 : each
    stack([leadItem(number), ...(isLevel ? [bar] : []), ...lineItems(number * 0.25)])
    return out
  }

  const hasWords = rest.some(({ word }) => word)
  if (isNarrow) {
    const columns = [1]
    const share = size === '1x1' ? 0.6 : HALF
    const gridFor = (each: number) => gridOf(rest, 0, width, lesser(each, share), columns)
    const lineRoom = lines.length * SMALLEST * CAP
    const each = largest(
      400,
      (s) =>
        isWideEnough(s) &&
        leadHeight(s) + gridHeight(gridFor(s), 0.6) + lineRoom + (2 + lines.length) * Math.max(10, s * CAP * 0.25) <=
          room,
      SMALLEST
    )
    stack([leadItem(each), gridItem(gridFor(each), 0.6), ...lineItems(SMALLEST)])
    return out
  }

  if (size === '2x1' && !hasWords && rest.length <= 2) {
    const others = (isLevel ? barHeight : 0) + lines.length * SMALLEST * CAP
    const count = 1 + (isLevel ? 1 : 0) + lines.length
    const besideOf = (s: number) => lesser(s, 0.4)
    const needed = (values: readonly Value[], s: number) =>
      Math.max(USUAL, ...values.map(roomOf)) * s + most(values.map(({ unit }) => unitWidth(unit, s)))
    const each = largest(
      400,
      (s) =>
        leadHeight(s) + others + count * Math.max(10, s * CAP * 0.25) <= room &&
        leadRoom * s + unitWidth(lead.unit, s) + needed(rest, besideOf(s)) + Math.max(12, s * 0.3) <= width,
      SMALLEST
    )
    // Very long readings get smaller before they touch the lead.
    const beside = largest(
      besideOf(each),
      (s) => leadRoom * each + unitWidth(lead.unit, each) + needed(rest, s) + 8 <= width,
      6
    )
    const signs = rest.some(({ isSigned }) => isSigned) ? MINUS * beside : 0
    const [first, second] = [blockWidth([lead], each), blockWidth(rest, beside)]
    const gap = (width + 20 - first - second - signs) / 3
    const main = leadItem(each, gap - 10 + first / 2)
    const end = endOf(width + 10 - gap - second / 2, rest, beside)
    stack([
      {
        height: main.height,
        draw: (y) => {
          main.draw(y)
          // The first meets the lead's top and the last stands on its line, unless that is too near to tell them apart.
          const apart = rest.length > 1 ? Math.max(each * CAP, beside * CAP * 2.4) : each * CAP
          const base = y + (each * CAP + apart) / 2
          out.rest = rest.map((value, index) =>
            figure(end, index === rest.length - 1 ? base : base - apart + beside * CAP, beside, value)
          )
        }
      },
      ...(isLevel ? [bar] : []),
      ...lineItems(SMALLEST)
    ])
    return out
  }

  // The lead, its bar, and the rest in rows under it.
  const columns =
    size === '2x1' ? [rest.length, 2] : !hasWords ? [2] : rest.length === 4 ? (width >= 280 ? [4, 2] : [2]) : [3, 2]
  const limit = size === '2x1' ? 400 : ((tile - 32) * (hasWords && rest.length < 4 ? 0.46 : 0.42)) / CAP
  const others = (isLevel ? barHeight : 0) + lines.length * SMALLEST * CAP
  const count = 2 + (isLevel ? 1 : 0) + lines.length
  const gridFor = (each: number) => gridOf(rest, 0, width, lesser(each, HALF), columns)
  const each = largest(
    limit,
    (s) =>
      isWideEnough(s) &&
      leadHeight(s) + gridHeight(gridFor(s), 0.95) + others + count * Math.max(8, s * CAP * 0.25) <= room,
    SMALLEST
  )
  stack([leadItem(each), ...(isLevel ? [bar] : []), gridItem(gridFor(each)), ...lineItems(each * 0.25)])
  return out

  function moved(drawn: Figure, by: number): Figure {
    return {
      ...drawn,
      y: drawn.y + by,
      ...(drawn.unit && { unit: { ...drawn.unit, y: drawn.unit.y + by } }),
      ...(drawn.word && { word: { ...drawn.word, y: drawn.word.y + by } })
    }
  }

  function placeDial(main: NonNullable<Content['lead']>): Composition {
    // An open dial ends above the bottom of its circle. An angle's can be the whole of one.
    const tall = main.isAngle ? 1 : 0.92
    // The digits are in the middle of the dial, so a sign takes its room on both sides.
    const needed =
      Math.max(main.widest ?? 0, main.room + (main.isSigned ? 2 * MINUS : 0), numberWidth('888') * 1.2) + sidesOf(main)
    const numberSize = (dial: number) => {
      const inRing = Math.min((dial * (main.isAngle ? 0.66 : 0.6)) / needed, dial * 0.3)
      // A long number in a small tile comes closer to the ring instead of being too small to read.
      return Math.max(inRing, Math.min(SMALLEST, (dial * 0.72) / needed))
    }
    const drawDial = (center: number, y: number, dial: number) => {
      const s = numberSize(dial)
      const unitSize = Math.max(dial < 70 ? 10 : SMALLEST, s * 0.32)
      const gap = s * CAP * 0.38
      const block = s * CAP + (main.unit ? gap + unitSize * CAP : 0)
      const base = y + dial / 2 - block / 2 + s * CAP
      out.dial = {
        x: center - dial / 2,
        y,
        size: dial,
        ...(!main.isAngle && dial >= 104 && { ends: Math.max(11, dial * 0.07) })
      }
      out.lead = {
        x: center + (main.room * s) / 2,
        y: base,
        size: s,
        ...(main.unit && { unit: { x: center, y: base + gap + unitSize * CAP, size: unitSize, isCentered: true } })
      }
    }
    const textItems = lineItems(SMALLEST)
    const textRoom = sum(textItems.map((item) => item.height + 8))
    const drawTexts = () => {
      let y = bottom - textRoom + 8
      for (const item of textItems) {
        item.draw(y)
        y += item.height + 8
      }
    }
    const from = -1
    if (!rest.length) {
      const dial = Math.max(1, Math.min(width, (bottom - from - textRoom) / tall))
      drawDial(middle, from + (bottom - from - textRoom - dial * tall) / 2, dial)
      drawTexts()
      return out
    }
    if (size === '2x1') {
      const dial = Math.max(1, Math.min((bottom - from - textRoom) / tall, width * 0.56))
      const center = dial / 2 - dial * 0.05
      drawDial(center, from + (bottom - from - textRoom - dial * tall) / 2, dial)
      const left = center + dial * 0.45
      const across = width - left
      const high = bottom - from - textRoom
      const s = largest(
        Math.max(READABLE, numberSize(dial) * HALF),
        (each) =>
          Math.max(...rest.map((value) => columnWidth([value], each, 0))) <= across &&
          rest.length * heightOf(rest, each) * 1.3 <= high,
        6
      )
      const each = heightOf(rest, s)
      const gap = Math.min(each * 0.6, (high - rest.length * each) / Math.max(1, rest.length))
      let y = from + high / 2 - (rest.length * each + (rest.length - 1) * gap) / 2
      const right = left + across / 2
      out.rest = rest.map((value) => {
        const drawn = withWord(figure(endOf(right, rest, s), y + s * CAP, s, value), value, right)
        y += each + gap
        return drawn
      })
      drawTexts()
      return out
    }
    // The dial is as large as the readings under it leave, and its number is at least twice theirs.
    const columnsUnder = isNarrowTile() ? [1] : rest.length === 4 ? (width >= 280 ? [4, 2] : [2]) : [3, 2]
    const share = isNarrowTile() ? 0.6 : 1.1
    const under = (each: number) => {
      const grid = gridOf(rest, 0, width, each, columnsUnder)
      const high = gridHeight(grid, share)
      const least = Math.max(14, tile * 0.05)
      const left = bottom - from - textRoom - high - least
      return { grid, high, dial: Math.max(1, Math.min(width, left / tall)), spare: 0, least }
    }
    let each = 60
    let next = under(each)
    while (next.grid.size > READABLE && next.grid.size > numberSize(next.dial) * HALF) {
      each = Math.max(READABLE, Math.min(each, next.grid.size) - 0.5)
      next = under(each)
    }
    const { grid, high, dial, least } = next
    const spare = Math.max(0, (bottom - from - textRoom - high - least - dial * tall) / 3)
    drawDial(middle, from + spare, dial)
    out.rest = drawGrid(grid, bottom - textRoom - high - spare, 0, width, share)
    drawTexts()
    return out
  }

  function isNarrowTile() {
    return size === '1x1' || size === '1x2'
  }
}

/** One more digit than a number has is the most room it keeps, so a short one is never far from the middle. */
export const SPARE = DIGIT * 1.1
