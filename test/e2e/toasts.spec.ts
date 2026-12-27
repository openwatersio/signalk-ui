import { expect, SIGNED_IN, test, type BrowserContext, type Locator, type Page } from '../fixtures'
import { report } from '../report'
import { SERVER_URL } from '../ports'
import { askToRestart } from '../account'

const FAST = 'notifications.navigation.anchor'
const LOW = 'notifications.tanks.fuel.0.currentLevel'
const OTHER = 'notifications.electrical.batteries.bow.voltage'
/** About a whole level of Data. */
const LEVEL = 'notifications.environment'
const DRAGGING = { state: 'alarm', message: 'The anchor is dragging', method: ['visual', 'sound'] }
const LOW_FUEL = { state: 'warn', message: 'Fuel is under a quarter', method: ['visual'] }
const FLAT = { state: 'alert', message: 'The bow battery is low', method: [] }
const CONFIG = '/skServer/security/config'
const OVER = { state: 'normal', message: '', method: [] }

/** What stands over the page. The list and the menu say the same things. */
const toasts = (page: Page) => page.getByRole('region', { name: 'New notifications' })

const inMenu = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Notifications/ })

/** Opens a page, and waits until it takes whatever comes next as new. */
async function open(page: Page, address = './#/data') {
  let hasSocket = false
  let hasBoat = false
  page.on('websocket', (socket) => {
    if (!socket.url().includes('/signalk/v1/stream')) return
    hasSocket = true
    // The answer to a question src/server/connection.ts asks once the server has sent the notifications the boat has.
    socket.on('framereceived', ({ payload }) => {
      if (String(payload).includes('"all-notified"')) hasBoat = true
    })
  })
  await page.goto(address)
  await expect(inMenu(page)).toBeVisible()
  // What each list already held loads behind the page, and nothing shows when it has. On a busy computer the store takes
  // seconds, and the page a while longer to take it in.
  await page.waitForLoadState('networkidle')
  // A socket that the test answers for itself isn't seen here, so its page gets a fixed time.
  if (hasSocket) await expect.poll(() => hasBoat, 'The boat’s notifications have come').toBe(true)
  else await page.waitForTimeout(1500)
  await settle(page)
}

/** Waits until the page has drawn what it was last told. */
const settle = (page: Page) =>
  page.evaluate(() => new Promise((done) => setTimeout(() => requestIdleCallback(done), 50)))

/** Reports from a page of its own, which a test can't disturb. */
let boat: { page: Page; context: BrowserContext }
const says = (values: Record<string, unknown>) => report(boat.page, values)
test.beforeEach(async ({ browser }) => {
  const context = await browser.newContext({ storageState: SIGNED_IN })
  boat = { context, page: await context.newPage() }
  await boat.page.goto('./signalk')
  await says({ [FAST]: OVER, [LOW]: OVER, [OTHER]: OVER, [LEVEL]: OVER })
})
test.afterEach(async () => {
  await says({ [FAST]: OVER, [LOW]: OVER, [OTHER]: OVER, [LEVEL]: OVER })
  await boat.context.close()
})

test('an alarm stays until someone answers it on any screen', async ({ page, context }) => {
  await page.clock.install()
  await open(page)
  await says({ [FAST]: DRAGGING })
  const toast = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await expect(toast).toBeVisible()
  await expect(toast.getByRole('img', { name: 'Alarm' })).toBeVisible()
  // Longer than the others are shown for.
  await page.clock.runFor(10_000)
  await expect(toast).toBeVisible()

  // It was there before this screen opened, and still needs an answer.
  const other = await context.newPage()
  await open(other)
  await expect(toasts(other).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
  await inMenu(other).click()
  await expect(toasts(other).getByRole('group')).toHaveCount(0)
  await other.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Data', exact: true }).click()
  await expect(toasts(other).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
  await inMenu(other).click()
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
  // The page says the same, until someone leaves it.
  await expect(page.getByRole('main').getByRole('group', { name: 'Notification' })).toBeVisible()
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
  await page.goto('./#/settings')
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
})

test('an alarm keeps its toast where a search hides it from its page', async ({ page }) => {
  await says({ [FAST]: DRAGGING })
  await page.goto('./#/data/navigation/anchor?q=wind')
  await expect(page.getByRole('main').getByRole('link', { name: /wind/i }).first()).toBeVisible()
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
  await page.goto('./#/data/navigation/anchor')
  await expect(page.getByRole('main').getByRole('group', { name: 'Notification' })).toBeVisible()
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
})

test('an alarm keeps its toast while its card is out of sight', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 })
  await says({ [LEVEL]: DRAGGING })
  await page.goto('./#/data/environment')
  const card = page.getByRole('main').getByRole('group', { name: 'Notification' })
  await expect(card).toBeInViewport()
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
  await page.goto('./#/data/environment/wind/speedApparent')
  await expect(card).not.toBeInViewport()
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
  // One that is raised while it would be out of sight is news too.
  await says({ [LEVEL]: OVER })
  await expect(card).toHaveCount(0)
  await says({ [LEVEL]: LOW_FUEL })
  await expect(toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })).toBeVisible()
})

test('a silenced alarm still waits on every screen, until it gets worse or someone acknowledges it', async ({
  page,
  context
}) => {
  const other = await context.newPage()
  await open(other)
  await open(page)
  await says({ [FAST]: DRAGGING })
  const [toast, there] = [page, other].map((screen) =>
    toasts(screen).getByRole('group', { name: 'The anchor is dragging' })
  ) as [Locator, Locator]
  await expect(toast.getByRole('button', { name: 'Close' })).toHaveCount(0)
  await toast.getByRole('button', { name: 'Silence' }).click()
  for (const one of [toast, there]) {
    await expect(one).toContainText('Alarm · silenced')
    await expect(one.getByRole('button')).toHaveCount(1)
    await expect(one.getByRole('button')).toHaveAccessibleName('Acknowledge')
  }
  // Many sources repeat themselves.
  await says({ [FAST]: DRAGGING })
  await page.waitForTimeout(500)
  await expect(toast).toContainText('Alarm · silenced')
  // Signal K refuses to silence an emergency.
  await says({ [FAST]: { ...DRAGGING, state: 'emergency' } })
  await expect(toast).toContainText('Emergency · just now')
  await expect(toast.getByRole('button')).toHaveCount(1)
  await there.getByRole('button', { name: 'Acknowledge' }).click()
  for (const one of [toast, there]) await expect(one).toHaveCount(0)
})

test('the alarm that sounds comes before a newer one that was silenced', async ({ page }) => {
  await open(page)
  await says({ [FAST]: DRAGGING })
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
  await says({ [LOW]: { ...LOW_FUEL, state: 'alarm', method: ['visual', 'sound'] } })
  const newer = toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })
  await newer.getByRole('button', { name: 'Silence' }).click()
  const sounding = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await expect(sounding).toContainText('and 1 more')
  await sounding.getByRole('button', { name: 'Silence' }).click()
  await expect(toasts(page).getByRole('group')).toContainText('Alarm · silenced')
})

test('says that an answer was refused, though its toast has gone', async ({ page }) => {
  await open(page)
  await says({ [FAST]: DRAGGING })
  let refuse = () => {}
  const waits = new Promise<void>((done) => (refuse = done))
  await page.route('**/notifications/*/silence', async (route) => {
    await waits
    await route.fulfill({ status: 403, json: {} })
  })
  await toasts(page).getByRole('button', { name: 'Silence' }).click()
  await inMenu(page).click()
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
  refuse()
  await expect(page.getByText('Couldn’t silence it')).toBeVisible()
})

test('an app leaves full screen for an alarm, and not for a warning', async ({ page }) => {
  const isFull = () => page.evaluate(() => !!document.fullscreenElement)
  await page.goto('./#/')
  await page
    .getByRole('main')
    .getByRole('link', { name: /Freeboard/ })
    .first()
    .click()
  const app = page.locator('iframe')
  await expect(app).toBeVisible()
  await page.waitForTimeout(1500)
  await app
    .contentFrame()
    .locator('body')
    .evaluate((body) => body.requestFullscreen())
  await expect.poll(isFull).toBe(true)
  await says({ [LOW]: LOW_FUEL })
  await expect(toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })).toBeAttached()
  expect(await isFull()).toBe(true)
  await says({ [FAST]: DRAGGING })
  await expect.poll(isFull).toBe(false)
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
})

test('someone who can see the boat sees its alarms while signing in', async ({ browser }) => {
  const config = (await (await boat.page.request.get(CONFIG)).json()) as object
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    const saved = await boat.page.request.put(CONFIG, { data: { ...config, allow_readonly: true } })
    expect(saved.ok()).toBe(true)
    await says({ [FAST]: DRAGGING })
    const visitor = await context.newPage()
    await visitor.goto('./#/sign-in')
    await expect(visitor.getByRole('heading', { name: 'Sign in to Signal K' })).toBeVisible()
    await expect(toasts(visitor).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
  } finally {
    expect((await boat.page.request.put(CONFIG, { data: config })).ok()).toBe(true)
    await context.close()
  }
})

test('a warning leaves by itself, and stays in Notifications', async ({ page }) => {
  await open(page)
  await says({ [LOW]: LOW_FUEL })
  await expect(toasts(page).getByText('Fuel is under a quarter')).toBeVisible()
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
  await inMenu(page).click()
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
  await askToRestart(page)
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await says({ [FAST]: DRAGGING })
  // Found by its role, so a screen reader finds it too.
  const toast = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await toast.getByRole('button', { name: 'Silence' }).click()
  await expect(toast).toContainText('Alarm · silenced')
  await expect(dialog).toBeVisible()
  await toast.getByRole('button', { name: 'Acknowledge' }).click()
  await expect(toast).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
})

test('an alarm can be seen and answered while a list of choices is open', async ({ page }) => {
  const address = './#/data/navigation'
  for (const [name, role] of [
    ['Filter by source', 'dialog'],
    ['More', 'menu']
  ] as const) {
    await open(page, address)
    await page.getByRole('button', { name }).click()
    await expect(page.getByRole(role)).toBeVisible()
    await says({ [FAST]: DRAGGING })
    const toast = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
    await toast.getByRole('button', { name: 'Acknowledge' }).click()
    await expect(toast).toHaveCount(0)
    await says({ [FAST]: OVER })
  }
})

test('a sign-in page over unsaved changes hides what is new from whoever is looking', async ({ page, context }) => {
  await open(page, './#/settings/priority')
  await page.getByLabel('Delay (seconds)').fill('30')
  await says({ [FAST]: DRAGGING })
  await toasts(page)
    .getByRole('group', { name: 'The anchor is dragging' })
    .getByRole('button', { name: 'Acknowledge' })
    .click()
  await says({ [OTHER]: { ...FLAT, state: 'alarm' } })
  const toast = toasts(page).getByRole('group', { name: 'The bow battery is low' })
  await expect(toast).toBeVisible()
  await context.clearCookies()
  await page.getByRole('button', { name: 'Save' }).click()
  const signIn = page.getByRole('dialog', { name: 'Sign in to save your changes' })
  await expect(signIn).toBeVisible()
  await expect(toast).toHaveCount(0)
  await says({ [LOW]: LOW_FUEL })
  await signIn.getByLabel('Password').fill('admin')
  await signIn.getByRole('button', { name: 'Sign in' }).click()
  await expect(toast).toBeVisible()
  // Raised meanwhile, so it is news.
  await expect(toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })).toBeVisible()
  // Answered before, and still is.
  await expect(toasts(page).getByRole('group')).toHaveCount(2)
})

test('an alarm that makes no sound shows over a sign-in page that covers unsaved changes', async ({
  page,
  context
}) => {
  await open(page, './#/settings/priority')
  await page.getByLabel('Delay (seconds)').fill('30')
  await context.clearCookies()
  await page.getByRole('button', { name: 'Save' }).click()
  const signIn = page.getByRole('dialog', { name: 'Sign in to save your changes' })
  await expect(signIn).toBeVisible()
  await says({ [OTHER]: FLAT, [FAST]: { ...DRAGGING, method: ['visual'] } })
  // Anyone may be looking, so it doesn't say what is wrong, and only who is signed in can answer.
  const toast = toasts(page).getByRole('group', { name: 'An alarm needs an answer' })
  await expect(toast).toBeVisible()
  await expect(toasts(page).getByRole('group')).toHaveCount(1)
  await expect(async () => {
    const [over, title] = [(await toast.boundingBox())!, (await signIn.getByRole('heading').boundingBox())!]
    expect(over.y + over.height).toBeLessThanOrEqual(title.y)
  }).toPass({ timeout: 5000 })
  await expect(toasts(page).getByRole('button')).toHaveCount(0)
  await expect(toasts(page).getByText('The anchor is dragging')).toHaveCount(0)
  // Of two as urgent, the one that sounds comes first, however old.
  await says({ [LOW]: { ...LOW_FUEL, state: 'alarm', method: ['visual', 'sound'] } })
  const sounding = toasts(page).getByRole('group', { name: 'An alarm is sounding' })
  await expect(sounding).toBeVisible()
  await says({ [OTHER]: { ...FLAT, state: 'alarm', method: ['visual'] } })
  await expect(sounding).toContainText('and 2 more')
  // An emergency always sounds.
  await says({ [FAST]: { ...DRAGGING, state: 'emergency', method: ['visual'] } })
  await expect(toasts(page).getByRole('group', { name: 'An emergency is sounding' })).toContainText('and 2 more')
  await signIn.getByLabel('Password').fill('admin')
  await signIn.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Delay (seconds)')).toHaveValue('30')
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
})

test('that page doesn’t name an alarm that the boat hides from visitors', async ({ page, context, browser }) => {
  const config = (await (await boat.page.request.get(CONFIG)).json()) as object
  const allow = (subject: string, path: string) => ({
    paths: [path],
    permissions: [{ subject, permission: 'write' }]
  })
  const acls = [{ context: 'vessels.self', resources: [allow('admin', FAST), allow('any', '*')] }]
  const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    const saved = await boat.page.request.put(CONFIG, { data: { ...config, allow_readonly: true, acls } })
    expect(saved.ok()).toBe(true)
    await open(page, './#/settings/priority')
    await page.getByLabel('Delay (seconds)').fill('30')
    await context.clearCookies()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('dialog', { name: 'Sign in to save your changes' })).toBeVisible()
    const visitor = await stranger.newPage()
    await open(visitor)
    await says({ [FAST]: { ...DRAGGING, method: ['visual'] }, [LOW]: LOW_FUEL })
    await expect(toasts(page).getByRole('group', { name: 'An alarm needs an answer' })).toBeVisible()
    await expect(toasts(visitor).getByText('Fuel is under a quarter')).toBeVisible()
    for (const screen of [page, visitor])
      await expect(toasts(screen).getByText('The anchor is dragging')).toHaveCount(0)
    // Nor one that visitors can see, since the page can't tell which those are.
    await expect(toasts(page).getByText('Fuel is under a quarter')).toHaveCount(0)
    // Nor for a moment, when someone leaves without signing in and the page becomes a visitor's.
    await page.evaluate(() => {
      const seen = ((window as { seen?: string[] }).seen = [] as string[])
      new MutationObserver((changes) => {
        for (const { addedNodes, removedNodes } of changes)
          for (const node of [...addedNodes, ...removedNodes]) seen.push(node.textContent ?? '')
      }).observe(document.body, { childList: true, subtree: true })
      // On a slow screen, some of the page can draw between who is signed in changing and the rest hearing of it.
      const { setTimeout } = window
      window.setTimeout = ((run: TimerHandler, ms = 0, ...rest: unknown[]) =>
        setTimeout(run, ms || 100, ...rest)) as typeof window.setTimeout
    })
    await page.getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // Something new shows, so the visitor's connection is what the page goes by.
    await says({ [OTHER]: FLAT })
    await expect(toasts(page).getByText('The bow battery is low')).toBeVisible()
    const seen = await page.evaluate(() => (window as { seen?: string[] }).seen!.join('\n'))
    expect(seen).toContain('The bow battery is low')
    expect(seen).not.toContain('The anchor is dragging')
  } finally {
    await stranger.close()
    expect((await boat.page.request.put(CONFIG, { data: { acls: [], ...config } })).ok()).toBe(true)
  }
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
  await says({ [OTHER]: FLAT })
  await open(page)
  await expect(toasts(page).getByRole('group')).toHaveCount(0)
  drop()
  await says({ [LOW]: LOW_FUEL })
  // Raised while it was away, so it is news. The battery comes back too, and isn't.
  await expect(toasts(page).getByRole('group')).toHaveAccessibleName('Fuel is under a quarter')
  await expect(page.getByRole('link', { name: /^Notifications, [2-9] waiting/ })).toBeVisible()
})

test('someone asking for access reaches admins alone', async ({ page, browser, playwright }) => {
  await page.clock.install()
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
    const toast = toasts(page).getByRole('group', { name: 'Mast display wants access' })
    await expect(toast).toBeVisible()
    await expect(toasts(other).getByRole('group')).toHaveCount(0)
    // Longer than the others are shown for.
    await page.clock.runFor(9000)
    await expect(toast).toBeVisible()
    await expect(toast.getByRole('button')).toHaveCount(1)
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
  let said = {}
  // The page also asks again while something installs.
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), ...said } })
  })
  const store = page.waitForResponse('**/skServer/appstore/available/')
  await open(page, './#/data')
  const { installed, updates } = (await (await store).json()) as { installed: object[]; updates: object[] }
  const kip = { name: '@mxtommy/kip', version: '99.0.0', isWebapp: true }
  const others = ['a', 'b', 'c', 'd'].map((id) => ({ ...kip, name: `signalk-${id}`, displayName: `Plugin ${id}` }))
  const says = (...installing: object[]) => {
    const old = others.map((each) => ({ ...each, installedVersion: '1.0.0' }))
    said = { installed: [...installed, ...old], updates, installing }
    send({ type: 'APP_STORE_CHANGED', data: said })
  }
  const bar = page.getByRole('status').filter({ hasText: /^Restart Signal K to finish/ })
  await page.goto('./#/plugins/updates')
  const row = (name: string) => page.getByRole('main').getByRole('link').filter({ hasText: name })
  // A restart would cut off the ones still going on or waiting, so nothing asks for one yet.
  for (const state of [{ isInstalling: true }, { isWaiting: true }]) {
    says(kip, ...others.map((each) => ({ ...each, ...state })))
    await expect(row('Plugin d')).toContainText(state.isWaiting ? 'Waiting' : 'Updating')
    await expect(row('KIP')).toContainText('Needs restart')
    await expect(bar).toHaveCount(0)
  }
  says(kip, ...others)
  await expect(bar).toContainText('KIP, Plugin a, Plugin b, and 2 more')
  await expect(toasts(page).filter({ hasText: 'Restart' })).toHaveCount(0)
  for (const address of ['./#/notifications', './#/plugins/updates', './#/plugins/%40mxtommy%2Fkip', './#/']) {
    await page.goto(address)
    await expect(bar.getByRole('button', { name: 'Restart' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Restart' })).toHaveCount(1)
  }
})

test.describe('a failing plugin', () => {
  const DISMISSED = '/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0'
  const ID = 'udp-nmea-sender'
  const MINUTE = 60_000
  test.beforeEach(({ page }) => page.request.post(DISMISSED, { data: {} }))
  test.afterEach(({ page }) => page.request.post(DISMISSED, { data: {} }))

  /** Turns a plugin on, and has the server say what `now` does of it. */
  async function pretend(page: Page, now: { type: string; message: string }) {
    const statuses = () => JSON.stringify({ type: 'PROVIDERSTATUS', data: [{ id: ID, statusType: 'plugin', ...now }] })
    let tell: () => void = () => {
      throw new Error('The page has no connection yet')
    }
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
        socket.send(said.type === 'PROVIDERSTATUS' ? statuses() : message)
      })
      tell = () => socket.send(statuses())
    })
    /** Changes what the server says of it, and has it say so at once instead of within five seconds. */
    return async (next: typeof now) => {
      now = next
      tell()
      await settle(page)
    }
  }
  const row = (page: Page) => page.getByRole('main').getByRole('link', { name: /has a problem/ })

  test('is announced once it has failed for a minute', async ({ page }) => {
    const say = await pretend(page, { type: 'status', message: 'Started' })
    await open(page)
    await say({ type: 'error', message: 'No route to host' })
    await page.clock.fastForward(MINUTE / 2)
    await expect(toasts(page).getByRole('group')).toHaveCount(0)
    await page.clock.fastForward(MINUTE)
    const toast = toasts(page).getByRole('link', { name: /has a problem/ })
    await expect(toasts(page)).toContainText('No route to host')
    await toast.click()
    await expect(page).toHaveURL(/#\/plugins\/%40signalk%2Fudp-nmea-plugin$/)
  })

  test('is dismissed for every admin, until it fails again after it has worked', async ({ page, browser }) => {
    const now = { type: 'error', message: 'No route to host' }
    const say = await pretend(page, now)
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

    await say({ type: 'status', message: 'Started' })
    await page.clock.fastForward(10 * MINUTE)
    await page.clock.fastForward(5000)
    await expect.poll(async () => await (await page.request.get(DISMISSED)).json()).toEqual({})
    await say({ type: 'error', message: 'Still no route' })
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
    await open(page, './#/plugins')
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
    // What the page first hears of as failed isn't news, so it has to have seen it working.
    await expect(page.getByRole('main').getByRole('link', { name: /Needy.*Installing/ })).toBeVisible()
    says({ installFailed: true })
    const toast = toasts(page).getByRole('link', { name: 'Couldn’t install Needy' })
    await expect(toast).toBeVisible()
    await inMenu(page).click()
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

for (const [device, size] of Object.entries({
  phone: { width: 390, height: 760 },
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1280, height: 800 }
})) {
  test(`an alarm covers no title and no button of the page’s bar, on a ${device}`, async ({ page }) => {
    await page.setViewportSize(size)
    await says({ [FAST]: DRAGGING })
    const toast = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
    for (const address of [
      './#/',
      './#/data',
      './#/plugins/signalk-to-nmea2000',
      './#/settings',
      './#/apps/%40mxtommy%2Fkip'
    ]) {
      await page.goto(address)
      await expect(toast).toBeVisible()
      // It moves as it arrives, and the page's title comes once it is known.
      await expect(async () => {
        const { y } = (await toast.boundingBox())!
        const above = [
          page.getByRole('heading', { level: 1 }),
          page.locator('main').getByRole('button', { name: 'More', exact: true })
        ]
        for (const each of above) {
          const box = (await each.boundingBox())!
          expect(box.y + box.height).toBeLessThanOrEqual(y)
        }
      }).toPass({ timeout: 5000 })
    }
  })
}

test('an alarm keeps clear of an open menu, and stays on the screen under a very long title', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await says({ [FAST]: DRAGGING })
  const toast = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await page.goto('./#/apps/%40mxtommy%2Fkip')
  await expect(toast).toBeVisible()
  await page.locator('main').getByRole('button', { name: 'More', exact: true }).click()
  await expect(async () => {
    const [menu, over] = [(await page.getByRole('menu').boundingBox())!, (await toast.boundingBox())!]
    expect(menu.y + menu.height).toBeLessThanOrEqual(over.y)
  }).toPass({ timeout: 5000 })
  await page.getByRole('menuitem', { name: 'Reload' }).click()

  await page.goto(`./#/settings/users/${'W'.repeat(500)}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^W+$/)
  await expect(toast).toBeInViewport({ ratio: 1 })
})

test('an alarm covers no title of a page that has only a message', async ({ page }) => {
  await says({ [FAST]: DRAGGING })
  const toast = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  for (const size of [
    { width: 390, height: 760 },
    { width: 1280, height: 800 }
  ]) {
    await page.setViewportSize(size)
    for (const [address, title] of [
      ['./#/plugins/not-a-plugin', 'Not found'],
      ['./#/apps/not-an-app', 'This app isn’t here']
    ] as const) {
      await page.goto(address)
      await expect(toast).toBeVisible()
      await expect(async () => {
        const [words, over] = [(await page.getByText(title).boundingBox())!, (await toast.boundingBox())!]
        expect(words.y + words.height).toBeLessThanOrEqual(over.y)
      }).toPass({ timeout: 5000 })
    }
  }
})
