/**
 * What this page has seen of the values a graph shows, kept while someone is signed in and gone with the page. It
 * stands in for the server's history where there is none. See "Graphs" in docs/specs/widgets.md.
 */

/**
 * How long one stretch of it is, and how far back it is kept, in milliseconds. A graph of a few minutes draws shorter
 * stretches than a week of them could be kept in, so the last hour is kept a second time, in stretches as short as a
 * graph of five minutes draws.
 */
const FINE = { step: 2_500, keep: 3_600_000 }
const COARSE = { step: 30_000, keep: 7 * 86_400_000 }

/** Which of the History API's aggregates of a stretch of time to give. */
export type Aggregate = 'average' | 'min' | 'max'

/** Values that fall in one stretch of time, put together so that any aggregate of them can be given. */
export class Gathered {
  min = Infinity
  max = -Infinity
  sum = 0
  /** For an angle, whose average is the direction of these two sums. */
  sin = 0
  cos = 0
  count = 0

  constructor(readonly at = 0) {}

  note(value: number) {
    this.add({ min: value, max: value, sum: value, sin: Math.sin(value), cos: Math.cos(value), count: 1 })
  }

  add({ min, max, sum, sin, cos, count }: Pick<Gathered, 'min' | 'max' | 'sum' | 'sin' | 'cos' | 'count'>) {
    this.min = Math.min(this.min, min)
    this.max = Math.max(this.max, max)
    this.sum += sum
    this.sin += sin
    this.cos += cos
    this.count += count
  }

  /**
   * One number for the stretch, or none when it holds nothing. An angle's average is its mean direction, as the
   * History API has it: 359° and 1° come to 0°, and directions that cancel have none.
   */
  as(aggregate: Aggregate, isAngle = false) {
    if (!this.count) return undefined
    if (aggregate !== 'average') return this[aggregate]
    if (!isAngle) return this.sum / this.count
    if (Math.hypot(this.sin, this.cos) / this.count < 1e-9) return undefined
    const mean = Math.atan2(this.sin, this.cos)
    // In the convention its values came in: from zero all the way around, or either side of zero.
    return mean < 0 && this.min >= 0 ? mean + 2 * Math.PI : mean
  }
}

const seen = new Map<string, Gathered[]>()

const keyOf = ({ step }: typeof FINE, path: string, source?: string) => `${step}|${path}|${source ?? ''}`

/** Notes a value as seen now. */
export function remember(path: string, source: string | undefined, value: number, at = Date.now()) {
  for (const kept of [FINE, COARSE]) {
    const key = keyOf(kept, path, source)
    const list = seen.get(key) ?? []
    if (!seen.has(key)) seen.set(key, list)
    const start = Math.floor(at / kept.step) * kept.step
    const last = list.at(-1)
    if (last && start < last.at) continue
    if (last?.at !== start) {
      list.push(new Gathered(start))
      while (list[0]!.at < start - kept.keep) list.shift()
    }
    list.at(-1)!.note(value)
  }
}

/** What was seen of a value from a time on, as `count` stretches of `step` milliseconds each. */
export function seenOf(path: string, source: string | undefined, from: number, step: number, count: number) {
  const stretches = Array.from({ length: count }, () => new Gathered())
  const list = seen.get(keyOf(step < COARSE.step ? FINE : COARSE, path, source)) ?? []
  // The list is in order of time, and a week of it is long: start where the span does.
  let [low, high] = [0, list.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (list[middle]!.at < from) low = middle + 1
    else high = middle
  }
  for (let index = low; index < list.length; index++) {
    const each = list[index]!
    stretches[Math.floor((each.at - from) / step)]?.add(each)
  }
  return stretches
}

/** Forgets everything: what one person could see isn't for the next. */
export const forget = () => seen.clear()
