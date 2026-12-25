import { expect, SIGNED_IN, test, type APIRequestContext, type Locator, type Page } from '../fixtures'
import { report } from './boat'

const APP_DATA = '/signalk/v1/applicationData'
const HOME = 'signalk-ui/1.0.0/home'
const FREEBOARD = { type: 'app', id: '@signalk/freeboard-sk' }
const UNDERWAY = { id: 'underway', name: 'Underway', icon: 'sailboat', preset: 'underway', items: [] }
const TWO = [{ items: [FREEBOARD] }, UNDERWAY]
const TABLET = { width: 1180, height: 820 }
const PHONE = { width: 390, height: 844 }

// Owned by the hooks, so the server is put back even when a test times out.
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(`${APP_DATA}/${scope}/${HOME}`, { data: {} })
}
const seed = async (pages: object[]) => {
  // Without a photo, whose credit would take some of the height.
  const home = { pages, background: { kind: 'none' } }
  expect((await admin.post(`${APP_DATA}/user/${HOME}`, { data: home })).ok()).toBe(true)
}
const stored = async () => (await admin.get(`${APP_DATA}/user/${HOME}`)).json()

test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await forget()
})
test.afterEach(async () => {
  await forget()
  await admin.dispose()
})

test.use({ contextOptions: { reducedMotion: 'reduce' } })

const CHART = '**/@signalk/freeboard-sk/'
/** A page in place of the chart, which needs no map tiles from the internet. It counts what it is dragged by. */
const standIn = (page: Page) =>
  page.route(CHART, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<body style="margin:0;height:100vh;background:#9cc"><script>
        moves = 0
        addEventListener('pointermove', () => moves++)
      </script>`
    })
  )
const chart = (page: Page) => page.locator('iframe[title="Freeboard-SK"]')
/** The chart's own page, to leave a mark in that a reload would take away. */
const inside = async (page: Page) => (await (await chart(page).elementHandle())!.contentFrame())!
const mark = async (page: Page) => (await inside(page)).evaluate(() => void Object.assign(window, { isMarked: true }))
const isMarked = async (page: Page) => (await inside(page)).evaluate(() => 'isMarked' in window)
const pages = (page: Page) => page.getByRole('navigation', { name: 'Pages' })
const handle = (page: Page) => page.getByRole('button', { name: 'All widgets' })
const summary = (page: Page) => page.getByRole('list', { name: 'Main values' })
const widgets = (page: Page) => page.locator('[data-widget="number"]')
/** Nothing stands in the chart's place any longer. */
const hasLoaded = async (page: Page) => {
  await expect(chart(page)).toBeVisible()
  await expect(page.getByRole('status', { name: 'Loading Freeboard-SK' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
}
const openPage = async (page: Page) => {
  await page.goto('./#/?page=underway')
  await hasLoaded(page)
}
/** A finger moved in steps, as real touches, so the page sees every event it would from a screen. */
const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: [number, number]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] })
  await touch('touchStart', from)
  for (let step = 1; step <= 8; step++) {
    const share = step / 8
    await touch('touchMove', [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share])
  }
  await touch('touchEnd')
  await client.detach()
}
const middle = async (of: Locator): Promise<[number, number]> => {
  const box = (await of.boundingBox())!
  return [box.x + box.width / 2, box.y + box.height / 2]
}

test.describe('on a tablet', () => {
  test.use({ viewport: TABLET, hasTouch: true })

  test('is offered with the other ready-made pages, and saves only what kind of page it is', async ({ page }) => {
    await seed([{ items: [FREEBOARD] }])
    await standIn(page)
    await page.goto('./')
    await page.getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Edit Home' }).click()
    await pages(page).getByRole('button', { name: 'Add page' }).click()
    await page
      .getByRole('dialog', { name: 'Add a page' })
      .getByRole('button', { name: /^Underway.*5 found$/ })
      .click()
    await expect(page.getByRole('heading', { level: 1, name: 'Underway' })).toBeAttached()
    await expect(chart(page)).toBeVisible()

    // What it found can be hidden, and is not resized or moved.
    await page.getByRole('button', { name: /^Arrange .*wind speed/i }).click()
    await expect(page.getByRole('menuitem')).toHaveText(['Hide'])
    await page.getByRole('menuitem', { name: 'Hide' }).click()
    await expect(widgets(page)).toHaveCount(3)
    await expect(page.getByRole('button', { name: 'Make this my own page' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Show 1 hidden' }).click()
    await expect(widgets(page)).toHaveCount(4)

    const saved = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().includes(`${HOME}/pages`)
    )
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('menuitem', { name: 'Save for me' }).click()
    expect((await saved).ok()).toBe(true)
    const now = (await stored()).pages
    expect(now[0].items).toEqual([FREEBOARD])
    expect(now[1]).toEqual({ ...UNDERWAY, id: expect.any(String) })
  })

  test('shows the chart over two thirds with the widgets beside it, and nothing scrolls', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    await expect(widgets(page)).toHaveCount(4)
    const [frame, first, last] = [
      (await chart(page).boundingBox())!,
      (await widgets(page).first().boundingBox())!,
      (await widgets(page).last().boundingBox())!
    ]
    expect(frame.width / (first.x + first.width - frame.x)).toBeGreaterThan(0.62)
    expect(frame.width / (first.x + first.width - frame.x)).toBeLessThan(0.7)
    expect(first.y).toBeCloseTo(frame.y, 0)
    expect(last.y + last.height).toBeCloseTo(frame.y + frame.height, 0)
    expect(await page.locator('main').evaluate((main) => main.scrollHeight - main.clientHeight)).toBe(0)
    // A widget opens its value, as anywhere on Home, and the bar opens the chart on its own.
    await expect(page.getByRole('link', { name: /^Speed over ground: / })).toHaveAttribute('href', /#\/data\//)
    await page.getByRole('link', { name: 'Open Freeboard-SK' }).click()
    await expect(page).toHaveURL(/#\/apps\/%40signalk%2Ffreeboard-sk$/)
  })

  test('keeps the chart running while values change, pages turn and the tablet is turned', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    await mark(page)
    const speed = page.getByRole('link', { name: /^Apparent wind speed: / })
    const before = await speed.getAttribute('aria-label')
    await expect(speed).not.toHaveAttribute('aria-label', before!)
    expect(await isMarked(page)).toBe(true)

    const width = () => inside(page).then((frame) => frame.evaluate(() => innerWidth))
    const shown = await width()
    await pages(page).getByRole('button', { name: 'Home' }).click()
    await expect(chart(page)).toBeHidden()
    // A chart that is squeezed to nothing meanwhile comes back showing another place.
    expect(await width()).toBe(shown)
    expect(await page.locator('main').evaluate((main) => main.scrollHeight - main.clientHeight)).toBe(0)
    await pages(page).getByRole('button', { name: 'Underway' }).click()
    await expect(chart(page)).toBeVisible()
    expect(await isMarked(page)).toBe(true)

    await page.setViewportSize({ width: 820, height: 1180 })
    // The page follows the new size a moment after it has it.
    await expect
      .poll(async () => {
        const [frame, first] = [(await chart(page).boundingBox())!, (await widgets(page).first().boundingBox())!]
        return first.y - (frame.y + frame.height)
      })
      .toBeGreaterThan(0)
    await page.setViewportSize(PHONE)
    await expect(handle(page)).toBeVisible()
    expect(await isMarked(page)).toBe(true)
  })

  test('a finger on the chart moves the chart, and one on a widget turns the page', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    const [x, y] = await middle(chart(page))
    await drag(page, [x - 150, y], [x + 150, y])
    expect(await (await inside(page)).evaluate(() => (window as unknown as { moves: number }).moves)).toBeGreaterThan(0)
    await expect(page).toHaveURL(/page=underway/)
    const [across, down] = await middle(widgets(page).nth(1))
    await drag(page, [across - 90, down], [across + 90, down])
    await expect(chart(page)).toBeHidden()
    await expect(page).not.toHaveURL(/page=/)
  })

  test('keeps a widget added to it, under the ones it found', async ({ page }) => {
    await seed([
      TWO[0]!,
      { ...UNDERWAY, items: [{ type: 'widget', id: 'house', widget: 'battery', root: 'electrical.batteries.house' }] }
    ])
    await standIn(page)
    await report(page)
    await openPage(page)
    await expect(page.locator('[data-widget="battery"]')).toBeVisible()
    await expect(widgets(page)).toHaveCount(4)
  })

  test('says so when there is no chart app, and still shows the widgets', async ({ page }) => {
    await seed(TWO)
    await page.route('**/skServer/webapps', (route) => route.fulfill({ json: [] }))
    await page.goto('./#/?page=underway')
    await expect(page.getByText('No chart app')).toBeVisible()
    await expect(page.getByRole('link', { name: 'See plugins' })).toBeVisible()
    await expect(widgets(page)).toHaveCount(4)
  })

  test('loads the real chart', async ({ page }) => {
    await seed(TWO)
    await openPage(page)
    await expect(page.frameLocator('iframe').locator('fb-map-toolbar').first()).toBeAttached()
  })

  test('someone who isn’t signed in sees it on a boat that shows itself to anyone', async ({ browser, baseURL }) => {
    const config = await (await admin.get('/skServer/security/config')).json()
    const allow = (allow_readonly: boolean) =>
      admin.put('/skServer/security/config', { data: { ...config, allow_readonly } })
    expect((await allow(true)).ok()).toBe(true)
    expect((await admin.post(`${APP_DATA}/global/${HOME}/pages`, { data: TWO })).ok()).toBe(true)
    const context = await browser.newContext({ baseURL, viewport: TABLET, storageState: { cookies: [], origins: [] } })
    try {
      const visitor = await context.newPage()
      await openPage(visitor)
      await expect(visitor.frameLocator('iframe').locator('fb-map-toolbar').first()).toBeAttached()
      await expect(widgets(visitor)).toHaveCount(4)
    } finally {
      await context.close()
      expect((await allow(config.allow_readonly)).ok()).toBe(true)
    }
  })

  for (const [how, fail] of Object.entries({
    'the server answers with an error': { status: 500, body: 'Broken' },
    'the server can’t be reached': undefined
  }))
    test(`says so when ${how}, and tries again`, async ({ page }) => {
      await seed(TWO)
      await page.route(CHART, (route) => (fail ? route.fulfill(fail) : route.abort()))
      await page.goto('./#/?page=underway')
      await expect(page.getByText('Freeboard-SK didn’t load')).toBeVisible()
      await expect(widgets(page)).toHaveCount(4)
      await page.unroute(CHART)
      await standIn(page)
      await page.getByRole('button', { name: 'Try again' }).click()
      await hasLoaded(page)
    })

  test('says so when the chart takes too long, and shows it if it comes', async ({ page }) => {
    await seed(TWO)
    await page.clock.install()
    let answer = () => {}
    const answered = new Promise<void>((resolve) => (answer = resolve))
    await page.route(CHART, async (route) => {
      await answered
      await route.fulfill({ contentType: 'text/html', body: 'chart' })
    })
    await page.goto('./#/?page=underway', { waitUntil: 'commit' })
    await expect(page.getByRole('status', { name: 'Loading Freeboard-SK' })).toBeAttached()
    await page.clock.fastForward(21_000)
    await expect(page.getByText('Freeboard-SK is taking a long time')).toBeVisible()
    answer()
    await hasLoaded(page)
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: PHONE, hasTouch: true })

  test('the panel shows the main values, and opens and closes without touching the chart', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    await mark(page)
    const size = await chart(page).boundingBox()
    await expect(summary(page).getByRole('listitem')).toHaveCount(4)
    await expect(summary(page)).toContainText(/Speed over ground: \d/)
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'false')
    // What is out of sight is out of reach of the keyboard and a screen reader too.
    await expect(page.getByRole('link', { name: /^Speed over ground: / })).toHaveCount(0)

    await handle(page).focus()
    await page.keyboard.press('Enter')
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('link', { name: /^Speed over ground: / })).toBeInViewport({ ratio: 1 })
    await expect(summary(page)).toHaveCount(0)
    await page.getByRole('link', { name: /^Speed over ground: / }).focus()
    await page.keyboard.press('Escape')
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(handle(page)).toBeFocused()

    // Touching the values opens it too.
    await summary(page).click()
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    expect(await chart(page).boundingBox()).toEqual(size)
    expect(await isMarked(page)).toBe(true)
  })

  test('the panel is pulled up and down, and a pull turns no page', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    await expect(summary(page).getByRole('listitem')).toHaveCount(4)
    const [x, y] = await middle(summary(page))
    await drag(page, [x, y], [x + 30, y - 250])
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    // From a widget, which the end of the drag doesn't open.
    const [across, down] = await middle(widgets(page).first())
    await drag(page, [across, down], [across + 20, down + 220])
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(page).toHaveURL(/#\/\?page=underway$/)
    // A mouse is over the chart as soon as it leaves the panel.
    const [left, top] = await middle(handle(page))
    await page.mouse.move(left, top)
    await page.mouse.down()
    await page.mouse.move(left, top - 250, { steps: 4 })
    await page.mouse.up()
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    await handle(page).click()
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'false')
    // Sideways it is a swipe, which leaves the panel as it is.
    await drag(page, [x - 90, y], [x + 90, y])
    await expect(chart(page)).toBeHidden()
  })

  test('nothing runs off the side, down to the narrowest phone', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 700 })
      for (const each of ['main', 'ul[aria-label="Main values"]'])
        expect(await page.locator(each).evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    }
  })

  test('its name and icon change while editing, and the chart keeps running', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    await mark(page)
    await page.getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Edit Home' }).click()
    await page.getByRole('textbox', { name: 'Page name' }).fill('Passage')
    await expect(page.getByRole('heading', { level: 1, name: 'Passage' })).toBeAttached()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Underway' })).toBeVisible()
    expect(await isMarked(page)).toBe(true)
  })
})
