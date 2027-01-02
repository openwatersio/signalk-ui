import type { Range } from '@/data/angles'

/* The shape of a graph's lines: which points a line is drawn through, the axis they are on, and the curve between them. */

const TURN = 2 * Math.PI
/**
 * How long a time with nothing known in it a line is still drawn across, in milliseconds, since a tank may report only
 * every few minutes. No more than a quarter of the graph, or one of a few minutes would never show a gap. One too short
 * to see at the size of the graph is crossed too, however long it is.
 */
const BRIDGE = 300_000

/** One number for each stretch of time, and none where nothing is known. */
export type Series = readonly (number | undefined)[]

/** What is known of one line's past: the average of each stretch, and for the first line how low and how high it went. */
export interface Past {
  average: Series
  min?: Series
  max?: Series
}

export interface Point {
  /** Where it is in time, counted in stretches from the oldest. */
  at: number
  value: number
  low: number
  high: number
}

/** A line, in the parts that nothing known divides it into. */
export type Drawn = Point[][]

const nearest = (angle: number, to: number) => angle + TURN * Math.round((to - angle) / TURN)

/** An angle's past counted on past a full turn, so that one crossing north or astern doesn't jump to the other end of the axis. */
export function untwisted({ average, min, max }: Past): Past {
  let last: number | undefined
  const turned = average.map((angle) => {
    if (angle === undefined) return undefined
    last = last === undefined ? angle : nearest(angle, last)
    return last
  })
  const beside = (series?: Series) =>
    series?.map((angle, index) => {
      const [low, high, middle] = [min?.[index], max?.[index], turned[index]]
      if (angle === undefined || middle === undefined || low === undefined || high === undefined) return undefined
      // Either side of the place where the numbers start again, the least and the most say nothing of how far it swung.
      return high - low > Math.PI ? undefined : nearest(angle, middle)
    })
  return { average: turned, min: beside(min), max: beside(max) }
}

/**
 * A line's points, each made from as many stretches as `per` says, so a curve isn't drawn through more points than it
 * has room for. Which stretches go together depends on the time alone, so a line keeps its shape as it moves along.
 */
export function pointsOf({ average, min, max }: Past, from: number, step: number, per: number): Drawn {
  const parts: Drawn = []
  const first = Math.round(from / step)
  const bridge = Math.max(Math.min(BRIDGE, (average.length * step) / 4), per * step)
  let last = -Infinity
  let group: number | undefined
  let count = 0
  average.forEach((value, index) => {
    if (value === undefined) return
    const isApart = (index - last - 1) * step > bridge
    if (isApart) parts.push([])
    const part = parts.at(-1)!
    const own = Math.floor((first + index) / per)
    const low = Math.min(value, min?.[index] ?? value)
    const high = Math.max(value, max?.[index] ?? value)
    const point = part.at(-1)
    if (point && own === group) {
      count += 1
      point.at += (index - point.at) / count
      point.value += (value - point.value) / count
      point.low = Math.min(point.low, low)
      point.high = Math.max(point.high, high)
    } else {
      part.push({ at: index, value, low, high })
      count = 1
    }
    group = own
    last = index
  })
  // The line ends at now, at the number the widget says.
  const newest = average.at(-1)
  if (newest !== undefined) Object.assign(parts.at(-1)!.at(-1)!, { at: average.length - 1, value: newest })
  return parts
}

export interface Axis extends Range {
  /** The numbers at its two ends, which the axis itself goes a little past. */
  ends: [least: number, most: number]
  /** The line down the middle, dead ahead or astern, when an angle has been on both sides of it. */
  middle?: number
  /** It runs from the most to the least, so that port is on the left. */
  isTurned?: boolean
}

const each = (lines: readonly Drawn[]) => lines.flat(2)

/** The axis that a graph's lines are on. */
export function axisOf(lines: readonly Drawn[], isSided = false): Axis {
  const points = each(lines)
  if (!points.length) return { lower: 0, upper: 1, ends: [0, 0] }
  const least = Math.min(...points.map(({ low }) => low))
  const most = Math.max(...points.map(({ high }) => high))
  if (isSided) {
    const [from, to] = [Math.floor(least / Math.PI) + 1, Math.ceil(most / Math.PI) - 1]
    if (from === to) {
      const middle = from * Math.PI
      const reach = Math.max(most - middle, middle - least)
      return {
        lower: middle - reach * 1.05,
        upper: middle + reach * 1.05,
        ends: [middle - reach, middle + reach],
        middle,
        // Around astern, what is past half a turn is to port.
        isTurned: from % 2 !== 0
      }
    }
  }
  // A line that never moves sits in the middle, with as much room around it as its own size.
  const spread = most - least || Math.abs(most) * 0.1 || 1
  return { lower: least - spread * 0.05, upper: most + spread * 0.05, ends: [least, most] }
}

/**
 * The lines of a graph and their axis. Angles are drawn without a jump where their numbers start again, unless they
 * have been around by more than a turn: then the axis is the whole circle.
 */
export function shapeOf(
  pasts: readonly Past[],
  {
    from,
    step,
    per,
    isAngle,
    isSided
  }: { from: number; step: number; per: number; isAngle?: boolean; isSided?: boolean }
): { lines: Drawn[]; axis: Axis } {
  const draw = (past: Past) => pointsOf(past, from, step, per)
  if (!isAngle) {
    const lines = pasts.map(draw)
    return { lines, axis: axisOf(lines) }
  }
  const [first, ...others] = pasts.map((past) => draw(untwisted(past)))
  const near = first?.at(-1)?.at(-1)?.value ?? 0
  const moved = (line: Drawn, by: number): Drawn =>
    line.map((part) =>
      part.map(({ at, value, low, high }) => ({ at, value: value + by, low: low + by, high: high + by }))
    )
  // Further lines are counted from the same turn as the first.
  const lines = [
    ...(first ? [first] : []),
    ...others.map((line) => {
      const own = line.at(-1)?.at(-1)?.value ?? near
      return moved(line, nearest(own, near) - own)
    })
  ]
  const points = each(lines)
  const reach = Math.max(...points.map(({ high }) => high)) - Math.min(...points.map(({ low }) => low))
  if (!(reach > TURN)) return { lines, axis: axisOf(lines, isSided) }
  const lower = isSided ? -Math.PI : 0
  const around = lines.map((line) =>
    line.flatMap((part) => {
      const parts: Drawn = []
      let last: number | undefined
      for (const { at, value: counted } of part) {
        const value = counted - TURN * Math.floor((counted - lower) / TURN)
        if (last === undefined || Math.abs(value - last) > Math.PI) parts.push([])
        parts.at(-1)!.push({ at, value, low: value, high: value })
        last = value
      }
      return parts
    })
  )
  const upper = lower + TURN
  return { lines: around, axis: { lower, upper, ends: [lower, upper], ...(isSided && { middle: 0 }) } }
}

/** Where a point is drawn, from its place in time and its value. */
export type Place = (at: number, value: number) => readonly [x: number, y: number]

/**
 * How steep a curve is at each of its points, so that it is smooth and never goes past the readings it joins: it is
 * level at every peak and dip. After Steffen, "A simple method for monotonic interpolation in one dimension" (1990).
 */
function slopesOf(points: readonly Point[], of: (point: Point) => number) {
  const gaps = points.slice(1).map((point, index) => point.at - points[index]!.at)
  const steps = points.slice(1).map((point, index) => (of(point) - of(points[index]!)) / gaps[index]!)
  const last = steps.length - 1
  return points.map((_, index) => {
    if (index === 0) return steps[0]!
    if (index > last) return steps[last]!
    const [before, after] = [steps[index - 1]!, steps[index]!]
    const [wide, next] = [gaps[index - 1]!, gaps[index]!]
    const across = (before * next + after * wide) / (wide + next)
    return (Math.sign(before) + Math.sign(after)) * Math.min(Math.abs(before), Math.abs(after), Math.abs(across) / 2)
  })
}

/** A smooth line through points as an SVG path, without its first move, and the place it starts. */
function through(points: readonly Point[], of: (point: Point) => number, place: Place, isBack = false) {
  const at = (when: number, value: number) =>
    place(when, value)
      .map((each) => each.toFixed(1))
      .join(' ')
  const slopes = slopesOf(points, of)
  const pieces = points.slice(1).map((end, index) => {
    const start = points[index]!
    const third = (end.at - start.at) / 3
    const near = at(start.at + third, of(start) + slopes[index]! * third)
    const far = at(end.at - third, of(end) - slopes[index + 1]! * third)
    return isBack ? `C${far} ${near} ${at(start.at, of(start))}` : `C${near} ${far} ${at(end.at, of(end))}`
  })
  const start = isBack ? points.at(-1)! : points[0]!
  return `${at(start.at, of(start))}${(isBack ? pieces.reverse() : pieces).join('')}`
}

/** A line as an SVG path. A point alone between two gaps is a dot. */
export const pathOf = (line: Drawn, place: Place) =>
  line.map((part) => `M${through(part, ({ value }) => value, place)}${part.length === 1 ? 'h0.01' : ''}`).join('')

/** The room between the lowest and the highest a line went, as an SVG path. */
export const bandOf = (line: Drawn, place: Place) =>
  line
    .filter((part) => part.length > 1)
    .map((part) => `M${through(part, ({ high }) => high, place)}L${through(part, ({ low }) => low, place, true)}Z`)
    .join('')
