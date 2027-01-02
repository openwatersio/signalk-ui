import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Item } from '@/data/model'
import type { Size, WidgetItem } from '@/home/model'
import { queries } from '@/server/queries'
import { candidates, type Context } from './slots'
import { forget, remember } from '@/data/seen'
import { POINTS } from './history'
import { describe as say, Widget } from './Widget'

const WIND = 'environment.wind.speedTrue'
const APPARENT = 'environment.wind.speedApparent'
const NOW = Date.parse('2026-12-27T16:00:10Z')
const item = (path: string, value: number | null, more: object = {}) =>
  ({ path, value, values: {}, meta: { units: 'm/s' }, ...more }) as Item
const contextOf = (...items: Item[]): Context => ({ byPath: new Map(items.map((each) => [each.path, each])) })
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

const lessMotion = (matches: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches, addEventListener() {}, removeEventListener() {} }))

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance']
  })
  vi.setSystemTime(NOW)
  asked = []
  answer = () => json({ error: 'No history api provider configured' }, 501)
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(decodeURIComponent(url))
    return answer(url)
  })
  // jsdom lays nothing out, and a graph draws into the room it measures. This is wide enough for a point at every stretch.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1200)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)
  forget()
  // Each reading is drawn where it belongs at once. What moves has tests of its own.
  lessMotion(true)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** A tile on a boat whose server has the history providers given. */
function draw(widget: WidgetItem, context: Context, providers: string[] | 'not said' = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (providers !== 'not said')
    client.setQueryData(queries.history.queryKey, {
      ids: providers,
      defaultId: providers[0],
      configuredAvailable: true
    })
  const tile = (now: Context) => (
    <QueryClientProvider client={client}>
      <Widget item={widget} context={now} />
    </QueryClientProvider>
  )
  const { container, rerender } = render(tile(context))
  return {
    // The first line is drawn last, over the others.
    lines: () => [...container.querySelectorAll<SVGPathElement>('[data-line]')].reverse(),
    range: () => container.querySelector('[data-range]')?.getAttribute('d'),
    graph: () => container.querySelector('[data-graph]')?.getAttribute('data-graph'),
    report: (now: Context) => rerender(tile(now))
  }
}
/** The stretches a line is drawn over: every point of its path. */
const points = (line?: SVGPathElement) => line?.getAttribute('d')?.match(/[MC]/g)?.length ?? 0
/** How far down each point of a line is. A curve's last two numbers are where it ends. */
const heights = (line: SVGPathElement) =>
  line
    .getAttribute('d')!
    .split(/(?=[MC])/)
    .map((piece) => Number(piece.replace('h0.01', '').split(' ').at(-1)))
const height = (line: SVGPathElement) => heights(line)[0]!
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
          { path: WIND, method: 'min' },
          { path: WIND, method: 'max' },
          { path: APPARENT, method: 'average' }
        ],
        data: [row(30, 8, 7, 11, 5), row(20, 9, 8, 12, 5), row(10, null, null, null, 6)]
      })
    const { lines } = draw(
      graph({ value: { path: WIND }, value2: { path: APPARENT } }),
      contextOf(item(WIND, 9.5), item(APPARENT, 7)),
      ['influx']
    )
    await waitFor(() => expect(points(lines()[1])).toBeGreaterThan(2))
    expect(asked).toEqual([
      `/signalk/v2/api/history/values?paths=${WIND}:average,${WIND}:min,${WIND}:max,${APPARENT}:average&duration=3600&resolution=30`
    ])
    // Each line has what the answer has for it, and what is reported now.
    expect(points(lines()[0])).toBe(3)
    expect(points(lines()[1])).toBe(4)
  })

  it('asks for one source’s reading when one is chosen', async () => {
    draw(graph({ value: { path: WIND, source: 'n2k.115' } }), contextOf(item(WIND, 9.5)), ['influx'])
    await waitFor(() =>
      expect(asked[0]).toContain(`paths=${WIND}:average|n2k.115,${WIND}:min|n2k.115,${WIND}:max|n2k.115&`)
    )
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

  it('doesn’t keep asking a server that has no History API', async () => {
    answer = () => json({ error: 'Not found' }, 404)
    draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 9.5)), 'not said')
    await waitFor(() => expect(asked).toHaveLength(1))
    await act(() => vi.advanceTimersByTimeAsync(300_000))
    expect(asked).toHaveLength(1)
  })

  it('asks again a minute after a failure that can pass, and draws the answer', async () => {
    answer = () => json({ error: 'Bad gateway' }, 502)
    const { lines } = draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 9.5)), ['influx'])
    await waitFor(() => expect(asked).toHaveLength(1))
    answer = () => json({ values: [{ path: WIND, method: 'average' }], data: [row(30, 4), row(20, 6)] })
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    expect(asked).toHaveLength(2)
    // The two stretches of the answer, beside the three this page has seen in that minute.
    await waitFor(() => expect(points(lines()[0])).toBe(5))
  })

  it('draws nothing for a source whose column the provider left out, and not the other source’s', async () => {
    answer = () => json({ values: [{ path: WIND, method: 'average' }], data: [row(30, 2), row(20, 2)] })
    const { lines } = draw(
      graph({ value: { path: WIND, source: 'n2k.110' }, value2: { path: WIND, source: 'n2k.115' } }),
      contextOf(item(WIND, null, { values: { 'n2k.110': { value: null }, 'n2k.115': { value: null } } })),
      ['influx']
    )
    await waitFor(() => expect(points(lines()[0])).toBe(2))
    expect(points(lines()[1])).toBe(0)
  })

  it('asks a server that hasn’t said what it has, as it never tells someone who isn’t an admin, and asks once when it has none', async () => {
    const { lines } = draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 9.5)), 'not said')
    await waitFor(() => expect(asked).toHaveLength(1))
    await act(() => vi.advanceTimersByTimeAsync(300_000))
    expect(asked).toHaveLength(1)
    expect(points(lines()[0])).toBeGreaterThan(1)
  })

  it('gives each of two sources its own column of the answer', async () => {
    answer = () =>
      json({
        values: [
          { path: WIND, method: 'average' },
          { path: WIND, method: 'min' },
          { path: WIND, method: 'max' },
          { path: WIND, method: 'average' }
        ],
        data: [row(30, 2, 2, 2, 8), row(20, 2, 2, 2, 8)]
      })
    const { lines } = draw(
      graph({ value: { path: WIND, source: 'n2k.110' }, value2: { path: WIND, source: 'n2k.115' } }),
      contextOf(item(WIND, null, { values: { 'n2k.110': { value: null }, 'n2k.115': { value: null } } })),
      ['influx']
    )
    await waitFor(() => expect(points(lines()[1])).toBe(2))
    // The second source's 8 is drawn above the first one's 2.
    expect(height(lines()[1]!)).toBeLessThan(height(lines()[0]!))
  })

  it('draws nothing from a column that the provider says is another source’s', async () => {
    answer = () =>
      json({ values: [{ path: WIND, method: 'average', $source: 'other' }], data: [row(30, 2), row(20, 2)] })
    const { lines } = draw(
      graph({ value: { path: WIND, source: 'n2k.110' } }),
      contextOf(item(WIND, null, { values: { 'n2k.110': { value: null } } })),
      ['influx']
    )
    await waitFor(() => expect(asked).toHaveLength(1))
    expect(points(lines()[0])).toBe(0)
  })

  it('keeps the most that was seen in a stretch when the provider’s answer for it is older', async () => {
    answer = () =>
      json({
        values: [
          { path: WIND, method: 'average' },
          { path: WIND, method: 'min' },
          { path: WIND, method: 'max' }
        ],
        data: [row(0.1, 4, 4, 4), row(1, 5, 5, 5)]
      })
    remember(WIND, undefined, 15, NOW - 5000)
    draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 6)), ['influx'])
    // The ends of the axis: the least the provider has, and the most the page has seen.
    await screen.findByText('4')
    screen.getByText('15')
  })

  it('averages an angle as a direction, so 359° and 1° come to 0° and not 180°', () => {
    const HEADING = 'navigation.headingTrue'
    const degrees = (value: number) => (value * Math.PI) / 180
    remember(HEADING, undefined, degrees(359), NOW - 600_000)
    remember(HEADING, undefined, degrees(1), NOW - 600_000 + 1000)
    remember(HEADING, undefined, degrees(180), NOW - 300_000)
    const { lines } = draw(
      graph({ value: { path: HEADING } }),
      contextOf(item(HEADING, null, { meta: { units: 'rad' } }))
    )
    const [first, second] = heights(lines()[0]!)
    // The stretch around north is at an end of the axis, far from the one at 180°, and not level with it.
    expect(Math.abs(first! - second!)).toBeGreaterThan(20)
  })

  it('notes nothing while the connection is down', () => {
    const boat = contextOf(item(WIND, 9.5))
    const { lines, report } = draw(graph({ value: { path: WIND } }), { ...boat, isCurrent: false })
    act(() => vi.advanceTimersByTime(90_000))
    expect(points(lines()[0])).toBe(0)
    // With nothing known, the axis has no numbers.
    expect(screen.queryByText('0')).toBeNull()
    report({ ...boat, isCurrent: true })
    expect(points(lines()[0])).toBe(1)
  })

  it('counts a reading once however often the tile is drawn', () => {
    remember(WIND, undefined, 2, NOW - 2000)
    const boat = contextOf(item(WIND, 10))
    const { lines, report } = draw(graph({ value: { path: WIND } }), boat)
    for (let count = 0; count < 20; count++) report({ ...boat })
    act(() => vi.advanceTimersByTime(40_000))
    // The stretch that held 2, and 10 at two looks at the clock, averages about 7 on an axis from 2 to 10. Counting
    // every redraw would put it at nearly 10.
    expect(heights(lines()[0]!)[0]).toBeGreaterThan(30)
    expect(heights(lines()[0]!).at(-1)).toBeLessThan(15)
  })

  it('shades from the least to the most of a stretch around the first line alone', () => {
    for (const [value, secondsAgo] of [
      [4, 50],
      [9, 45],
      [6, 40],
      [6, 20]
    ] as const) {
      remember(WIND, undefined, value, NOW - secondsAgo * 1000)
      remember(APPARENT, undefined, value + 20, NOW - secondsAgo * 1000)
    }
    const { range } = draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 6)))
    expect(range()).toMatch(/^M.*Z$/)
    screen.getByText('4')
    screen.getByText('9')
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

  it('draws five minutes of what the page has seen as finely as it was seen', () => {
    for (let secondsAgo = 290; secondsAgo > 0; secondsAgo -= 5)
      remember(WIND, undefined, 8 + (secondsAgo % 3), NOW - secondsAgo * 1000)
    const boat = contextOf(item(WIND, 9.5))
    const { lines } = draw(graph({ value: { path: WIND } }, '2x2', { span: 300 }), boat)
    expect(points(lines()[0])).toBeGreaterThan(50)
    cleanup()
    // A graph of an hour has them in the stretches of 30 seconds it is made of.
    expect(points(draw(graph({ value: { path: WIND } }), boat).lines()[0])).toBeLessThan(12)
  })

  it('moves along with the time at the pace of its own stretches', () => {
    remember(WIND, undefined, 8, NOW - 200_000)
    const boat = contextOf(item(WIND, 9.5))
    const { lines } = draw(graph({ value: { path: WIND } }, '2x2', { span: 300 }), boat)
    const start = () =>
      Number(
        lines()[0]!
          .getAttribute('d')!
          .match(/M([\d.]+)/)![1]
      )
    const before = start()
    act(() => vi.advanceTimersByTime(5_000))
    expect(start()).toBeLessThan(before)
  })

  it('has a stretch for every point of the longest span', () => {
    remember(WIND, undefined, 8, NOW - 6 * 86_400_000)
    const { lines } = draw(graph({ value: { path: WIND } }, '2x2', { span: 604_800 }), contextOf(item(WIND, 9.5)))
    expect(points(lines()[0])).toBe(2)
    expect(POINTS).toBe(120)
  })
})

describe('telling lines apart', () => {
  const three = graph({
    value: { path: WIND },
    value2: { path: APPARENT },
    value3: { path: 'navigation.speedOverGround' }
  })
  const boat = contextOf(item(WIND, 9.5), item(APPARENT, 7), item('navigation.speedOverGround', 5))

  it('draws every line with dashes or a weight of its own, so none is told by its color', () => {
    const { lines } = draw(three, boat)
    const looks = lines().map((line) => `${line.getAttribute('stroke-width')} ${line.getAttribute('stroke-dasharray')}`)
    expect(new Set(looks).size).toBe(3)
    // The first is the only one with no breaks in it.
    expect(lines().map((line) => line.getAttribute('stroke-dasharray') === null)).toEqual([true, false, false])
  })

  it('names every line where it ends when there is room, and in a key when there isn’t', () => {
    draw(three, boat)
    for (const name of ['TWS', 'AWS', 'SOG']) screen.getByText(name)
    cleanup()
    draw({ ...three, size: '2x1' }, boat)
    expect(screen.queryByText('TWS')).toBeNull()
    for (const name of ['AWS', 'SOG']) screen.getByText(name)
  })

  it('leaves out a line the boat doesn’t report', () => {
    const { lines } = draw(graph({ value: { path: WIND }, value2: { path: 'not.reported' } }), boat)
    expect(lines()).toHaveLength(1)
  })

  it('leaves out a line in another unit than the first, which has no place on its axis', () => {
    const depth = item('environment.depth.belowKeel', 4, { meta: { units: 'm' } })
    const { lines } = draw(
      graph({ value: { path: WIND }, value2: { path: depth.path } }),
      contextOf(item(WIND, 9), depth)
    )
    expect(lines()).toHaveLength(1)
  })

  it('keeps a line whose unit is known when the first value isn’t reported', () => {
    const depth = item('environment.depth.belowKeel', 4, { meta: { units: 'm' } })
    const { lines } = draw(graph({ value: { path: WIND }, value2: { path: depth.path } }), contextOf(depth))
    expect(lines()).toHaveLength(2)
  })

  it('writes a line’s number and the ends of the axis as the value is written', () => {
    const meta = { units: 'm/s', displayUnits: { formula: 'value * 1.94384', symbol: 'kn', displayFormat: '0.0' } }
    remember(WIND, undefined, 5, NOW - 600_000)
    remember(WIND, undefined, 6, NOW - 300_000)
    draw(graph({ value: { path: WIND } }), contextOf(item(WIND, 5.5, { meta })))
    // In knots to one decimal place: the newest, and the most and the least at the axis's ends.
    screen.getByText('10.7')
    screen.getByText('11.7')
    screen.getByText('9.7')
  })

  it('has no alarm from a further line once the graph’s zones are turned off', () => {
    const meta = { units: 'm/s', zones: [{ lower: 8, state: 'alarm' }] }
    const boat = contextOf(item(WIND, 9.5, { meta }), item(APPARENT, 9.5, { meta }))
    const paths = { value: { path: WIND, ignoreZones: true }, value2: { path: APPARENT } }
    const { container } = render(<Widget item={graph(paths)} context={boat} />)
    expect(container.querySelector('[data-widget]')!.getAttribute('data-state')).toBe('normal')
  })

  it('offers a further line only values in the first one’s unit', () => {
    const items = [item(WIND, 9), item(APPARENT, 7), item('environment.depth.belowKeel', 4, { meta: { units: 'm' } })]
    const slot = { title: 'Value', kind: 'number' as const, with: 'value' }
    expect(candidates(items, slot, items[0]).map(({ path }) => path)).toEqual([WIND, APPARENT])
  })
})

describe('which way time runs', () => {
  const angle = (path: string, degrees: number) => item(path, (degrees * Math.PI) / 180, { meta: { units: 'rad' } })
  const AWA = 'environment.wind.angleApparent'
  const drawn = (path: string, boat: Context, size: Size, options?: Record<string, unknown>) =>
    draw(graph({ value: { path } }, size, options), boat).graph()

  it('is up for an angle with sides and in a tall tile, and across for anything else', () => {
    const [wind, port, heading] = [item(WIND, 9), angle(AWA, -40), angle('navigation.headingTrue', 40)]
    expect(drawn(WIND, contextOf(wind), '2x2')).toBe('horizontal')
    expect(drawn(WIND, contextOf(wind), '1x2')).toBe('vertical')
    expect(drawn(AWA, contextOf(port), '2x2')).toBe('vertical')
    expect(drawn(AWA, contextOf(port), '2x1')).toBe('vertical')
    expect(drawn(heading.path, contextOf(heading), '2x2')).toBe('horizontal')
  })

  it('stays as it is when the server stops hearing an angle', () => {
    const quiet = item(AWA, null, { meta: { units: 'rad' }, timedOut: true })
    expect(drawn(AWA, contextOf(quiet), '2x2')).toBe('vertical')
  })

  it('is the way someone chose, at every size', () => {
    const [wind, port] = [item(WIND, 9), angle(AWA, -40)]
    for (const size of ['1x1', '2x1', '1x2', '2x2'] as const) {
      expect(drawn(WIND, contextOf(wind), size, { direction: 'vertical' })).toBe('vertical')
      expect(drawn(AWA, contextOf(port), size, { direction: 'horizontal' })).toBe('horizontal')
    }
    expect(drawn(WIND, contextOf(wind), '2x2', { direction: 'sideways' })).toBe('horizontal')
  })
})

describe('in words', () => {
  it('says the value, and another line’s when it is another value', () => {
    const boat = contextOf(item(WIND, 9.5), item(APPARENT, 7, { meta: { units: 'm/s', displayName: 'Apparent' } }))
    const widget = graph({ value: { path: WIND }, value2: { path: APPARENT } })
    expect(say(widget, boat).text).toBe('9.5 m/s, Apparent 7 m/s')
  })

  it('says another source’s reading of the same value', () => {
    const values = { 'n2k.110': { value: 9.5 }, 'n2k.115': { value: 8 } }
    const boat = contextOf(item(WIND, 9.5, { $source: 'n2k.110', values }))
    const widget = graph({ value: { path: WIND }, value2: { path: WIND, source: 'n2k.115' } })
    expect(say(widget, boat).text).toMatch(/^9\.5 m\/s, .*8 m\/s$/)
  })
})

describe('what moves', () => {
  const now = () => Number(document.querySelector('[data-now="0"]')?.getAttribute('cy'))
  const path = () => document.querySelector('[data-line="0"]')!.getAttribute('d')
  const wind = (value: number | null, more?: object) => contextOf(item(WIND, value, more))
  /** A graph that has been from 5 to 15, and is at 6. */
  const moving = () => {
    remember(WIND, undefined, 5, NOW - 600_000)
    remember(WIND, undefined, 15, NOW - 300_000)
    return draw(graph({ value: { path: WIND } }, '2x1'), wind(6))
  }
  const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  beforeEach(() => lessMotion(false))

  it('glides to a new reading, and rests before live data is drawn again', () => {
    const { report } = moving()
    const from = now()
    pass(500)
    expect(now()).toBe(from)
    report(wind(14))
    // The number is never one the boat didn't report.
    expect(document.querySelector('[data-figure]')?.textContent).toMatch(/^(14|27)/)
    expect(now()).toBe(from)
    pass(50)
    const between = now()
    expect(between).toBeLessThan(from)
    pass(200)
    const to = now()
    expect(to).toBeLessThan(between)
    const line = path()
    pass(1000)
    expect([now(), path()]).toEqual([to, line])
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1)
  })

  it('goes on from where it is when another reading comes on the way', () => {
    const { report } = moving()
    report(wind(14))
    pass(50)
    const between = now()
    report(wind(6.5))
    expect(now()).toBeCloseTo(between, 0)
    pass(250)
    expect(now()).toBeGreaterThan(between)
  })

  it('is drawn at once for someone who asked for less motion', () => {
    lessMotion(true)
    const { report } = moving()
    const from = now()
    report(wind(14))
    const to = now()
    expect(to).toBeLessThan(from)
    pass(300)
    expect(now()).toBe(to)
  })

  it('takes the names beside the lines along', () => {
    remember(WIND, undefined, 5, NOW - 600_000)
    remember(WIND, undefined, 15, NOW - 300_000)
    const two = graph({ value: { path: WIND }, value2: { path: APPARENT } })
    const { report } = draw(two, contextOf(item(WIND, 6), item(APPARENT, 12)))
    const name = () =>
      parseFloat(document.querySelector<HTMLElement>('[data-name="0"]')!.style.translate.split(' ')[1]!)
    const from = name()
    report(contextOf(item(WIND, 14), item(APPARENT, 12)))
    expect(name()).toBeCloseTo(from, 0)
    pass(50)
    const between = name()
    expect(between).toBeLessThan(from)
    pass(200)
    expect(name()).toBeLessThan(between)
  })

  it('is drawn at once when the value is heard again', () => {
    const { report } = moving()
    report(wind(null, { timedOut: true }))
    pass(60_000)
    expect(document.querySelector('[data-now]')).toBeNull()
    report(wind(14))
    const to = now()
    pass(300)
    expect(now()).toBe(to)
  })
})
