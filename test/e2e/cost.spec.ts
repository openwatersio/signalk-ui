import type { Page, WebSocketRoute } from '@playwright/test'
import { expect, SIGNED_IN, test, type APIRequestContext } from '../fixtures'
import { report } from '../report'
import { report as devices } from './boat'

const APP_DATA = '/signalk/v1/applicationData'
const HOME = 'signalk-ui/1.0.0/home'
const SPEED = 'navigation.speedOverGround'
const DEPTH = 'environment.depth.belowTransducer'

const REVS = 'propulsion.port.revolutions'
const RUDDER = 'steering.rudderAngle'

/** One of each kind of thing a dashboard draws: numbers, a dial that points, and bars that lie flat and stand up. */
const WIDGETS = [
  { type: 'widget', id: 'speed', widget: 'number', size: '1x1', paths: { value: { path: SPEED } } },
  { type: 'widget', id: 'depth', widget: 'number', size: '1x1', paths: { value: { path: DEPTH } } },
  { type: 'widget', id: 'rudder', widget: 'gauge', size: '1x1', paths: { value: { path: RUDDER } } },
  { type: 'widget', id: 'house', widget: 'battery', size: '2x1', root: 'electrical.batteries.house' },
  { type: 'widget', id: 'fuel', widget: 'tank', size: '2x1', root: 'tanks.fuel.0' },
  { type: 'widget', id: 'water', widget: 'tank', size: '1x2', root: 'tanks.freshWater.0' }
]
/** What has another shape in every frame as it moves: a dial that fills, and a graph's lines. */
const SHAPES = [
  {
    type: 'widget',
    id: 'revs',
    widget: 'gauge',
    size: '2x2',
    paths: { value: { path: REVS } }
  },
  {
    type: 'widget',
    id: 'graph',
    widget: 'graph',
    size: '2x2',
    paths: { value: { path: REVS }, value2: { path: 'propulsion.starboard.revolutions' } }
  }
]
/** What changes on the boat, and between which values. */
const MOVING: [path: string, low: number, high: number][] = [
  [SPEED, 2, 4],
  [DEPTH, 5, 9],
  ['propulsion.starboard.revolutions', 22, 38],
  [RUDDER, -0.5, 0.5],
  [REVS, 20, 40],
  ['electrical.batteries.house.capacity.stateOfCharge', 0.3, 0.9],
  ['electrical.batteries.house.voltage', 12, 13],
  ['tanks.fuel.0.currentLevel', 0.2, 0.8],
  ['tanks.freshWater.0.currentLevel', 0.2, 0.8]
]

interface Row {
  path: string
  policy?: string
  period?: number
}
interface Asked {
  context: string
  subscribe?: Row[]
  unsubscribe?: Row[]
  announceNewPaths?: boolean
}

// Owned by the hooks, so the server is put back even when a test times out.
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global'])
    expect((await admin.post(`${APP_DATA}/${scope}/${HOME}`, { data: {} })).ok(), `forgetting ${scope}`).toBe(true)
}
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await forget()
})
test.afterEach(async () => {
  try {
    await forget()
  } finally {
    await admin.dispose()
  }
})

const number = (id: string, path: string) => ({
  type: 'widget',
  id,
  widget: 'number',
  size: '1x1',
  paths: { value: { path } }
})
/** Values no instrument on the sample boat reports, so only this test changes them. */
const HERE = 'cost.here'
const THERE = 'cost.there'
const NEVER = 'cost.never'
/** What every page follows: alarms, and what the colors go by. */
const ALWAYS = ['notifications.*', 'environment.displayMode', 'environment.mode', 'navigation.state']
/** The line under the boat's name. */
const STATUS = ['navigation.state', SPEED, 'navigation.courseOverGroundTrue']

test.describe('with a real server', () => {
  test.beforeEach(async () => {
    const saved = await admin.post(`${APP_DATA}/user/${HOME}/pages`, {
      data: [
        { spacing: 'tight', items: [number('here', HERE)] },
        { id: 'there', name: 'There', spacing: 'tight', items: [number('there', THERE)] }
      ]
    })
    expect(saved.ok()).toBe(true)
  })

  test('is sent what the dashboard in view shows, and everything while a value is chosen', async ({ page }) => {
    const asked: Asked[] = []
    const heard = new Set<string>()
    page.on('websocket', (socket) => {
      if (!socket.url().includes('serverevents')) return
      socket.on('framesent', ({ payload }) => void asked.push(JSON.parse(String(payload)) as Asked))
      socket.on('framereceived', ({ payload }) => {
        const delta = JSON.parse(String(payload)) as { updates?: { values?: { path: string }[] }[] }
        for (const { values = [] } of delta.updates ?? []) for (const { path } of values) heard.add(path)
      })
    })
    /** Every path asked for on your own boat, as often as it was asked for. */
    const rows = (from = 0) =>
      asked
        .slice(from)
        .filter(({ context }) => context === 'vessels.self')
        .flatMap(({ subscribe = [] }) => subscribe)
    const paths = (from = 0) =>
      rows(from)
        .map(({ path }) => path)
        .sort()

    await page.goto('./')
    await report(page, { [HERE]: 1, [THERE]: 5, [NEVER]: 9 })
    const shown = page.locator('[data-widget="number"] .tabular-nums')
    await expect(shown).toHaveText('1')
    // Each path once, whoever asked for it first, and each update as it happens.
    await expect.poll(() => paths()).toEqual([...new Set([...ALWAYS, ...STATUS, HERE])].sort())
    expect(rows().filter(({ policy }) => policy !== 'instant')).toEqual([])

    // The widget follows the boat, and what it doesn't show isn't sent.
    await report(page, { [HERE]: 2, [THERE]: 6, [NEVER]: 8 })
    await expect(shown).toHaveText('2')
    expect([...heard].filter((path) => path.startsWith('cost.'))).toEqual([HERE])

    // Another dashboard adds what it shows, with the value the boat has now, and ends nothing.
    const before = asked.length
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'There' }).click()
    await expect(shown).toHaveText('6')
    expect(paths(before)).toEqual([THERE])
    await report(page, { [THERE]: 7 })
    await expect(shown).toHaveText('7')
    expect(asked.some(({ unsubscribe }) => unsubscribe)).toBe(false)

    // Choosing a value lists every one the boat has, with what it reads now.
    const adding = asked.length
    await page.locator('main').getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    const gallery = page.getByRole('dialog', { name: 'Add', exact: true })
    await expect(gallery).toBeVisible()
    await expect.poll(() => paths(adding)).toContain('*')
    expect(asked.filter(({ unsubscribe }) => unsubscribe)).toHaveLength(1)
    await report(page, { [NEVER]: 3 })
    await expect.poll(() => heard.has(NEVER)).toBe(true)

    // And then what it shows again, with the alarms that ended with the rest. The line under the boat's name isn't
    // there while editing.
    const closing = asked.length
    await page.keyboard.press('Escape')
    await expect(gallery).toHaveCount(0)
    await expect.poll(() => paths(closing)).toEqual([...ALWAYS, THERE].sort())
    await report(page, { [THERE]: 8 })
    await expect(shown).toHaveText('8')
  })

  test('finds what the boat starts to report within half a minute', async ({ page }) => {
    let hasStarted = false
    await page.route('**/signalk/v1/api/vessels/self?*', async (route) => {
      const response = await route.fetch()
      const tree = (await response.json()) as { environment?: { depth?: unknown } }
      // Until then the depth sounder is off.
      if (!hasStarted) delete tree.environment?.depth
      await route.fulfill({ response, json: tree })
    })
    await forget()
    await page.clock.install()
    await page.goto('./')
    const widget = (name: RegExp) => page.locator('main').getByRole('link', { name })
    await expect(widget(/^Speed over ground: \d/)).toHaveCount(1)
    await expect(widget(/^Depth/)).toHaveCount(0)
    hasStarted = true
    await page.clock.fastForward(20_000)
    await expect(widget(/^Depth/)).toHaveCount(0)
    await page.clock.fastForward(11_000)
    // It is then kept current like the rest.
    await expect(widget(/^Depth below transducer: \d/)).toHaveCount(1)
  })
})

/** Counts what Home does with these widgets on it while every value changes fifty times a second. */
async function countBusy(page: Page, widgets: object[]) {
  // Counts what React commits, the way its own tools find out. It has to be there before React loads.
  await page.addInitScript(() => {
    const counts = ((window as unknown as { counts: { commits: number } }).counts = { commits: 0 })
    ;(window as unknown as Record<string, unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      renderers: new Map(),
      inject: () => 1,
      onCommitFiberUnmount() {},
      onPostCommitFiberRoot() {},
      onCommitFiberRoot: () => void counts.commits++
    }
  })
  let stream: WebSocketRoute | undefined
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    stream = socket
  })
  // An hour of history, so the graph has whole lines to move and not a dot.
  await page.route('**/signalk/v2/api/history/values*', (route) => {
    const names = new URL(route.request().url()).searchParams.get('paths')!.split(',')
    return route.fulfill({
      json: {
        context: 'vessels.self',
        values: names.map((name) => ({ path: name.split(':')[0], method: name.split(':')[1] })),
        data: Array.from({ length: 120 }, (_, index) => [
          new Date(Date.now() - (120 - index) * 30_000).toISOString(),
          ...names.map((_, line) => 30 + line + 8 * Math.sin(index / 4))
        ])
      }
    })
  })
  await devices(page)
  const saved = await admin.post(`${APP_DATA}/user/${HOME}/pages`, { data: [{ spacing: 'tight', items: widgets }] })
  expect(saved.ok()).toBe(true)
  // Someone who asked for less motion gets none, which says nothing about how it moves for everyone else.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('./')
  await expect(page.locator('[data-widget]')).toHaveCount(widgets.length)

  /** Every value at once, each somewhere new, as a boat with fast instruments sends them. */
  let sent = 0
  const send = () => {
    const at = (sent++ % 50) / 50
    stream!.send(
      JSON.stringify({
        context: 'vessels.self',
        updates: [
          {
            $source: 'test',
            timestamp: new Date().toISOString(),
            // The test's own server has no rudder to say what it is measured in.
            meta: [{ path: RUDDER, value: { units: 'rad' } }],
            values: MOVING.map(([path, low, high]) => ({ path, value: low + (high - low) * at }))
          }
        ]
      })
    )
  }
  const browser = await page.context().newCDPSession(page)
  await browser.send('Performance.enable')
  const counted = async () => {
    const { metrics } = await browser.send('Performance.getMetrics')
    const of = (name: string) => metrics.find((metric) => metric.name === name)!.value
    return {
      layouts: of('LayoutCount'),
      commits: await page.evaluate(() => (window as unknown as { counts: { commits: number } }).counts.commits)
    }
  }
  // How often something on the page is on its way somewhere, looked at twenty times a second.
  await page.evaluate(() => {
    const looks = ((window as unknown as { looks: { all: number; moving: number; drawn: number } }).looks = {
      all: 0,
      moving: 0,
      drawn: 0
    })
    // A graph's line is moved by the page itself, which the browser doesn't count as an animation.
    let hasMoved = false
    new MutationObserver((changes) => {
      if (!changes.some(({ target }) => (target as Element).matches('[data-line="0"]'))) return
      hasMoved = true
      looks.drawn++
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['d'] })
    setInterval(() => {
      looks.all++
      if (hasMoved || document.getAnimations().some((animation) => animation.playState === 'running')) looks.moving++
      hasMoved = false
    }, 50)
  })

  const SECONDS = 4
  const sending = setInterval(send, 20)
  // Past the first draw, which lays out more than the ones after it.
  await page.waitForTimeout(1000)
  const from = await counted()
  await page.evaluate(() =>
    Object.assign((window as unknown as { looks: object }).looks, { all: 0, moving: 0, drawn: 0 })
  )
  await page.waitForTimeout(SECONDS * 1000)
  const to = await counted()
  const looks = await page.evaluate(
    () => (window as unknown as { looks: { all: number; moving: number; drawn: number } }).looks
  )
  clearInterval(sending)

  // Fifty readings a second arrive. Live data is drawn every half second, with room for what else the page does.
  expect(sent).toBeGreaterThan(SECONDS * 25)
  const commits = (to.commits - from.commits) / SECONDS
  expect(commits).toBeGreaterThan(1)
  expect(commits).toBeLessThanOrEqual(4)
  // Each bar, dial and line arrives before the next draw, so part of every half second is still.
  expect(looks.all).toBeGreaterThan(SECONDS * 10)
  expect(looks.moving / looks.all).toBeLessThan(0.8)
  const counts = {
    commits,
    layouts: (to.layouts - from.layouts) / SECONDS,
    moving: looks.moving / looks.all,
    drawn: looks.drawn / SECONDS
  }
  test.info().annotations.push({ type: 'counted', description: JSON.stringify(counts) })
  return counts
}

test('draws a busy boat twice a second, and rests in between', async ({ page }) => {
  const { layouts, moving } = await countBusy(page, WIDGETS)
  expect(moving).toBeGreaterThan(0)
  // A bar that eased its size was laid out for every frame, which is sixty of these a second.
  expect(layouts).toBeLessThanOrEqual(12)
})

test('glides a graph and a dial to each reading without drawing the page again, and rests in between', async ({
  page
}) => {
  const { layouts, drawn } = await countBusy(page, SHAPES)
  // More than the two drawings a second that React makes.
  expect(drawn).toBeGreaterThan(6)
  // A new shape is laid out, inside its own drawing. One that never rested would be sixty.
  expect(layouts).toBeLessThanOrEqual(45)
})

test('takes what a plugin says each second without holding the page up', async ({ page }) => {
  let stream: WebSocketRoute | undefined
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    stream = socket
  })
  // The whole store is listed too, which is what makes the list of plugins long.
  const store = page.waitForResponse((response) => response.url().includes('/skServer/appstore/available'))
  await page.goto('#/plugins/%40signalk%2Fudp-nmea-plugin')
  expect((await (await store).json()).available.length).toBeGreaterThan(100)
  await expect(page.getByRole('heading', { name: 'UDP NMEA0183 Sender' })).toBeVisible()
  // Past what the page does when the store arrives.
  await page.waitForTimeout(1000)

  // Each stretch of 50 ms or more in which the page could not answer a tap.
  await page.evaluate(() => {
    const long: number[] = []
    ;(window as unknown as { long: number[] }).long = long
    new PerformanceObserver((list) => long.push(...list.getEntries().map((entry) => entry.duration))).observe({
      type: 'longtask'
    })
  })
  const TIMES = 10
  for (let sent = 0; sent < TIMES; sent++) {
    // A plugin that forwards data says how it went, so each one differs from the last.
    const status = {
      id: 'udp-nmea-sender',
      statusType: 'plugin',
      type: 'status',
      message: 'Started',
      lastError: `Sentence ${sent} was not sent`,
      lastErrorTimeStamp: '2026-01-02T03:04:05.000Z'
    }
    stream!.send(JSON.stringify({ type: 'PROVIDERSTATUS', data: [status] }))
    await page.waitForTimeout(300)
  }
  await expect(page.getByText(new RegExp(`: Sentence ${TIMES - 1} was not sent$`))).toBeVisible()
  const long = await page.evaluate(() => (window as unknown as { long: number[] }).long)
  test.info().annotations.push({ type: 'counted', description: JSON.stringify({ statuses: TIMES, long }) })
  // Making the list of every plugin again for each one takes the page a tenth of a second or more on a fast computer.
  expect(long.length).toBeLessThanOrEqual(2)
})

test('asks an app for no frames while its dashboard is out of view, and keeps it running', async ({ page }) => {
  // An app that draws all the time, as a chart does, and again when something arrives.
  await page.route('**/@signalk/freeboard-sk/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<p>Chart</p><script>
        window.counts = { frames: 0, ticks: 0, asked: 0 }
        const draw = () => { counts.frames++; requestAnimationFrame(draw) }
        draw()
        setInterval(() => { counts.ticks++; requestAnimationFrame(() => counts.asked++) }, 50)
      </script>`
    })
  )
  const saved = await admin.post(`${APP_DATA}/user/${HOME}/pages`, {
    data: [
      { name: 'Chart', items: [{ type: 'frame', id: 'chart', app: '@signalk/freeboard-sk' }] },
      { id: 'there', name: 'There', items: [number('there', THERE)] }
    ]
  })
  expect(saved.ok()).toBe(true)
  await page.goto('./')
  const app = page.locator('iframe[title="Freeboard-SK"]')
  await expect(page.frameLocator('iframe[title="Freeboard-SK"]').getByText('Chart')).toBeVisible()
  const look = () =>
    app.evaluate((frame: HTMLIFrameElement) => {
      const { counts, innerWidth, innerHeight } = frame.contentWindow as unknown as Window & {
        counts: { frames: number; ticks: number; asked: number }
      }
      return { ...counts, size: [innerWidth, innerHeight] }
    })
  /** What it did in a second. */
  const second = async () => {
    const from = await look()
    await page.waitForTimeout(1000)
    const to = await look()
    return { frames: to.frames - from.frames, ticks: to.ticks - from.ticks, asked: to.asked - from.asked }
  }
  const { size } = await look()
  const shown = await second()
  expect(shown.frames).toBeGreaterThan(5)
  expect(shown.asked).toBeGreaterThan(5)

  const places = page.getByRole('navigation', { name: 'Main' })
  await places.getByRole('link', { name: 'There' }).click()
  await expect(app).toBeHidden()
  // On the iframe itself. On the box around it, Chrome goes on asking some apps, Binnacle and Skip among them.
  await expect(app).toHaveCSS('content-visibility', 'hidden')
  // Past a frame that was already on its way.
  await page.waitForTimeout(200)
  const away = await second()
  expect(away.frames).toBe(0)
  expect(away.asked).toBe(0)
  expect(away.ticks).toBeGreaterThan(5)
  expect((await look()).size).toEqual(size)

  // It is the same page when it comes back, so it goes on counting. Its loop draws again, and so does what it asks for
  // when something arrives.
  const before = await look()
  await places.getByRole('link', { name: 'Chart' }).click()
  await expect(app).toBeVisible()
  // Past what it asked for while it was away, which is all given at once.
  await page.waitForTimeout(200)
  const back = await second()
  expect(back.frames).toBeGreaterThan(5)
  expect(back.asked).toBeGreaterThan(5)
  expect((await look()).ticks).toBeGreaterThan(before.ticks)
})
