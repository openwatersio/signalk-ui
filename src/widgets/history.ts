import { useContext, useEffect, useRef, useState } from 'react'
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import { Gathered, remember, seenOf, type Aggregate } from '@/data/seen'
import { request, ServerError } from '@/server/http'
import { queries } from '@/server/queries'
import type { Past } from './curve'

/** How many stretches of time a graph is made of, whatever its span. */
export const POINTS = 120
/** The longest between two looks at the clock, when a value that isn't changing is noted again so it is a line and not a gap. */
const NOTE_EVERY = 10_000
/** The least time between two questions to the server about one graph. */
const ASK_EVERY = 60_000
/** What a server answers that has no History API, or no provider behind it. */
const NO_HISTORY = [404, 501]

export interface Line {
  path: string
  source?: string
  /** Its value is an angle, whose average is a direction. */
  isAngle?: boolean
  /** What the boat reports now, when it is a number that is still heard over a connection that is up. */
  value?: number
  /** Made-up readings, oldest first, drawn in place of the real ones and spread over the whole span. */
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

/** One thing asked of the History API: an aggregate of one line. */
interface Asked extends Line {
  method: Aggregate
}

/** What the History API is asked for, as it names it: `path:method`, and `|source` for one source's reading. */
const expressionOf = ({ path, source }: Line, method: Aggregate) => `${path}:${method}${source ? `|${source}` : ''}`

/** The graph's own line has the least and the most of each stretch drawn around its average, and any other its average alone. */
const methodsOf = (index: number): Aggregate[] => (index ? ['average'] : ['average', 'min', 'max'])

const empty = () => Array.from({ length: POINTS }, () => new Gathered())

/**
 * The History API's rows as the stretches of each thing asked. The answer has a column for each, in the order asked,
 * and names each. One whose column isn't what it asked for has nothing, so no line draws another's.
 */
function answered(answer: Answer | undefined, asked: ReadonlyMap<string, Asked>, from: number, step: number) {
  const named: Named[] = Array.isArray(answer?.values) ? answer.values : []
  const rows = Array.isArray(answer?.data) ? answer.data : []
  return new Map(
    [...asked].map(([expression, { path, method, source }], column) => {
      const own = named[column]
      const isOwn =
        own?.path === path &&
        own.method === method &&
        // A provider that says whose reading a column is must say the one asked for.
        (own.$source === undefined || own.$source === source)
      const stretches = empty()
      if (isOwn)
        for (const row of rows) {
          if (!Array.isArray(row)) continue
          const value: unknown = row[column + 1]
          const at = typeof row[0] === 'string' ? Date.parse(row[0]) : NaN
          if (typeof value === 'number' && Number.isFinite(value))
            stretches[Math.floor((at - from) / step)]?.note(value)
        }
      return [expression, stretches]
    })
  )
}

/** A client for a tile drawn outside the app, where nothing is asked of a server. */
const NOWHERE = new QueryClient()

export interface Graphed {
  /** When the first stretch starts, and how long each is, in milliseconds. */
  from: number
  step: number
  /** When it was worked out, which is where the newest stretch ends. */
  now: number
  lines: Past[]
}

/** Both of two numbers put together as an aggregate does, or the one there is. */
const both = (method: Aggregate, one?: number, other?: number) =>
  one === undefined || other === undefined || method === 'average' ? (one ?? other) : Math[method](one, other)

/**
 * The past of a graph's lines over a span, in seconds: from the server's History API where a provider is installed,
 * and what this page has seen wherever that has nothing. See "Graphs" in docs/specs/widgets.md.
 */
export function useGraph(lines: readonly Line[], span: number): Graphed {
  const step = (span * 1000) / POINTS
  const [now, setNow] = useState(() => Date.now())
  const real = lines.filter(({ past }) => !past)
  const latest = useRef(real)
  /** What was last noted of each line, so that drawing again without news isn't counted as a reading. */
  const noted = useRef(new Map<string, number>())
  const note = (isNews: boolean) => {
    for (const line of latest.current) {
      const { path, source, value } = line
      const key = `${path}|${source ?? ''}`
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
    const timer = setInterval(
      () => {
        note(false)
        setNow(Date.now())
      },
      Math.min(NOTE_EVERY, step)
    )
    return () => clearInterval(timer)
  }, [step])

  // The window ends with the stretch that now is in, so it moves a whole stretch at a time.
  const from = (Math.floor(now / step) + 1) * step - span * 1000
  const client = useContext(QueryClientContext)
  // Only an admin's connection is told which providers there are, and only by a server new enough to say.
  const providers = useQuery({ ...queries.history, enabled: false }, client ?? NOWHERE).data
  const asked = new Map(
    lines.flatMap((line, index) =>
      line.past
        ? []
        : methodsOf(index).map((method): [string, Asked] => [expressionOf(line, method), { ...line, method }])
    )
  )
  const names = [...asked.keys()].join(',')
  const { data } = useQuery(
    {
      queryKey: ['history', 'values', providers?.defaultId, names, span],
      queryFn: ({ signal }) =>
        request<Answer>(
          `/signalk/v2/api/history/values?paths=${encodeURIComponent(names)}&duration=${span}&resolution=${span / POINTS}`,
          { signal }
        ),
      // A server that has said it has no provider isn't asked. One that hasn't said is, and says so in its answer.
      enabled: !!client && asked.size > 0 && (!providers || !!providers.defaultId),
      // A server that answers that it keeps no history isn't asked every minute. Any other failure can pass.
      refetchInterval: ({ state: { error } }) =>
        error instanceof ServerError && NO_HISTORY.includes(error.status) ? false : Math.max(ASK_EVERY, step),
      staleTime: ASK_EVERY,
      retry: false
    },
    client ?? NOWHERE
  )
  const told = answered(data, asked, from, step)
  return {
    from,
    step,
    now,
    lines: lines.map((line, index): Past => {
      const { isAngle, past } = line
      const own = past ? empty() : seenOf(line.path, line.source, from, step, POINTS)
      past?.forEach((value, at) => own[Math.floor((at / past.length) * POINTS)]!.note(value))
      const newest = past ? past.at(-1) : line.value
      const [average, min, max] = methodsOf(index).map((method) => {
        const theirs = told.get(expressionOf(line, method))
        // The most and the least of a stretch are of everything known about it, from either.
        const values = own.map((stretch, at) =>
          both(method, theirs?.[at]!.as(method, isAngle), stretch.as(method, isAngle))
        )
        // The line ends where the number is, and a gust counts as soon as it is reported.
        values[POINTS - 1] =
          method === 'average' ? (newest ?? values[POINTS - 1]) : both(method, values[POINTS - 1], newest)
        return values
      })
      return { average: average!, min, max }
    })
  }
}
