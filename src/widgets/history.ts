import { useContext, useEffect, useRef, useState } from 'react'
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import { Gathered, remember, seenOf } from '@/data/seen'
import { request, ServerError } from '@/server/http'
import { queries } from '@/server/queries'
import type { Method } from './types'

/** How many stretches of time a graph is made of, whatever its span. */
export const POINTS = 120
/** How often a value that isn't changing is noted again, so a steady hour is a line and not a gap. */
const NOTE_EVERY = 10_000
/** The least time between two questions to the server about one graph. */
const ASK_EVERY = 60_000
/** What a server answers that has no History API, or no provider behind it. */
const NO_HISTORY = [404, 501]

export interface Line {
  path: string
  source?: string
  method: Method
  /** Its value is an angle, whose average is a direction. */
  isAngle?: boolean
  /** What the boat reports now, when it is a number that is still heard over a connection that is up. */
  value?: number
  /** A made-up past, oldest first, drawn in place of the real one. */
  past?: readonly number[]
}

/** The History API's answer to a question about values. */
interface Answer {
  values?: unknown
  data?: unknown
}
interface Named {
  path?: unknown
  method?: unknown
  $source?: unknown
}

/** A line as the History API names it: `path:method`, and `|source` for one source's reading. */
const expressionOf = ({ path, method, source }: Line) => `${path}:${method}${source ? `|${source}` : ''}`

/**
 * The History API's rows as the stretches of each line. The answer has a column for each thing asked, in the order
 * asked, and names each. A line whose column isn't the one it asked for has nothing, so no line draws another's.
 */
function answered(
  answer: Answer | undefined,
  lines: readonly Line[],
  asked: readonly string[],
  from: number,
  step: number
) {
  const named: Named[] = Array.isArray(answer?.values) ? answer.values : []
  const rows = Array.isArray(answer?.data) ? answer.data : []
  return lines.map((line) => {
    const isOwn = (each?: Named) =>
      each?.path === line.path &&
      each.method === line.method &&
      // A provider that says whose reading a column is must say the one asked for.
      (each.$source === undefined || each.$source === line.source)
    const place = asked.indexOf(expressionOf(line))
    const column = isOwn(named[place]) ? place : -1
    const stretches = Array.from({ length: POINTS }, () => new Gathered())
    if (column >= 0)
      for (const row of rows) {
        if (!Array.isArray(row)) continue
        const value: unknown = row[column + 1]
        const at = typeof row[0] === 'string' ? Date.parse(row[0]) : NaN
        if (typeof value === 'number' && Number.isFinite(value)) stretches[Math.floor((at - from) / step)]?.note(value)
      }
    return stretches
  })
}

/** A client for a tile drawn outside the app, where nothing is asked of a server. */
const NOWHERE = new QueryClient()

export interface Graphed {
  /** When the first stretch starts, and how long each is, in milliseconds. */
  from: number
  step: number
  /** When it was worked out, which is where the newest stretch ends. */
  now: number
  /** One number for each stretch of each line, and none where nothing is known. */
  lines: (number | undefined)[][]
}

/** Both of two numbers put together as an aggregate does, or the one there is. */
const both = (method: Method, one?: number, other?: number) =>
  one === undefined || other === undefined || method === 'average' ? (one ?? other) : Math[method](one, other)

/**
 * The past of a graph's lines over a span, in seconds: from the server's History API where a provider is installed,
 * and what this page has seen wherever that has nothing. See "Graphs" in docs/specs/widgets.md.
 */
export function useGraph(lines: readonly Line[], span: number): Graphed {
  const [now, setNow] = useState(() => Date.now())
  const real = lines.filter(({ past }) => !past)
  const latest = useRef(real)
  /** What was last noted of each line, so that drawing again without news isn't counted as a reading. */
  const noted = useRef(new Map<string, number>())
  const note = (isNews: boolean) => {
    for (const line of latest.current) {
      const { path, source, value } = line
      const key = expressionOf(line)
      if (value === undefined || (isNews && noted.current.get(key) === value)) continue
      noted.current.set(key, value)
      remember(path, source, value)
    }
  }
  // Every change is noted as it is drawn, so a gust between two looks at the clock still counts.
  useEffect(() => {
    latest.current = real
    note(true)
  })
  useEffect(() => {
    const timer = setInterval(() => {
      note(false)
      setNow(Date.now())
    }, NOTE_EVERY)
    return () => clearInterval(timer)
  }, [])

  const step = (span * 1000) / POINTS
  // The window ends with the stretch that now is in, so it moves a whole stretch at a time.
  const from = (Math.floor(now / step) + 1) * step - span * 1000
  const client = useContext(QueryClientContext)
  // Only an admin's connection is told which providers there are, and only by a server new enough to say.
  const providers = useQuery({ ...queries.history, enabled: false }, client ?? NOWHERE).data
  const asked = [...new Set(real.map(expressionOf))]
  const { data } = useQuery(
    {
      queryKey: ['history', 'values', providers?.defaultId, asked.join(','), span],
      queryFn: ({ signal }) =>
        request<Answer>(
          `/signalk/v2/api/history/values?paths=${encodeURIComponent(asked.join(','))}&duration=${span}&resolution=${span / POINTS}`,
          { signal }
        ),
      // A server that has said it has no provider isn't asked. One that hasn't said is, and says so in its answer.
      enabled: !!client && asked.length > 0 && (!providers || !!providers.defaultId),
      // A server that answers that it keeps no history isn't asked again. Any other failure can pass.
      refetchInterval: ({ state: { error } }) =>
        error instanceof ServerError && NO_HISTORY.includes(error.status) ? false : Math.max(ASK_EVERY, step),
      staleTime: ASK_EVERY,
      retry: false
    },
    client ?? NOWHERE
  )
  const past = answered(data, real, asked, from, step)
  return {
    from,
    step,
    now,
    lines: lines.map((line) => {
      // Spread over the whole span, so a picture looks the same whenever it is drawn.
      if (line.past) {
        const { past } = line
        return Array.from({ length: POINTS }, (_, at) => past[Math.round((at / (POINTS - 1)) * (past.length - 1))])
      }
      const told = past[real.indexOf(line)]!
      const own = seenOf(line.path, line.source, from, step, POINTS)
      const values = told.map((stretch, at) =>
        // The most and the least of a stretch are of everything known about it, from either.
        both(line.method, stretch.as(line.method, line.isAngle), own[at]!.as(line.method, line.isAngle))
      )
      // What is reported now is in the newest stretch before it is noted, so a line is never behind its number.
      values[POINTS - 1] = both(line.method, values[POINTS - 1], line.value)
      return values
    })
  }
}
