import { expect, SIGNED_IN, test, type BrowserContext, type Page } from '../fixtures'
import { report } from '../report'
import { SERVER_URL } from '../ports'

const FAST = 'notifications.navigation.anchor'
const LOW = 'notifications.tanks.fuel.0.currentLevel'
const OTHER = 'notifications.electrical.batteries.bow.voltage'
const DRAGGING = { state: 'alarm', message: 'The anchor is dragging', method: ['visual', 'sound'] }
const LOW_FUEL = { state: 'warn', message: 'Fuel is under a quarter', method: ['visual'] }
const FLAT = { state: 'alert', message: 'The bow battery is low', method: [] }
const OVER = { state: 'normal', message: '', method: [] }

/** What stands over the page. The list and the bell say the same things. */
const toasts = (page: Page) => page.getByRole('region', { name: 'New notifications' })

const bell = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Notifications/ })

/** Opens a page, and waits until it takes whatever comes next as new. */
async function open(page: Page, address = './#/data') {
  await page.goto(address)
  await expect(bell(page)).toBeVisible()
  // What each list already held loads behind the page, and nothing shows when it has.
  await page.waitForTimeout(1500)
}

/** Reports from a page of its own, which a test can't disturb. */
let boat: { page: Page; context: BrowserContext }
const says = (values: Record<string, unknown>) => report(boat.page, values)
test.beforeEach(async ({ browser }) => {
  const context = await browser.newContext({ storageState: SIGNED_IN })
  boat = { context, page: await context.newPage() }
  await boat.page.goto('./signalk')
  await says({ [FAST]: OVER, [LOW]: OVER, [OTHER]: OVER })
})
test.afterEach(async () => {
  await says({ [FAST]: OVER, [LOW]: OVER, [OTHER]: OVER })
  await boat.context.close()
})

test('an alarm stays until someone answers it on any screen', async ({ page, context }) => {
  await open(page)
  await says({ [FAST]: DRAGGING })
  const toast = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await expect(toast).toBeVisible()
  await expect(toast.getByRole('img', { name: 'Alarm' })).toBeVisible()
  // Longer than the others are shown for.
  await page.waitForTimeout(10_000)
  await expect(toast).toBeVisible()

  // A screen opened later finds it there already, so it isn't news.
  const other = await context.newPage()
  await open(other, './#/notifications')
  await other.getByRole('main').getByRole('listitem').getByRole('button', { name: 'Acknowledge' }).click()
  await expect(toast).toHaveCount(0)
})

test('one that ends takes its toast along, and touching one opens what it is about', async ({ page }) => {
  await open(page)
  await says({ [FAST]: DRAGGING })
  await expect(toasts(page).getByText('The anchor is dragging')).toBeVisible()
  await says({ [FAST]: OVER })
  await expect(toasts(page).getByRole('group')).toHaveCount(0)

  await says({ [FAST]: DRAGGING })
  await toasts(page)
    .getByRole('link', { name: /The anchor is dragging/ })
    .click()
  await expect(page).toHaveURL(/#\/data\/navigation\/anchor/)
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
})

test('a warning leaves by itself, and stays in Notifications', async ({ page }) => {
  await open(page)
  await says({ [LOW]: LOW_FUEL })
  await expect(toasts(page).getByText('Fuel is under a quarter')).toBeVisible()
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
  await bell(page).click()
  await expect(page.getByRole('main').getByText('Fuel is under a quarter')).toBeVisible()

  // Everything is in view there.
  await says({ [FAST]: DRAGGING })
  await expect(page.getByRole('main').getByText('The anchor is dragging')).toBeVisible()
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
})

test('several at once share a toast that leads to all of them', async ({ page }) => {
  await open(page)
  await says({ [LOW]: LOW_FUEL, [OTHER]: FLAT })
  const toast = toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })
  await toast.getByRole('link', { name: 'and 1 more' }).click()
  await expect(page).toHaveURL(/#\/notifications$/)
  await expect(page.getByRole('main').getByText('The bow battery is low')).toBeVisible()
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
})

test('an alarm can be seen and answered over an open dialog, which stays open', async ({ page }) => {
  await open(page, './#/settings')
  await page.getByRole('button', { name: 'Account' }).click()
  await page.getByRole('menuitem', { name: 'Restart Signal K' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await says({ [FAST]: DRAGGING })
  // Found by its role, so a screen reader finds it too.
  const toast = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await toast.getByRole('button', { name: 'Silence' }).click()
  await expect(toast).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
})

test('what was there before the connection dropped isn’t news when it is back', async ({ page }) => {
  let drop = () => {}
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    const server = socket.connectToServer()
    drop = () => {
      void socket.close()
      void server.close()
    }
  })
  await says({ [FAST]: DRAGGING })
  await open(page)
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
  drop()
  await says({ [LOW]: LOW_FUEL })
  // Raised while it was away, so it is news. The alarm comes back first, and isn't.
  await expect(toasts(page).getByRole('group')).toHaveAccessibleName('Fuel is under a quarter')
  await expect(page.getByRole('link', { name: /^Notifications, [2-9] waiting/ })).toBeVisible()
})

test('someone asking for access reaches admins alone', async ({ page, browser, playwright }) => {
  await open(page)
  const userId = `looks-${Date.now()}`
  await page.request.post(`/skServer/security/users/${userId}`, { data: { type: 'readonly', password: 'a-password' } })
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  await context.request.post('/signalk/v1/auth/login', { data: { username: userId, password: 'a-password' } })
  const other = await context.newPage()
  await open(other)
  const device = await playwright.request.newContext({ baseURL: SERVER_URL })
  const clientId = `toast-${Date.now()}`
  await device.post('/signalk/v1/access/requests', { data: { clientId, description: 'Mast display' } })
  try {
    await expect(toasts(page).getByText('Mast display wants access')).toBeVisible()
    await expect(toasts(other).getByRole('group')).toHaveCount(0)
    await toasts(page).getByRole('link', { name: 'Mast display wants access' }).click()
    await expect(page.getByRole('main').getByRole('group', { name: 'Mast display wants access' })).toBeVisible()
  } finally {
    await page.request.put(`/skServer/security/access/requests/${clientId}/denied`, { data: {} })
    await page.request.delete(`/skServer/security/users/${userId}`)
    await device.dispose()
    await context.close()
  }
})

test('an update that needs a restart says so on every page, below no toast', async ({ page }) => {
  let send: (message: object) => void = () => {}
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    socket.connectToServer()
    send = (message) => socket.send(JSON.stringify(message))
  })
  const store = page.waitForResponse('**/skServer/appstore/available/')
  await open(page, './#/data')
  const { installed, updates } = (await (await store).json()) as { installed: object[]; updates: object[] }
  const kip = { name: '@mxtommy/kip', version: '99.0.0', isWebapp: true }
  const says = (...installing: object[]) =>
    send({ type: 'APP_STORE_CHANGED', data: { installed, updates, installing } })
  const bar = page.getByRole('status').filter({ hasText: /^Restart Signal K to finish/ })
  says(kip, { ...kip, name: '@signalk/freeboard-sk', isInstalling: true })
  // A restart would cut off the one still going on.
  await expect(bar).toContainText('Still working on Freeboard-SK')
  await expect(bar.getByRole('button', { name: 'Restart' })).toBeDisabled()
  says(kip)
  await expect(bar).toContainText('KIP')
  await expect(toasts(page).filter({ hasText: 'Restart' })).toHaveCount(0)
  for (const address of ['./#/notifications', './#/addons/updates', './#/addons/%40mxtommy%2Fkip', './#/']) {
    await page.goto(address)
    await expect(bar.getByRole('button', { name: 'Restart' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Restart' })).toHaveCount(1)
  }
})

test.describe('a failing add-on', () => {
  const DISMISSED = '/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0'
  const ID = 'udp-nmea-sender'
  const MINUTE = 60_000
  test.beforeEach(({ page }) => page.request.post(DISMISSED, { data: {} }))
  test.afterEach(({ page }) => page.request.post(DISMISSED, { data: {} }))

  /** Turns an add-on on, and has the server say what `now` does of it. */
  async function pretend(page: Page, now: { type: string; message: string }) {
    await page.clock.install()
    await page.route('**/skServer/plugins', async (route) => {
      const response = await route.fetch()
      const plugins = (await response.json()) as { id: string; data: object }[]
      await route.fulfill({
        json: plugins.map((p) =>
          p.id === 'udp-nmea-sender' ? { ...p, id: ID, data: { ...p.data, enabled: true } } : p
        )
      })
    })
    await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
      const server = socket.connectToServer()
      server.onMessage((message) => {
        const said = JSON.parse(String(message)) as { type?: string }
        const data = [{ id: ID, statusType: 'plugin', ...now }]
        socket.send(said.type === 'PROVIDERSTATUS' ? JSON.stringify({ ...said, data }) : message)
      })
    })
  }
  const row = (page: Page) => page.getByRole('main').getByRole('link', { name: /has a problem/ })

  test('is announced once it has failed for a minute', async ({ page }) => {
    const now = { type: 'status', message: 'Started' }
    await pretend(page, now)
    await open(page)
    Object.assign(now, { type: 'error', message: 'No route to host' })
    // The server says so every five seconds.
    await page.waitForTimeout(6000)
    await page.clock.fastForward(MINUTE / 2)
    await expect(toasts(page).getByRole('group')).toHaveCount(0)
    await page.clock.fastForward(MINUTE)
    const toast = toasts(page).getByRole('link', { name: /has a problem/ })
    await expect(toasts(page)).toContainText('No route to host')
    await toast.click()
    await expect(page).toHaveURL(/#\/addons\/%40signalk%2Fudp-nmea-plugin$/)
  })

  test('is dismissed for every admin, until it fails again after it has worked', async ({ page, browser }) => {
    const now = { type: 'error', message: 'No route to host' }
    await pretend(page, now)
    const context = await browser.newContext({ storageState: SIGNED_IN })
    const other = await context.newPage()
    await pretend(other, now)
    for (const screen of [page, other]) {
      await open(screen, './#/notifications')
      await expect(row(screen)).toHaveCount(0)
      await screen.clock.fastForward(MINUTE + 5000)
      await expect(row(screen)).toBeVisible()
      // It was failing before the page opened.
      await expect(toasts(screen).getByRole('group')).toHaveCount(0)
    }
    await page.getByRole('button', { name: 'Dismiss' }).click()
    await expect(row(page)).toHaveCount(0)
    await expect
      .poll(async () => Object.keys(await (await page.request.get(DISMISSED)).json()))
      .toEqual(['error @signalk/udp-nmea-plugin'])
    await other.clock.fastForward(MINUTE + 5000)
    await expect(row(other)).toHaveCount(0)
    await context.close()

    await page.reload()
    await page.waitForTimeout(3000)
    await page.clock.fastForward(MINUTE + 5000)
    await expect(row(page)).toHaveCount(0)

    Object.assign(now, { type: 'status', message: 'Started' })
    await page.waitForTimeout(6000)
    await page.clock.fastForward(10 * MINUTE)
    await page.clock.fastForward(5000)
    await expect.poll(async () => await (await page.request.get(DISMISSED)).json()).toEqual({})
    Object.assign(now, { type: 'error', message: 'Still no route' })
    await page.waitForTimeout(6000)
    await page.clock.fastForward(MINUTE + 5000)
    await expect(row(page)).toBeVisible()
  })

  test('that couldn’t be installed is listed at once, and again when another try fails', async ({ page }) => {
    let send: (message: object) => void = () => {}
    await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
      socket.connectToServer()
      send = (message) => socket.send(JSON.stringify(message))
    })
    const store = page.waitForResponse('**/skServer/appstore/available/')
    await open(page)
    const { installed, updates } = (await (await store).json()) as { installed: object[]; updates: object[] }
    const says = (state: object) =>
      send({
        type: 'APP_STORE_CHANGED',
        data: {
          installed,
          updates,
          installing: [{ name: 'signalk-needy', version: '1.0.0', isPlugin: true, ...state }]
        }
      })
    says({ isInstalling: true })
    says({ installFailed: true })
    const toast = toasts(page).getByRole('link', { name: 'Couldn’t install Needy' })
    await expect(toast).toBeVisible()
    await bell(page).click()
    const listed = page.getByRole('main').getByRole('link', { name: /Couldn’t install Needy/ })
    await expect(listed).toBeVisible()
    await page.getByRole('main').getByRole('button', { name: 'Dismiss' }).click()
    await expect(listed).toHaveCount(0)
    await page.goto('./#/data')
    says({ isInstalling: true })
    await expect.poll(async () => await (await page.request.get(DISMISSED)).json()).toEqual({})
    says({ installFailed: true })
    await expect(toast).toBeVisible()
  })
})
