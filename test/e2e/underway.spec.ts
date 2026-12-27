import { expect, SIGNED_IN, test, type APIRequestContext, type Locator, type Page } from '../fixtures'
import { report } from './boat'

const APP_DATA = '/signalk/v1/applicationData'
const HOME = 'signalk-ui/1.0.0/home'
const FREEBOARD = { type: 'app', id: '@signalk/freeboard-sk' }
const KIP = { type: 'app', id: '@mxtommy/kip' }
const FRAME = { type: 'frame', id: 'chart', app: FREEBOARD.id }
const reading = (path: string, id = path) => ({
  type: 'widget',
  id,
  widget: 'number',
  size: '2x1',
  paths: { value: { path } }
})
const READINGS = [
  'navigation.speedOverGround',
  'environment.depth.belowTransducer',
  'environment.wind.speedApparent',
  'navigation.courseOverGroundTrue'
].map((path) => reading(path))
/** What the Underway preset makes, which is a page like any other. */
const UNDERWAY = { id: 'underway', name: 'Underway', icon: 'sailboat', items: [FRAME, ...READINGS] }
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
type Point = [number, number]
/** Fingers as real touches, so the page sees every event it would from a screen. Each call says where all of them are. */
const fingers = async (page: Page) => {
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: Point[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) })
  return { touch, detach: () => client.detach() }
}
/** A finger moved in steps. */
const drag = async (page: Page, from: Point, to: Point) => {
  const { touch, detach } = await fingers(page)
  await touch('touchStart', from)
  for (let step = 1; step <= 8; step++) {
    const share = step / 8
    await touch('touchMove', [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share])
  }
  await touch('touchEnd')
  await detach()
}
const gallery = (page: Page) => page.getByRole('dialog', { name: 'Add a widget' })
const settings = (page: Page) => page.getByRole('dialog', { name: 'Widget settings' })
const size = (page: Page, name: 'Icon' | 'Pane') =>
  settings(page).getByRole('group', { name: 'Size' }).getByRole('button', { name })
const chooseApp = async (page: Page, name: string) => {
  await settings(page).getByRole('button', { name: /^App/ }).click()
  await settings(page).getByRole('list', { name: 'Apps' }).getByRole('button', { name }).click()
}
const editHome = async (page: Page) => {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit Home' }).click()
}
const save = async (page: Page) => {
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes(`${HOME}/pages`)
  )
  // A menu that is still closing swallows the press on Done.
  await expect(page.locator('[role=menu]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  expect((await saved).ok()).toBe(true)
}
const middle = async (of: Locator): Promise<Point> => {
  const box = (await of.boundingBox())!
  return [box.x + box.width / 2, box.y + box.height / 2]
}

test.describe('on a tablet', () => {
  test.use({ viewport: TABLET, hasTouch: true })

  test('is made from its preset as an ordinary page, which can be changed like any other', async ({ page }) => {
    await seed([{ items: [FREEBOARD] }])
    await standIn(page)
    await page.goto('./')
    await editHome(page)
    await pages(page).getByRole('button', { name: 'Add page' }).click()
    await page
      .getByRole('dialog', { name: 'Add a page' })
      .getByRole('button', { name: /^Underway.*5 found$/ })
      .click()
    await expect(page.getByRole('heading', { level: 1, name: 'Underway' })).toBeAttached()
    await expect(chart(page)).toBeVisible()
    await page.getByRole('button', { name: /^Remove .*wind speed/i }).click()
    await expect(widgets(page)).toHaveCount(3)
    // A widget has all it has elsewhere.
    await page.getByRole('button', { name: 'Arrange Speed over ground' }).click()
    await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeEnabled()
    const narrower = page.getByRole('menuitem', { name: 'Narrower' })
    for (let press = 0; press < 4; press++) await narrower.click()
    await page.keyboard.press('Escape')
    await save(page)

    const now = (await stored()).pages
    expect(now[0].items).toEqual([FREEBOARD])
    expect(now[1]).toEqual({
      id: expect.any(String),
      name: 'Underway',
      icon: 'sailboat',
      items: [
        { ...FRAME, id: expect.any(String), place: [0, 0, 16, 16] },
        // Drawn as a small one now, on a phone too.
        expect.objectContaining({ widget: 'number', size: '1x1', place: [16, 0, 4, 4] }),
        expect.objectContaining({ widget: 'number', size: '2x1' }),
        expect.objectContaining({ widget: 'number', size: '2x1' })
      ]
    })
  })

  test('the chart can be removed, and any app put in its place', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await page.route('**/@mxtommy/kip/', (route) => route.fulfill({ contentType: 'text/html', body: 'Instruments' }))
    await openPage(page)
    await editHome(page)
    await page.getByRole('button', { name: 'Remove Freeboard-SK' }).click()
    await expect(chart(page)).toHaveCount(0)
    await expect(widgets(page)).toHaveCount(4)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await gallery(page).getByRole('button', { name: /^App/ }).click()
    const add = settings(page).getByRole('button', { name: 'Add', exact: true })
    await expect(add).toBeDisabled()
    await chooseApp(page, 'KIP')
    await size(page, 'Pane').click()
    await add.click()
    await expect(page.frameLocator('iframe[title="KIP"]').getByText('Instruments')).toBeVisible()
    // Another finds no room, and goes on a dashboard of its own, which is shown.
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await gallery(page).getByRole('textbox', { name: 'Search widgets' }).fill('freeboard')
    await gallery(page).getByRole('button', { name: 'Freeboard-SK' }).click()
    await size(page, 'Pane').click()
    await add.click()
    await hasLoaded(page)
    await expect(page.getByText('Underway is full')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Arrange Freeboard-SK' })).toBeVisible()
    await save(page)
    // Each has the largest space there was: where the chart had been, and then a dashboard of its own.
    const { pages: now } = await stored()
    expect(now[1].items[0]).toMatchObject({ type: 'frame', app: '@mxtommy/kip', place: [0, 0, 16, 16] })
    expect(now[2].items).toMatchObject([{ type: 'frame', app: FREEBOARD.id }])
  })

  test('two apps run side by side with a third across the bottom, and trade places without starting over', async ({
    page
  }) => {
    const other = (id: string, app: string) => ({ type: 'frame', id, app })
    // The ids are in another order than the frames are.
    const frames = [FRAME, other('b', KIP.id), other('a', 'signalk-gone')]
    await seed([TWO[0]!, { ...UNDERWAY, items: [...frames, ...READINGS] }])
    await standIn(page)
    await page.route('**/@mxtommy/kip/', (route) => route.fulfill({ contentType: 'text/html', body: 'Instruments' }))
    await openPage(page)
    await mark(page)
    const kip = page.locator('iframe[title="KIP"]')
    const gone = page.getByText('isn’t here')
    const box = async (of: Locator) => (await of.boundingBox())!
    const [one, two, three] = [await box(chart(page)), await box(kip), await box(gone)]
    expect(two.x).toBeGreaterThanOrEqual(one.x + one.width)
    expect([two.y, two.width, two.height].map(Math.round)).toEqual([one.y, one.width, one.height].map(Math.round))
    expect(three.y).toBeGreaterThan(one.y + one.height)
    // In the middle of the whole width.
    expect(Math.abs(three.x + three.width / 2 - (one.x + two.x + two.width) / 2)).toBeLessThan(2)
    expect((await box(widgets(page).first())).x).toBeGreaterThan(two.x + two.width)

    // Each is opened on its own from the bar.
    await page.getByRole('button', { name: 'Open an app' }).click()
    await expect(page.getByRole('menuitem')).toHaveText(['Freeboard-SK', 'KIP'])
    await page.keyboard.press('Escape')

    await editHome(page)
    await page.getByRole('button', { name: 'Arrange Freeboard-SK' }).click()
    await expect(page.getByRole('menuitem', { name: 'Move left' })).toBeDisabled()
    await page.getByRole('menuitem', { name: 'Move right' }).click()
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await box(kip)).x).toBe(one.x)
    expect((await box(chart(page))).x).toBe(two.x)
    expect(await isMarked(page)).toBe(true)
    await save(page)
    expect((await stored()).pages[1].items.map(({ id }: { id: string }) => id)).toEqual([
      'b',
      'chart',
      READINGS[0]!.id,
      READINGS[1]!.id,
      'a',
      READINGS[2]!.id,
      READINGS[3]!.id
    ])

    // A phone shows the first, and an icon for each of the others, installed or not. Those that run keep running.
    await page.setViewportSize(PHONE)
    await expect(handle(page)).toBeVisible()
    await expect(kip).toBeVisible()
    await expect(chart(page)).toBeHidden()
    expect((await box(kip)).width).toBe(PHONE.width)
    expect(await isMarked(page)).toBe(true)
    await handle(page).click()
    await expect(page.getByRole('link', { name: 'Freeboard-SK', exact: true })).toBeVisible()
    await expect(page.locator('a[href*="signalk-gone"]')).toBeVisible()
    await page.setViewportSize(TABLET)
    await expect(chart(page)).toBeVisible()
    expect(await isMarked(page)).toBe(true)
  })

  test('Escape while an edge is held leaves everything as it was', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    await editHome(page)
    const width = async () => Math.round((await chart(page).boundingBox())!.width)
    const was = (await chart(page).boundingBox())!
    await page.mouse.move(was.x + was.width, was.y + 300)
    await page.mouse.down()
    await page.mouse.move(was.x + was.width - 150, was.y + 300, { steps: 5 })
    await expect.poll(width).toBeLessThan(was.width - 100)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0)
    await expect.poll(width).toBe(Math.round(was.width))
    await page.mouse.up()
    expect(await width()).toBe(Math.round(was.width))
  })

  test('things are dragged anywhere and resized by their edges, and the chart keeps running', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    await mark(page)
    await editHome(page)
    const box = async (of: Locator) => (await of.boundingBox())!
    const pull = async (from: Point, to: Point, during?: () => Promise<void>) => {
      await page.mouse.move(...from)
      await page.mouse.down()
      await page.mouse.move(...to, { steps: 8 })
      await during?.()
      await page.mouse.up()
      // Clicks are ignored for a moment after a drop, sooner than a person could make one.
      await page.waitForTimeout(100)
    }
    const was = await box(chart(page))
    const board = await box(page.locator('[data-board]'))
    const cell = board.width / 24

    // The chart gets narrower by its edge, and the space it leaves stays empty.
    await pull([was.x + was.width, was.y + 300], [was.x + was.width - 4 * cell, was.y + 300])
    const narrow = await box(chart(page))
    expect(narrow.width).toBeCloseTo(was.width - 4 * cell, 0)
    const speed = widgets(page).first()
    expect((await box(speed)).x).toBeGreaterThan(narrow.x + narrow.width + 3 * cell)

    // By its corner a widget takes that space.
    const small = await box(speed)
    await page
      .locator('[data-board] li')
      .first()
      .getByRole('button', { name: /^Arrange / })
      .hover()
    await pull([small.x + 2, small.y + 60], [small.x + 2 - 4 * cell, small.y + 60])
    expect((await box(speed)).width).toBeCloseTo(small.width + 4 * cell, 0)

    // The chart goes to the other side, and the widgets to where it was.
    await pull([was.x + 200, was.y + 300], [was.x + 200 + 12 * cell, was.y + 300], async () => {
      await expect(page.locator('[data-landing]')).toBeVisible()
    })
    await expect(page.locator('[data-landing]')).toHaveCount(0)
    await expect(page.getByRole('menu')).toHaveCount(0)
    const moved = await box(chart(page))
    expect(moved.x + moved.width).toBeCloseTo(board.x + board.width - 4, 0)
    for (const widget of await widgets(page).all()) expect((await box(widget)).x).toBeLessThan(moved.x)
    expect(await isMarked(page)).toBe(true)

    await save(page)
    await page.reload()
    await hasLoaded(page)
    expect((await box(chart(page))).x).toBeCloseTo(moved.x, 0)
    // The first app is still the one a phone shows.
    await page.setViewportSize(PHONE)
    await expect(handle(page)).toBeVisible()
    await expect(chart(page)).toBeVisible()
  })

  test('an app goes from its icon to the page and back', async ({ page }) => {
    await seed([{ items: [FREEBOARD, reading('navigation.speedOverGround')] }])
    await standIn(page)
    await page.goto('./')
    await editHome(page)
    await page.getByRole('button', { name: 'Arrange Freeboard-SK' }).click()
    await page.getByRole('menuitem', { name: 'Pane' }).click()
    await hasLoaded(page)
    await expect(widgets(page)).toHaveCount(1)
    const cover = page.getByRole('button', { name: 'Arrange Freeboard-SK' })
    await cover.click()
    const menu = page.getByRole('menu', { name: 'Arrange Freeboard-SK' })
    await expect(menu).toBeInViewport({ ratio: 1 })
    await menu.getByRole('menuitem', { name: 'Icon' }).click()
    await expect(chart(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Arrange Freeboard-SK' })).toBeVisible()
  })

  test('an app’s settings change which one it is and its size, and an icon is on each page once', async ({ page }) => {
    await seed([{ items: [FREEBOARD, KIP] }, { ...UNDERWAY, items: [FRAME, ...READINGS] }])
    await standIn(page)
    await page.route('**/@mxtommy/kip/', (route) => route.fulfill({ contentType: 'text/html', body: 'Instruments' }))
    await openPage(page)
    await editHome(page)
    await page.getByRole('button', { name: 'Arrange Freeboard-SK' }).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    await expect(size(page, 'Pane')).toHaveAttribute('aria-pressed', 'true')
    await chooseApp(page, 'KIP')
    await settings(page).getByRole('button', { name: 'Save' }).click()
    await expect(page.frameLocator('iframe[title="KIP"]').getByText('Instruments')).toBeVisible()
    await expect(chart(page)).toHaveCount(0)

    // Home has the icon of KIP, and this page can have it too.
    await page.getByRole('button', { name: 'Arrange KIP' }).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    await size(page, 'Icon').click()
    await settings(page).getByRole('button', { name: 'Save' }).click()
    await expect(page.locator('iframe')).toHaveCount(0)
    // With its icon there, another widget for it can only be large.
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await gallery(page).getByRole('textbox', { name: 'Search widgets' }).fill('kip')
    await gallery(page).getByRole('button', { name: 'KIP' }).click()
    await expect(size(page, 'Icon')).toBeDisabled()
    await expect(size(page, 'Pane')).toHaveAttribute('aria-pressed', 'true')
    await settings(page).getByRole('button', { name: 'Widgets' }).click()
    await gallery(page).getByRole('button', { name: 'Close' }).click()
    // Off this page, and still on the other.
    await page.getByRole('button', { name: 'Remove KIP' }).click()
    await save(page)
    const saved = (await stored()).pages
    expect(saved[0].items).toEqual([FREEBOARD, KIP])
    expect(saved[1].items).toHaveLength(4)
  })

  test('says so when the app is no longer installed, and lets it be removed', async ({ page }) => {
    await seed([TWO[0]!, { ...UNDERWAY, items: [{ ...FRAME, app: 'signalk-gone' }, ...READINGS] }])
    await page.goto('./#/?page=underway')
    await expect(page.getByText(/isn’t here$/)).toBeVisible()
    await expect(page.getByText('It may have been disabled or uninstalled.')).toBeVisible()
    await expect(widgets(page)).toHaveCount(4)
    await editHome(page)
    await page.getByRole('button', { name: /^Remove .*gone/i }).click()
    await expect(page.getByText(/isn’t here$/)).toHaveCount(0)
  })

  test('the app has the whole page when nothing is beside it', async ({ page }) => {
    await seed([TWO[0]!, { ...UNDERWAY, items: [FRAME] }])
    await standIn(page)
    await openPage(page)
    const main = (await page.locator('main').boundingBox())!
    expect((await chart(page).boundingBox())!.width).toBeGreaterThan(main.width * 0.85)
    await page.setViewportSize(PHONE)
    await expect(handle(page)).toHaveCount(0)
    await expect.poll(async () => (await chart(page).boundingBox())!.width).toBe(PHONE.width)
    await expect(pages(page)).toBeInViewport({ ratio: 1 })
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

    // The smaller ones have no room for tabs, and still have everything where it was put.
    for (const width of [820, 768, 744]) {
      await page.setViewportSize({ width, height: 1024 })
      // The page follows the new size a moment after it has it.
      await expect
        .poll(async () => {
          const [frame, first] = [(await chart(page).boundingBox())!, (await widgets(page).first().boundingBox())!]
          return first.x - (frame.x + frame.width)
        })
        .toBeGreaterThan(0)
      await expect(handle(page)).toHaveCount(0)
      await expect(widgets(page).last()).toBeInViewport({ ratio: 1 })
      await expect(pages(page).getByRole('button', { name: 'Home' })).toBeVisible()
    }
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

  for (const [turned, viewport] of [
    ['on its side', TABLET],
    ['upright', { width: TABLET.height, height: TABLET.width }]
  ] as const)
    test(`keeps a widget added to it under the ones it found, which stay in their column, ${turned}`, async ({
      page
    }) => {
      await page.setViewportSize(viewport)
      const places = async () =>
        Promise.all((await widgets(page).all()).map(async (widget) => (await widget.boundingBox())!))
      await seed(TWO)
      await standIn(page)
      await report(page)
      await openPage(page)
      await expect(widgets(page)).toHaveCount(4)
      const alone = await places()
      await seed([
        TWO[0]!,
        {
          ...UNDERWAY,
          items: [
            ...UNDERWAY.items,
            { type: 'widget', id: 'house', widget: 'battery', root: 'electrical.batteries.house' }
          ]
        }
      ])
      await page.reload()
      await hasLoaded(page)
      const added = page.locator('[data-widget="battery"]')
      await expect(added).toBeAttached()
      await expect(widgets(page)).toHaveCount(4)
      const now = await places()
      // They can be shorter, to make room, but stay in the same column.
      for (const [index, { x, y, width }] of now.entries()) {
        expect(x).toBeCloseTo(alone[index]!.x, 0)
        expect(width).toBeCloseTo(alone[index]!.width, 0)
        expect(y > now[0]!.y).toBe(alone[index]!.y > alone[0]!.y)
      }
      expect((await added.boundingBox())!.y).toBeGreaterThan(Math.max(...now.map(({ y, height }) => y + height)))
    })

  test('is made without a chart when there is no chart app', async ({ page }) => {
    await seed([{ items: [FREEBOARD] }])
    await page.route('**/skServer/webapps', (route) => route.fulfill({ json: [{ name: '@mxtommy/kip' }] }))
    await page.goto('./')
    await editHome(page)
    await pages(page).getByRole('button', { name: 'Add page' }).click()
    await page
      .getByRole('dialog', { name: 'Add a page' })
      .getByRole('button', { name: /^Underway.*4 found$/ })
      .click()
    await expect(widgets(page)).toHaveCount(4)
    await expect(page.locator('iframe')).toHaveCount(0)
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
    try {
      expect((await allow(true)).ok()).toBe(true)
      expect((await admin.post(`${APP_DATA}/global/${HOME}/pages`, { data: TWO })).ok()).toBe(true)
      // Closed with the browser, so nothing about it stands in the way of putting the server back.
      const visitor = await browser.newPage({ baseURL, viewport: TABLET, storageState: { cookies: [], origins: [] } })
      await openPage(visitor)
      await expect(visitor.frameLocator('iframe').locator('fb-map-toolbar').first()).toBeAttached()
      await expect(widgets(visitor)).toHaveCount(4)
      await visitor.close()
    } finally {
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

  test('shows a chart that is there, though asking the server about it got no answer', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await page.route(CHART, (route) => (route.request().method() === 'HEAD' ? route.abort() : route.fallback()))
    await openPage(page)
    await expect(widgets(page)).toHaveCount(4)
    await expect(page.getByText('Freeboard-SK didn’t load')).toHaveCount(0)
  })

  test('turns from page to page without anything else moving', async ({ page }) => {
    const KIP_PAGE = { id: 'kip', name: 'KIP', items: [{ type: 'frame', id: 'kip-frame', app: KIP.id }] }
    await seed([...TWO, KIP_PAGE])
    await standIn(page)
    await page.route('**/@mxtommy/kip/', (route) => route.fulfill({ contentType: 'text/html', body: 'Instruments' }))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    // Narrow enough that the buttons beside the tabs decide where the tabs are.
    await page.setViewportSize({ width: 820, height: 1180 })
    await openPage(page)
    const tab = (name: string) =>
      page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name, exact: true })
    /** Everywhere the tabs and the page being left were while `name` came in, and how far the page reached outside. */
    const turnTo = async (name: string, leaving?: string) => {
      const seen = page.evaluate(async (leaving) => {
        const main = document.querySelector('main')!
        const tabs = new Set<number>()
        const left = new Set<number>()
        const came = new Set<number>()
        let outside = 0
        const start = performance.now()
        while (performance.now() - start < 800) {
          await new Promise(requestAnimationFrame)
          tabs.add(Math.round(document.querySelector('nav[aria-label="Pages"]')!.getBoundingClientRect().x))
          const frame = leaving && document.querySelector(`iframe[title="${leaving}"]`)
          if (frame && getComputedStyle(frame).visibility === 'visible')
            left.add(Math.round(frame.getBoundingClientRect().x))
          const shown = [...document.querySelectorAll('iframe')].find(
            (each) => getComputedStyle(each).visibility === 'visible'
          )
          if (shown && shown !== frame) came.add(Math.round(shown.getBoundingClientRect().x))
          outside = Math.max(outside, main.scrollWidth - main.clientWidth)
        }
        return { tabs: tabs.size, left: left.size, outside, slid: came.size > 1 }
      }, leaving)
      await tab(name).click()
      return seen
    }
    const still = { tabs: 1, left: 1, outside: 0, slid: true }
    expect(await turnTo('KIP', 'Freeboard-SK')).toEqual(still)
    expect(await turnTo('Underway', 'KIP')).toEqual(still)
    expect(await turnTo('KIP', 'Freeboard-SK')).toEqual(still)
    expect(await turnTo('Home', 'KIP')).toEqual({ ...still, slid: false })
    expect(await turnTo('Underway')).toEqual({ ...still, left: 0 })
    // A page that is moved among the others is the one that was showing already.
    await editHome(page)
    await page.evaluate(() =>
      addEventListener('animationstart', ({ animationName }) => {
        if (animationName.startsWith('page-')) document.documentElement.dataset.slid = 'yes'
      })
    )
    await page.getByRole('button', { name: 'Move page later' }).click()
    await page.waitForTimeout(400)
    await expect(page.locator('html')).not.toHaveAttribute('data-slid')
  })

  test('leaves the chart be when it leads to another site', async ({ page, baseURL }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    const elsewhere = baseURL!.replace('localhost', '127.0.0.1')
    expect(elsewhere).not.toBe(baseURL)
    await page.route(`${elsewhere}/help`, (route) => route.fulfill({ contentType: 'text/html', body: 'Help' }))
    await (await inside(page)).evaluate((to) => void (location.href = to), `${elsewhere}/help`)
    await expect(page.frameLocator('iframe').getByText('Help')).toBeVisible()
    await expect(page.getByText('Freeboard-SK didn’t load')).toHaveCount(0)
  })

  test('keeps the chart running when the server fails to say again what there is', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await page.clock.install()
    await openPage(page)
    await mark(page)
    let failed = 0
    for (const each of ['**/skServer/webapps', `**${APP_DATA}/**`])
      await page.route(each, (route) => (failed++, route.fulfill({ status: 500, body: 'Broken' })))
    // Long enough for what was read to be read again when the page is looked at.
    await page.clock.fastForward(60_000)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
    await expect.poll(() => failed).toBeGreaterThanOrEqual(3)
    await page.clock.fastForward(30_000)
    await expect(widgets(page)).toHaveCount(4)
    expect(await isMarked(page)).toBe(true)
  })

  test('is made with the chart opened last', async ({ page }) => {
    await seed([{ items: [FREEBOARD] }])
    await admin.post(`${APP_DATA}/user/${HOME}/lastUsed`, { data: { 'signalk-binnacle': 5 } })
    await standIn(page)
    await page.route('**/skServer/webapps', (route) =>
      route.fulfill({ json: [{ name: '@signalk/freeboard-sk' }, { name: 'signalk-binnacle' }] })
    )
    await page.goto('./')
    await editHome(page)
    await pages(page).getByRole('button', { name: 'Add page' }).click()
    await page
      .getByRole('dialog', { name: 'Add a page' })
      .getByRole('button', { name: /^Underway/ })
      .click()
    await expect(page.locator('iframe[title="Binnacle"]')).toBeAttached()
    await expect(chart(page)).toHaveCount(0)
  })

  test('counts a chart opened from its plugin page as opened', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await page.goto(`./#/plugins/${encodeURIComponent(FREEBOARD.id)}`)
    await page.getByRole('link', { name: 'Open' }).click()
    await expect(chart(page)).toBeVisible()
    await expect.poll(async () => (await stored()).lastUsed).toEqual({ [FREEBOARD.id]: expect.any(Number) })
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

  test('an app beside the first is its icon, and only the first starts', async ({ page }) => {
    await seed([TWO[0]!, { ...UNDERWAY, items: [FRAME, ...READINGS, { type: 'frame', id: 'kip', app: KIP.id }] }])
    await standIn(page)
    await openPage(page)
    await expect(page.locator('iframe')).toHaveCount(1)
    // The bar has them all, with the panel closed too.
    await page.getByRole('button', { name: 'Open an app' }).click()
    await expect(page.getByRole('menuitem')).toHaveText(['Freeboard-SK', 'KIP'])
    await page.keyboard.press('Escape')
    await editHome(page)
    await handle(page).click()
    await page.getByRole('button', { name: 'Arrange KIP' }).click()
    const menu = page.getByRole('menu', { name: 'Arrange KIP' })
    // It is a pane on larger screens, and says so here.
    await expect(menu.getByRole('menuitem', { name: 'Pane' }).locator('svg')).toHaveCount(2)
    await menu.getByRole('menuitem', { name: 'Icon' }).click()
    await save(page)
    expect((await stored()).pages[1].items.at(-1)).toEqual(KIP)
    await page.getByRole('link', { name: 'KIP', exact: true }).click()
    await expect(page).toHaveURL(/apps\/%40mxtommy%2Fkip/)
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

  test('a second finger leaves the panel to the first', async ({ page }) => {
    await seed(TWO)
    await standIn(page)
    await openPage(page)
    await expect(summary(page).getByRole('listitem')).toHaveCount(4)
    const [x, y] = await middle(summary(page))
    const top = async () => (await handle(page).boundingBox())!.y
    const closed = await top()
    const { touch, detach } = await fingers(page)
    await touch('touchStart', [x, y])
    for (const up of [20, 40, 60, 80]) await touch('touchMove', [x, y - up])
    await expect.poll(top).toBeLessThan(closed - 40)
    await touch('touchStart', [x, y - 80], [x + 80, y])
    await touch('touchMove', [x, y - 20], [x + 80, y])
    await touch('touchEnd')
    await detach()
    await expect.poll(top).toBe(closed)
    await handle(page).click()
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    await expect.poll(top).toBeLessThan(closed - 100)
  })

  test('an open panel leaves its handle and some of the chart in sight on a short screen', async ({ page }) => {
    const added = ['a', 'b', 'c', 'd'].map((id) => reading('navigation.speedThroughWater', id))
    await seed([TWO[0]!, { ...UNDERWAY, items: [...UNDERWAY.items, ...added] }])
    await page.setViewportSize({ width: 390, height: 340 })
    await standIn(page)
    await openPage(page)
    await editHome(page)
    await expect(page.getByRole('textbox', { name: 'Page name' })).toBeVisible()
    await handle(page).click()
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    const [frame, grip] = [(await chart(page).boundingBox())!, (await handle(page).boundingBox())!]
    expect(grip.y - frame.y).toBeGreaterThan(10)
    // A click lands on what is in front.
    await handle(page).click()
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'false')
  })

  test('on its side, the field that names the page is over the chart', async ({ page }) => {
    await seed(TWO)
    await page.setViewportSize({ width: 667, height: 375 })
    await standIn(page)
    await openPage(page)
    await editHome(page)
    const field = (await page.getByRole('textbox', { name: 'Page name' }).boundingBox())!
    const frame = (await chart(page).boundingBox())!
    expect(field.y + field.height).toBeLessThanOrEqual(frame.y)
    expect(frame.width).toBeGreaterThan(380)
  })

  test('the closed panel colors what is wrong, and uses the name someone chose', async ({ page }) => {
    const house = {
      capacity: { stateOfCharge: { value: 0.8, meta: { units: 'ratio' } } },
      temperature: { value: 340, meta: { units: 'K', zones: [{ lower: 330, state: 'alarm', message: 'Hot' }] } }
    }
    await page.routeWebSocket('**/signalk/v1/stream**', () => {})
    await report(page, { electrical: { batteries: { house } }, navigation: { speedOverGround: { value: 3 } } })
    const speed = { ...reading('navigation.speedOverGround'), options: { name: 'full' } }
    const battery = { type: 'widget', id: 'house', widget: 'battery', root: 'electrical.batteries.house' }
    await seed([TWO[0]!, { ...UNDERWAY, items: [FRAME, battery, speed] }])
    await standIn(page)
    await openPage(page)
    const [first, second] = [summary(page).getByRole('listitem').first(), summary(page).getByRole('listitem').last()]
    await expect(second.locator('[aria-hidden]')).toContainText('Speed over ground')
    const colorOf = (of: Locator) => of.evaluate((element) => getComputedStyle(element).color)
    const plain = await colorOf(second.locator('.tabular-nums'))
    await expect(first.locator('.tabular-nums')).toContainText('0.8')
    expect(await colorOf(first.locator('.tabular-nums'))).toBe(plain)
    expect(await colorOf(first.locator('.truncate'))).not.toBe(await colorOf(second.locator('.truncate')))
  })

  test('says who took the photo while the panel is closed', async ({ page }) => {
    const home = { pages: TWO, background: { kind: 'auto' } }
    expect((await admin.post(`${APP_DATA}/user/${HOME}`, { data: home })).ok()).toBe(true)
    await standIn(page)
    await openPage(page)
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByText('Photo by')).toHaveCount(1)
    await expect(page.getByText('Photo by')).toBeInViewport({ ratio: 1 })
  })

  for (const width of [320, 390])
    test(`the closed panel marks a value in an alarm zone ${width} wide, and its number stays as it was`, async ({
      page
    }) => {
      const boat = (state: string) => ({
        environment: {
          depth: {
            belowTransducer: {
              value: 1.8,
              $source: 'test',
              timestamp: new Date().toISOString(),
              meta: { units: 'm', zones: [{ upper: 2, state, message: 'Shallow' }] }
            }
          }
        }
      })
      await page.routeWebSocket('**/signalk/v1/stream**', () => {})
      await seed(TWO)
      await page.setViewportSize({ width, height: 700 })
      await standIn(page)
      const depth = summary(page).getByRole('listitem').nth(1)
      const box = () => depth.locator('.tabular-nums').boundingBox()
      await report(page, boat('normal'))
      await openPage(page)
      await expect(depth).toContainText('1.8')
      await page.evaluate(() => document.fonts.ready)
      await expect(summary(page).locator('[data-mark]')).toHaveCount(0)
      const before = await box()

      await report(page, boat('alarm'))
      await page.reload()
      await hasLoaded(page)
      await expect(summary(page).locator('[data-mark]')).toHaveCount(1)
      await expect(depth.locator('[data-mark=alarm]')).toBeVisible()
      await expect(depth).toContainText('1.8 m, Alarm, Shallow')
      await page.evaluate(() => document.fonts.ready)
      expect(await box()).toEqual(before)
    })

  for (const width of [320, 390])
    test(`long numbers are readable and apart from each other ${width} wide`, async ({ page }) => {
      const long = (value: number, symbol: string, displayFormat: string) => ({
        value,
        $source: 'test',
        timestamp: new Date().toISOString(),
        meta: { units: 'x', displayUnits: { formula: 'value', symbol, displayFormat } }
      })
      // Nothing new arrives, so these stay.
      await page.routeWebSocket('**/signalk/v1/stream**', () => {})
      await report(page, {
        navigation: { speedOverGround: long(123.456, 'kn', '0.000'), courseOverGroundTrue: long(-123.4, '°', '0.0') },
        environment: {
          depth: { belowTransducer: long(12345.6, 'ft', '0.0') },
          wind: { speedApparent: long(123.456, 'km/h', '0.000') }
        }
      })
      await seed(TWO)
      await page.setViewportSize({ width, height: 700 })
      await standIn(page)
      await openPage(page)
      await expect(summary(page)).toContainText('12345.6')
      const shown = await summary(page)
        .getByRole('listitem')
        .evaluateAll((all) =>
          all.map((item) => {
            const number = item.querySelector('.tabular-nums')!
            const words = document.createRange()
            words.selectNodeContents(number.parentElement!)
            const [share, drawn] = [item.getBoundingClientRect(), words.getBoundingClientRect()]
            return {
              text: number.textContent,
              size: parseFloat(getComputedStyle(number).fontSize),
              fits: drawn.left >= share.left && drawn.right <= share.right && drawn.bottom <= share.bottom
            }
          })
        )
      expect(shown).toHaveLength(4)
      for (const { text, size, fits } of shown) {
        expect(size, `${text}`).toBeGreaterThanOrEqual(12)
        expect(fits, `${text}`).toBe(true)
      }
      if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/long-numbers-${width}.png` })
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
    await editHome(page)
    await page.getByRole('textbox', { name: 'Page name' }).fill('Passage')
    await expect(page.getByRole('heading', { level: 1, name: 'Passage' })).toBeAttached()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Underway' })).toBeVisible()
    expect(await isMarked(page)).toBe(true)
  })
})

test('names the tab after a first dashboard that an app leads, as its heading does', async ({ page }) => {
  await standIn(page)
  await seed([UNDERWAY])
  await page.goto('./')
  await hasLoaded(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Underway' })).toBeVisible()
  await expect(page).toHaveTitle('Underway · Signal K')
})
