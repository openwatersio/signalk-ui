import { act, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Item } from '@/data/model'
import type { Size, WidgetItem } from '@/home/model'
import { queries } from '@/server/queries'
import { candidates } from './slots'
import { forget, POINTS, remember } from './history'
import { describe as say, Widget } from './Widget'

const WIND = 'environment.wind.speedTrue'
const APPARENT = 'environment.wind.speedApparent'
const NOW = Date.parse('2026-12-27T16:00:10Z')
const item = (path: string, value: number | null, more: object = {}) =>
  ({ path, value, values: {}, meta: { units: 'm/s' }, ...more }) as Item
const contextOf = (...items: Item[]) => ({ byPath: new Map(items.map((each) => [each.path, each])) })
const graph = (paths: WidgetItem['paths'], size: Size = '2x2', options?: Record<string, unknown>): WidgetItem => ({
  type: 'widget',
  id: 'g',
  widget: 'graph',
  size,
  paths,
  options
})

let asked: string[]
let answer: (url: string) => Response
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(NOW)
  asked = []
  answer = () => json({ error: 'No history api provider configured' }, 501)
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(decodeURIComponent(url))
    return answer(url)
  })
  // jsdom lays nothing out, and a graph draws into the room it measures.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 200, height: 100 } as DOMRect)
  forget()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** A tile on a boat whose server has the history providers given. */
function draw(widget: WidgetItem, context: ReturnType<typeof contextOf>, providers: string[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(queries.history.queryKey, { ids: providers, defaultId: providers[0], configuredAvailable: true })
  const tile = (now: typeof context) => (
    <QueryClientProvider client={client}>
      <Widget item={widget} context={now} />
    </QueryClientProvider>
  )
  const { container, rerender } = render(tile(context))
  return {
    lines: () => [...container.querySelectorAll<SVGPathElement>('[data-line]')],
    report: (now: typeof context) => rerender(tile(now))
  }
}
/** The stretches a line is drawn over: every point of its path. */
const points = (line?: SVGPathElement) => line?.getAttribute('d')?.match(/[ML]/g)?.length ?? 0
const row = (minutesAgo: number, ...values: (number | null)[]) => [
  new Date(NOW - minutesAgo * 60_000).toISOString(),
  ...values
]

describe('where the past comes from', () => {
  it('asks the History API once for every line, when the server has a provider', async () => {
    answer = () =>
      json({
        values: [
          { path: WIND, method: 'average' },
          { path: WIND, method: 'max' }
        ],
        data: [row(30, 8, 11), row(20, 9, 12), row(10, null, 13)]
      })
    const { lines } = draw(
      graph({ value: { path: WIND }, value2: { path: WIND, method: 'max' } }),
      contextOf(item(WIND, 9.5)),
      ['influx']
    )
    await waitFor(() => expect(points(lines()[1])).toBeGreaterThan(2))
    expect(asked).toEqual([
      `/signalk/v2/api/history/values?paths=${WIND}:average,${WIND}:max&duration=3600&resolution=30`
    ])
    // Each line has what the answer has for it, and what is reported now.
    expect(points(lines()[0])).toBe(3)
    expect(points(lines()[1])).toBe(4)
  })

  it('asks for one source’s reading when one is chosen', async () => {
    draw(graph({ value: { path: WIND, source: 'n2k.115' } }), contextOf(item(WIND, 9.5)), ['influx'])
    await waitFor(() => expect(asked[0]).toContain(`paths=${WIND}:average|n2k.115&`))
  })

  it('asks nothing of a server with no provider, and draws what this session has seen', () => {
    remember(WIND, undefined, 8, NOW - 600_000)
    remember(WIND, undefined, 9, NOW - 300_000)
    const { lines } = draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 9.5)))
    expect(asked).toEqual([])
    expect(points(lines()[0])).toBe(3)
  })

  it('draws what this session has seen when the provider has nothing for the value', async () => {
    answer = () => json({ values: [{ path: WIND, method: 'average' }], data: [] })
    remember(WIND, undefined, 8, NOW - 600_000)
    const { lines } = draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 9.5)), ['kip'])
    await waitFor(() => expect(asked).toHaveLength(1))
    expect(points(lines()[0])).toBe(2)
  })

  it('draws what this session has seen when the provider fails', async () => {
    answer = () => json({ error: 'Validation errors' }, 400)
    remember(WIND, undefined, 8, NOW - 600_000)
    const { lines } = draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 9.5)), ['influx'])
    await waitFor(() => expect(asked).toHaveLength(1))
    expect(points(lines()[0])).toBe(2)
  })

  it('keeps the most and the least of a stretch for a line that draws them', () => {
    for (const [value, secondsAgo] of [
      [4, 50],
      [9, 45],
      [6, 40]
    ] as const)
      remember(WIND, undefined, value, NOW - secondsAgo * 1000)
    const { lines } = draw(
      graph({ value: { path: WIND }, value2: { path: WIND, method: 'max' }, value3: { path: WIND, method: 'min' } }),
      contextOf(item(WIND, null))
    )
    // One stretch each, at different heights: the most is drawn highest and the least lowest.
    const height = (line: SVGPathElement) => Number(line.getAttribute('d')!.match(/M[\d.]+ ([\d.]+)/)![1])
    const [average, most, least] = lines().map(height)
    expect(most!).toBeLessThan(average!)
    expect(least!).toBeGreaterThan(average!)
  })

  it('notes a value that isn’t changing, so a steady stretch is a line', () => {
    const { lines } = draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 9.5)))
    expect(points(lines()[0])).toBe(1)
    act(() => vi.advanceTimersByTime(90_000))
    expect(points(lines()[0])).toBe(4)
  })

  it('notes nothing for a value the server stopped hearing', () => {
    const { lines } = draw(graph({ value: { path: WIND } }), contextOf(item(WIND, null, { timedOut: true })))
    act(() => vi.advanceTimersByTime(60_000))
    expect(points(lines()[0])).toBe(0)
  })

  it('goes as far back as someone chose', async () => {
    draw(graph({ value: { path: WIND } }, '2x2', { span: 86_400 }), contextOf(item(WIND, 9.5)), ['influx'])
    await waitFor(() => expect(asked[0]).toContain('duration=86400&resolution=720'))
  })

  it('has a stretch for every point of the longest span', () => {
    remember(WIND, undefined, 8, NOW - 6 * 86_400_000)
    const { lines } = draw(graph({ value: { path: WIND } }, '2x2', { span: 604_800 }), contextOf(item(WIND, 9.5)))
    expect(points(lines()[0])).toBe(2)
    expect(POINTS).toBe(120)
  })
})

describe('telling lines apart', () => {
  const four = graph({
    value: { path: WIND },
    value2: { path: WIND, method: 'max' },
    value3: { path: APPARENT },
    value4: { path: WIND, method: 'min' }
  })
  const boat = contextOf(item(WIND, 9.5), item(APPARENT, 7, { meta: { units: 'm/s', displayName: 'Apparent' } }))

  it('draws every line with dashes or a weight of its own, so none is told by its color', () => {
    const { lines } = draw(four, boat)
    const looks = lines().map((line) => `${line.getAttribute('stroke-width')} ${line.getAttribute('stroke-dasharray')}`)
    expect(new Set(looks).size).toBe(4)
    // The first is the only one with no breaks in it.
    expect(lines().map((line) => line.getAttribute('stroke-dasharray') === null)).toEqual([true, false, false, false])
  })

  it('names a line of the graph’s own value for its aggregate, and any other for its value', () => {
    draw(four, boat)
    screen.getByText('Max')
    screen.getByText('Min')
    screen.getByText('AWS')
  })

  it('leaves out a line the boat doesn’t report', () => {
    const { lines } = draw(graph({ value: { path: WIND }, value2: { path: 'not.reported' } }), boat)
    expect(lines()).toHaveLength(1)
  })

  it('offers a further line only values in the first one’s unit', () => {
    const items = [item(WIND, 9), item(APPARENT, 7), item('environment.depth.belowKeel', 4, { meta: { units: 'm' } })]
    const slot = { title: 'Value', kind: 'number' as const, with: 'value' }
    expect(candidates(items, slot, items[0]).map(({ path }) => path)).toEqual([WIND, APPARENT])
  })
})

describe('in words', () => {
  it('says the value, and another line’s when it is another value', () => {
    const boat = contextOf(item(WIND, 9.5), item(APPARENT, 7, { meta: { units: 'm/s', displayName: 'Apparent' } }))
    const widget = graph({ value: { path: WIND }, value2: { path: WIND, method: 'max' }, value3: { path: APPARENT } })
    expect(say(widget, boat).text).toBe('9.5 m/s, Apparent 7 m/s')
  })
})
