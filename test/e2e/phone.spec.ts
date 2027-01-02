import { expect, SIGNED_IN, test, type APIRequestContext, type Locator, type Page } from '../fixtures'

/* The layout on a phone. See docs/specs/navigation.md. */

const HOME = '/signalk/v1/applicationData/user/signalk-ui/1.0.0/home'
const FREEBOARD = '@signalk/freeboard-sk'
const number = (id: string, path: string) => ({ type: 'widget', widget: 'number', id, paths: { value: { path } } })
const SPEED = number('speed', 'navigation.speedOverGround')
const DASHBOARDS = [
  { id: 'home', name: 'Home', items: [SPEED] },
  {
    id: 'sail',
    name: 'Sailing',
    icon: 'sailboat',
    items: [{ type: 'frame', id: 'chart', app: FREEBOARD }, SPEED, number('depth', 'environment.depth.belowTransducer')]
  },
  { id: 'tanks', name: 'Tanks', items: [] }
]

let admin: APIRequestContext
const seed = async (pages: object[]) => expect((await admin.post(`${HOME}/pages`, { data: pages })).ok()).toBe(true)
test.beforeEach(async ({ playwright, baseURL, page }) => {
  // The real chart takes the keyboard when it has loaded, and then Escape doesn't reach a menu.
  await page.route('**/@signalk/freeboard-sk/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Chart</p>' })
  )
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await seed(DASHBOARDS)
})
test.afterEach(async () => {
  await admin.post(HOME, { data: {} })
  await admin.dispose()
})
// Tiles wiggle while editing, and a click waits for its target to hold still.
test.use({ viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: 'reduce' } })

const row = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const button = (page: Page, name: string) => row(page).getByRole('button', { name, exact: true })
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const bell = (page: Page) => page.locator('[data-page-bar]').getByRole('link', { name: /^Notifications/ })
const title = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true })
const box = async (of: Locator) => (await of.boundingBox())!
/** Drags from the middle of something. */
const pull = async (page: Page, what: Locator, across: number, up: number) => {
  const { x, y, width, height } = await box(what)
  const [fromX, fromY] = [x + width / 2, y + height / 2]
  await page.mouse.move(fromX, fromY)
  await page.mouse.down()
  await page.mouse.move(fromX + across, fromY - up, { steps: 6 })
  // It has stopped before it is let go of, so it isn't a flick.
  await page.waitForTimeout(100)
  await page.mouse.up()
}
const edit = async (page: Page) => {
  await page.getByRole('main').getByRole('button', { name: 'More' }).click()
  await item(page, 'Edit').click()
}

test('a dashboard has its name in the row, and a swipe on it goes to the one beside it', async ({ page }) => {
  await page.goto('./')
  await expect(title(page, 'Home')).toBeAttached()
  await pull(page, button(page, 'Home'), 80, 0)
  // There is none before the first.
  await expect(button(page, 'Home')).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await pull(page, button(page, 'Home'), -20, 0)
  await expect(button(page, 'Home')).toBeVisible()
  // A key opens the list straight after one.
  await button(page, 'Home').press('Enter')
  await expect(page.getByRole('menuitem')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await pull(page, button(page, 'Home'), -80, 0)
  await expect(page).toHaveURL(/#\/dashboard\/sailing$/)
  await expect(title(page, 'Sailing')).toBeAttached()
  await pull(page, button(page, 'Sailing'), -80, 0)
  await expect(title(page, 'Tanks')).toBeAttached()
  await pull(page, button(page, 'Tanks'), -80, 0)
  await expect(button(page, 'Tanks')).toBeVisible()

  await button(page, 'Tanks').click()
  // It opens upward, so the first is nearest to the button.
  await expect(page.getByRole('menuitem')).toHaveText(['Tanks', 'Sailing', 'Home'])
  await expect(item(page, 'Tanks')).toHaveAttribute('aria-current', 'page')
  await item(page, 'Home').click()
  await expect(button(page, 'Home')).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('with one dashboard the name does nothing until it is edited', async ({ page }) => {
  await seed(DASHBOARDS.slice(0, 1))
  await page.goto('./')
  await expect(button(page, 'Home')).toBeDisabled()
  await edit(page)
  await button(page, 'Home').click()
  await item(page, 'Add a dashboard').click()
  await expect(page.getByRole('dialog', { name: 'Add a dashboard' })).toBeVisible()
})

test('the other places open over the dashboard, with Back and the bell, and have no row', async ({ page }) => {
  await page.goto('./#/dashboard/tanks')
  for (const [place, address] of [
    ['Data', /#\/data/],
    ['Plugins', /#\/plugins/],
    ['Settings', /#\/settings/]
  ] as const) {
    await button(page, 'Menu').click()
    await expect(page.getByRole('menuitem')).toHaveText(['Settings', 'Plugins', 'Data'])
    await item(page, place).click()
    await expect(page).toHaveURL(address)
    await expect(row(page)).toHaveCount(0)
    await expect(bell(page)).toBeInViewport({ ratio: 1 })
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(button(page, 'Tanks')).toBeVisible()
  }
  // Further into Data, Back goes up a level at a time, and then to the same dashboard.
  await button(page, 'Menu').click()
  await item(page, 'Data').click()
  await page.getByRole('main').getByRole('link', { name: 'Navigation' }).click()
  await expect(title(page, 'Navigation')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(title(page, 'Data')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(button(page, 'Tanks')).toBeVisible()
  await bell(page).click()
  await expect(title(page, 'Notifications')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(button(page, 'Tanks')).toBeVisible()
  // The bell stays in the corner, over an open app too.
  const at = await box(bell(page))
  for (const address of ['#/data', '#/notifications', '#/settings', '#/dashboard/sailing']) {
    await page.goto(`./${address}`)
    await expect.poll(async () => (await bell(page).boundingBox())?.x).toBe(at.x)
  }
  await page.goto(`./#/apps/${encodeURIComponent(FREEBOARD)}`)
  await expect(bell(page)).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await expect(item(page, 'Data')).toBeVisible()
  await expect(item(page, 'Notifications')).toHaveCount(0)
})

test('search finds dashboards and apps', async ({ page }) => {
  await page.goto('./#/?sky=storm')
  await button(page, 'Search').click()
  const search = page.getByRole('dialog', { name: 'Search' })
  await search.getByLabel('Search apps and dashboards').fill('tan')
  await search.getByRole('link', { name: 'Tanks' }).click()
  // The rest of the address stays, as it does from the menu.
  await expect(page).toHaveURL(/#\/dashboard\/tanks\?sky=storm$/)
  await expect(search).toHaveCount(0)
  await expect(button(page, 'Tanks')).toBeVisible()
  await button(page, 'Search').click()
  await search.getByLabel('Search apps and dashboards').fill('sail')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Sailing')).toBeVisible()
  await expect(search).toHaveCount(0)
})

test('while editing, the name takes the place of the boat’s, and the list orders the dashboards', async ({ page }) => {
  await page.goto('./#/dashboard/sailing')
  await expect(bell(page)).toBeVisible()
  await edit(page)
  await expect(page.getByRole('textbox', { name: 'Dashboard name' })).toHaveValue('Sailing')
  await expect(bell(page)).toHaveCount(0)
  await expect(button(page, 'Menu')).toBeDisabled()
  await expect(button(page, 'Search')).toBeDisabled()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Sailing').click()
  await expect(page.getByRole('menuitem')).toHaveText(['Add a dashboard', 'Tanks', 'Sailing', 'Home'])
  const [from, to] = [await box(item(page, 'Tanks')), await box(item(page, 'Home'))]
  await pull(page, item(page, 'Tanks'), 0, from.y - to.y)
  await expect(page.getByRole('menuitem')).toHaveText(['Add a dashboard', 'Sailing', 'Home', 'Tanks'])
  // Touching one opens it, still being edited.
  await item(page, 'Home').click()
  await expect(page.getByRole('textbox', { name: 'Dashboard name' })).toHaveValue('Home')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.getByRole('main').getByRole('button', { name: 'More' }).click()
  await item(page, 'Cancel').click()
  await expect(bell(page)).toBeVisible()
  await button(page, 'Home').click()
  await expect(page.getByRole('menuitem')).toHaveText(['Tanks', 'Sailing', 'Home'])
})

test('the panel over a chart is pulled down to hide its numbers, and the phone remembers', async ({ page }) => {
  await page.goto('./#/dashboard/sailing')
  const handle = page.getByRole('button', { name: 'All widgets' })
  const chart = page.locator('main iframe')
  const numbers = page.getByRole('list', { name: 'Main values' })
  await expect(numbers).toBeVisible()
  const bottom = async (of: Locator) => Math.round((await box(of)).y + (await box(of)).height)
  const top = async (of: Locator) => Math.round((await box(of)).y)
  const withNumbers = (await box(chart)).height
  expect(await bottom(chart)).toBe(await top(handle))

  await pull(page, handle, 0, -50)
  await expect.poll(async () => (await box(chart)).height).toBeGreaterThan(withNumbers + 50)
  expect(await bottom(chart)).toBe(await top(handle))
  await expect(numbers).toHaveCount(0)
  await page.reload()
  await expect(handle).toBeVisible()
  await expect.poll(async () => (await box(chart)).height).toBeGreaterThan(withNumbers + 50)

  // Editing opens it, and it is as it was afterwards.
  await edit(page)
  await expect(handle).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(handle).toHaveAttribute('aria-expanded', 'false')
  await expect(numbers).toHaveCount(0)
  await handle.press('ArrowUp')
  await expect(numbers).toBeVisible()
  await expect.poll(async () => (await box(chart)).height).toBe(withNumbers)
  await handle.press('ArrowUp')
  await expect(handle).toHaveAttribute('aria-expanded', 'true')
  // Open before editing, it still is. What is done to it meanwhile isn't remembered.
  await edit(page)
  await handle.press('ArrowDown')
  await handle.press('ArrowDown')
  await expect(handle).toHaveAttribute('aria-expanded', 'false')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(handle).toHaveAttribute('aria-expanded', 'true')
  await page.reload()
  await expect(numbers).toBeVisible()
})

test('without storage, hidden numbers stay hidden for the visit', async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'signalk-ui.panel') throw new DOMException('Full', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await page.goto('./#/dashboard/sailing')
  const handle = page.getByRole('button', { name: 'All widgets' })
  await handle.press('ArrowDown')
  await expect(page.getByRole('list', { name: 'Main values' })).toHaveCount(0)
  await pull(page, button(page, 'Sailing'), 80, 0)
  await expect(title(page, 'Home')).toBeAttached()
  await pull(page, button(page, 'Home'), -80, 0)
  await expect(handle).toBeVisible()
  await expect(page.getByRole('list', { name: 'Main values' })).toHaveCount(0)
})

test('an open panel has its widgets on a screen too short for more than its handle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 230 })
  await page.goto('./#/dashboard/sailing')
  const handle = page.getByRole('button', { name: 'All widgets' })
  await handle.press('ArrowDown')
  await handle.click()
  await expect(handle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: /^Depth below transducer/ })).toBeInViewport()
})

test('an alarm has a line above the row, or at the foot, with room of its own', async ({ page }) => {
  const sockets = new Set<{ send: (message: string) => void }>()
  await page.routeWebSocket(/\/signalk\/v1\/stream/, (socket) => {
    socket.connectToServer()
    sockets.add(socket)
  })
  const raise = (state: string, message: string, path = 'notifications.navigation.anchor') => {
    const values = [{ path, value: { state, method: ['visual'], message } }]
    const update = { $source: 'test', timestamp: new Date().toISOString(), values }
    for (const socket of sockets) socket.send(JSON.stringify({ context: 'vessels.self', updates: [update] }))
  }
  await page.goto('./')
  await expect(button(page, 'Home')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
  const main = page.getByRole('main')
  const was = await box(main)
  const line = page.locator('[data-alert-bar]')
  const touches = async (above: Locator, below: Locator) =>
    expect
      .poll(async () => Math.abs((await box(above)).y + (await box(above)).height - (await box(below)).y))
      .toBeLessThan(1)

  // What leaves by itself is under the page's bar, and takes no room.
  raise('warn', 'Water tank is low', 'notifications.tanks.freshWater.0.currentLevel')
  await expect(line).toContainText('Water tank is low')
  await touches(page.locator('[data-page-bar]'), line)
  expect((await box(main)).height).toBe(was.height)

  raise('alarm', 'Anchor is dragging')
  await expect(line).toContainText('Anchor is dragging')
  await touches(line, row(page))
  await touches(main, line)
  // Over a chart it is above the panel, and the chart ends where it begins.
  await button(page, 'Home').click()
  await item(page, 'Sailing').click()
  const handle = page.getByRole('button', { name: 'All widgets' })
  await touches(line, handle)
  await touches(page.locator('main iframe'), line)
  // What opens from the row is above the line, which goes down to the row for it.
  await button(page, 'Menu').click()
  await touches(line, row(page))
  await expect
    .poll(
      async () =>
        (await box(line)).y - (await box(page.getByRole('menu'))).y - (await box(page.getByRole('menu'))).height
    )
    .toBeGreaterThanOrEqual(0)
  await page.keyboard.press('Escape')
  await touches(line, handle)
  await handle.click()
  await touches(line, handle)
  // A sheet ends above it, at the foot of the screen.
  await button(page, 'Search').click()
  await touches(page.getByRole('dialog', { name: 'Search' }), line)
  await expect.poll(async () => (await box(line)).y + (await box(line)).height).toBe(844)
  await page.keyboard.press('Escape')
  await bell(page).click()
  await expect(line).toHaveCount(0)
  for (const address of ['#/settings', `#/apps/${encodeURIComponent(FREEBOARD)}`]) {
    await page.goto(`./${address}`)
    await expect.poll(async () => (await box(line)).y + (await box(line)).height).toBe(844)
    await touches(main, line)
  }
  await touches(page.locator('main iframe'), line)
})
