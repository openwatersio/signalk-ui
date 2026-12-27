import { useContext, useEffect, useRef, useState } from 'react'
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import { request } from '@/server/http'
import { queries } from '@/server/queries'
import type { Method } from './types'

/** How many stretches of time a graph is made of, whatever its span. */
export const POINTS = 120
/** How long one stretch of what this session has seen is, in milliseconds: the shortest a graph draws. */
const STEP = 30_000
/** How far back what this session has seen is kept: the longest a graph goes. */
const KEEP = 7 * 86_400_000
/** How often a value that isn't changing is noted again, so a steady hour is a line and not a gap. */
const NOTE_EVERY = 10_000
/** The least time between two questions to the server about one graph. */
const ASK_EVERY = 60_000

interface Stretch {
  at: number
  min: number
  max: number
  sum: number
  count: number
}

/** What this session has seen of each value a graph shows, by path and source. Gone when the page is. */
const seen = new Map<string, Stretch[]>()

const keyOf = (path: string, source?: string) => (source ? `${path}|${source}` : path)

/** Notes a value as seen now. */
export function remember(path: string, source: string | undefined, value: number, at = Date.now()) {
  const key = keyOf(path, source)
  const list = seen.get(key) ?? []
  if (!seen.has(key)) seen.set(key, list)
  const start = Math.floor(at / STEP) * STEP
  const last = list.at(-1)
  if (last && start < last.at) return
  if (last?.at === start) {
    last.min = Math.min(last.min, value)
    last.max = Math.max(last.max, value)
    last.sum += value
    last.count += 1
    return
  }
  list.push({ at: start, min: value, max: value, sum: value, count: 1 })
  while (list[0]!.at < start - KEEP) list.shift()
}

/** Forgets everything, for a test that starts afresh. */
export const forget = () => seen.clear()

/** Puts values that fall in one stretch together, as a method does. */
class Gathered {
  private min = Infinity
  private max = -Infinity
  private sum = 0
  private count = 0
  add(min: number, max: number, sum: number, count: number) {
    this.min = Math.min(this.min, min)
    this.max = Math.max(this.max, max)
    this.sum += sum
    this.count += count
  }
  as(method: Method) {
    if (!this.count) return undefined
    return method === 'min' ? this.min : method === 'max' ? this.max : this.sum / this.count
  }
}

const gather = (count: number) => Array.from({ length: count }, () => new Gathered())

/** What this session has seen of a value, as one number for each stretch from `from`. */
function seenOf(line: Line, from: number, step: number) {
  const stretches = gather(POINTS)
  for (const each of seen.get(keyOf(line.path, line.source)) ?? [])
    stretches[Math.floor((each.at - from) / step)]?.add(each.min, each.max, each.sum, each.count)
  return stretches.map((each) => each.as(line.method))
}

export interface Line {
  path: string
  source?: string
  method: Method
  /** What the boat reports now, when it is a number that is still heard. */
  value?: number
  /** A made-up past, oldest first, drawn in place of the real one. */
  past?: readonly number[]
}

/** The History API's answer to a question about values. */
interface Answer {
  values?: unknown
  data?: unknown
}

/** A line as the History API names it: `path:method`, and `|source` for one source's reading. */
const expressionOf = ({ path, method, source }: Line) => `${path}:${method}${source ? `|${source}` : ''}`

/** The History API's rows as one number for each stretch and line. A line the answer doesn't hold has none. */
function answered(answer: Answer | undefined, lines: readonly Line[], from: number, step: number) {
  const named = Array.isArray(answer?.values) ? answer.values : []
  const rows = Array.isArray(answer?.data) ? answer.data : []
  return lines.map((line) => {
    // The answer says which column is which, and a provider may leave one out.
    const column = named.findIndex(
      (each: { path?: unknown; method?: unknown }) => each?.path === line.path && each.method === line.method
    )
    const stretches = gather(POINTS)
    if (column >= 0)
      for (const row of rows) {
        if (!Array.isArray(row)) continue
        const value: unknown = row[column + 1]
        const at = typeof row[0] === 'string' ? Date.parse(row[0]) : NaN
        if (typeof value === 'number' && Number.isFinite(value))
          stretches[Math.floor((at - from) / step)]?.add(value, value, value, 1)
      }
    return stretches.map((each) => each.as(line.method))
  })
}

/** A client for a tile drawn outside the app, where nothing is asked of a server. */
const NOWHERE = new QueryClient()

export interface Graphed {
  /** When the first stretch starts, and how long each is, in milliseconds. */
  from: number
  step: number
  /** One number for each stretch of each line, and none where nothing is known. */
  lines: (number | undefined)[][]
}

/**
 * The past of a graph's lines over a span, in seconds: from the server's History API where a provider is installed,
 * and what this session has seen wherever that has nothing. See "Graphs" in docs/specs/widgets.md.
 */
export function useGraph(lines: readonly Line[], span: number): Graphed {
  const [now, setNow] = useState(() => Date.now())
  const latest = useRef(lines)
  const note = () => {
    for (const { path, source, value } of latest.current) if (value !== undefined) remember(path, source, value)
  }
  // Every change is noted as it is drawn, so a gust between two looks at the clock still counts.
  useEffect(() => {
    latest.current = lines.filter(({ past }) => !past)
    note()
  })
  useEffect(() => {
    const timer = setInterval(() => {
      note()
      setNow(Date.now())
    }, NOTE_EVERY)
    return () => clearInterval(timer)
  }, [])

  const step = (span * 1000) / POINTS
  // The window ends with the stretch that now is in, so it moves a whole stretch at a time.
  const from = (Math.floor(now / step) + 1) * step - span * 1000
  const client = useContext(QueryClientContext)
  const provider = useQuery({ ...queries.history, enabled: false }, client ?? NOWHERE).data?.defaultId
  const asked = [...new Set(lines.filter(({ past }) => !past).map(expressionOf))].join(',')
  const { data } = useQuery(
    {
      queryKey: ['history', 'values', provider, asked, span],
      queryFn: ({ signal }) =>
        request<Answer>(
          `/signalk/v2/api/history/values?paths=${encodeURIComponent(asked)}&duration=${span}&resolution=${span / POINTS}`,
          { signal }
        ),
      // Only a provider can answer, and the server has said whether there is one.
      enabled: !!client && !!provider && !!asked,
      refetchInterval: Math.max(ASK_EVERY, step),
      staleTime: ASK_EVERY,
      // What this session has seen stands in for an answer that doesn't come.
      retry: false
    },
    client ?? NOWHERE
  )
  const past = answered(data, lines, from, step)
  return {
    from,
    step,
    lines: lines.map((line, index) => {
      // Spread over the whole span, so a picture looks the same whenever it is drawn.
      if (line.past) {
        const { past } = line
        return Array.from({ length: POINTS }, (_, at) => past[Math.round((at / (POINTS - 1)) * (past.length - 1))])
      }
      const own = seenOf(line, from, step)
      const values = past[index]!.map((value, at) => value ?? own[at])
      // What is reported now is in the newest stretch before it is noted, so a line is never behind its number.
      const newest = values.at(-1)
      if (line.value !== undefined)
        values[POINTS - 1] =
          newest === undefined || line.method === 'average'
            ? (newest ?? line.value)
            : Math[line.method](newest, line.value)
      return values
    })
  }
}
