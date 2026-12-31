/**
 * What this page has seen of the values a graph shows, kept while someone is signed in and gone with the page. It
 * stands in for the server's history where there is none. See "Graphs" in docs/specs/widgets.md.
 */

/** How long one stretch of it is, in milliseconds: the shortest a graph draws. */
export const STEP = 30_000
/** How far back it is kept: the longest a graph goes. */
const KEEP = 7 * 86_400_000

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

const keyOf = (path: string, source?: string) => (source ? `${path}|${source}` : path)

/** Notes a value as seen now. */
export function remember(path: string, source: string | undefined, value: number, at = Date.now()) {
  const key = keyOf(path, source)
  const list = seen.get(key) ?? []
  if (!seen.has(key)) seen.set(key, list)
  const start = Math.floor(at / STEP) * STEP
  const last = list.at(-1)
  if (last && start < last.at) return
  if (last?.at !== start) {
    list.push(new Gathered(start))
    while (list[0]!.at < start - KEEP) list.shift()
  }
  list.at(-1)!.note(value)
}

/** What was seen of a value from a time on, as `count` stretches of `step` milliseconds each. */
export function seenOf(path: string, source: string | undefined, from: number, step: number, count: number) {
  const stretches = Array.from({ length: count }, () => new Gathered())
  const list = seen.get(keyOf(path, source)) ?? []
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
