import type { Axis, Drawn, Point } from './curve'
import { POINTS } from './history'

/* What a graph looks like on its way from one reading to the next. */

const TURN = 2 * Math.PI
const NOW = POINTS - 1

/** Everything a graph's drawing follows from, apart from its size. */
export interface Scene {
  /** What it is a drawing of, and how. One that changes isn't a new reading, and nothing glides to it. */
  key: string
  /** When the span starts, and how long one of its stretches is, in milliseconds. */
  from: number
  step: number
  /** How many stretches make a point. */
  per: number
  isAngle: boolean
  lines: Drawn[]
  axis: Axis
}

const newestOf = (line?: Drawn) => line?.at(-1)?.at(-1)
/** Whether the axis is the whole circle, on which an angle starts again and isn't counted on. */
const isWhole = ({ isAngle, axis }: Scene) => isAngle && Math.abs(axis.upper - axis.lower - TURN) < 1e-9
const isAtNow = (line?: Drawn) => newestOf(line)?.at === NOW
const mix = (from: number, to: number, share: number) => from + (to - from) * share

/** A line's value at a time between two of its points, and none where it has a gap or ends. */
function valueAt(line: Drawn, at: number): Point | undefined {
  for (const part of line) {
    const next = part.findIndex((point) => point.at >= at)
    if (next < 0) continue
    const [before, after] = [part[next - 1], part[next]!]
    if (after.at === at) return after
    if (!before) return undefined
    const share = (at - before.at) / (after.at - before.at)
    return {
      at,
      value: mix(before.value, after.value, share),
      low: mix(before.low, after.low, share),
      high: mix(before.high, after.high, share)
    }
  }
  return undefined
}

/**
 * The drawing at each moment from one scene to the next: 0 is the first and 1 the next. None when the next isn't just
 * a reading later, such as after a lost connection, another span, or history that has come from the server.
 */
export function between(last: Scene | undefined, next: Scene): ((share: number) => Scene) | undefined {
  if (!last || last.key !== next.key || !!last.axis.isTurned !== !!next.axis.isTurned) return undefined
  if (isWhole(last) !== isWhole(next)) return undefined
  /** How far the time has moved on, in stretches. */
  const shift = (next.from - last.from) / next.step
  if (shift < 0 || shift > 2 * next.per) return undefined
  const isLater = next.lines.every((line, index) => {
    const old = last.lines[index]
    if (!old || isAtNow(line) !== isAtNow(old)) return false
    const [start, oldStart] = [line[0]?.[0]?.at, old[0]?.[0]?.at]
    // Something known from further back than before, or for the first time.
    return start === undefined || (oldStart !== undefined && start + shift > oldStart - 2 * next.per)
  })
  if (!isLater) return undefined

  // An angle may now be counted from another turn.
  const [newest, oldest] = [newestOf(next.lines[0])?.value, newestOf(last.lines[0])?.value]
  const turned =
    next.isAngle && !isWhole(next) && newest !== undefined && oldest !== undefined
      ? TURN * Math.round((newest - oldest) / TURN)
      : 0
  /** Where each point was. One that wasn't anywhere comes in where it belongs. */
  const were = next.lines.map((line, index) =>
    line.map((part) =>
      part.map((point) => {
        const old = last.lines[index]!
        const was = point.at === NOW ? newestOf(old) : valueAt(old, point.at + shift)
        if (!was) return point
        const [value, low, high] = [was.value + turned, was.low + turned, was.high + turned]
        return next.isAngle && Math.abs(value - point.value) > Math.PI ? point : { at: point.at, value, low, high }
      })
    )
  )
  return (share) => {
    if (share === 1) return next
    const left = shift * (1 - share)
    return {
      ...next,
      from: next.from - left * next.step,
      axis: {
        ...next.axis,
        lower: mix(last.axis.lower + turned, next.axis.lower, share),
        upper: mix(last.axis.upper + turned, next.axis.upper, share)
      },
      lines: next.lines.map((line, index) =>
        line
          .map((part, which) =>
            part.flatMap((point, place) => {
              const was = were[index]![which]![place]!
              // The newest stays at now while the rest moves along, and what hasn't left now yet is still part of it.
              const at = point.at === NOW ? NOW : point.at + left
              if (at >= NOW && point.at !== NOW && isAtNow(line)) return []
              return [
                {
                  at,
                  value: mix(was.value, point.value, share),
                  low: mix(was.low, point.low, share),
                  high: mix(was.high, point.high, share)
                }
              ]
            })
          )
          // A part that was one point, which hasn't left now yet.
          .filter((part) => part.length)
      )
    }
  }
}
