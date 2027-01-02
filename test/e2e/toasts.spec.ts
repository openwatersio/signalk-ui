import { expect, SIGNED_IN, test, type BrowserContext, type Locator, type Page, type WebSocketRoute } from '../fixtures'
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

/** An emergency, or an alarm nobody has answered for a minute. */
const takeover = (page: Page) => page.locator('[data-takeover]')

/** In the menu, or the bell on a phone. */
const inMenu = (page: Page) =>
  page
    .locator('nav[aria-label=Main], [data-page-bar]')
    .getByRole('link', { name: /^Notifications/ })
    .first()

/** The answer to a question src/server/connection.ts asks once the server has sent the notifications the boat has. */
const isAnswer = (message: string | Buffer) => String(message).includes('"all-notified"')
/** Pages that have had it on the connection they have now. */
const answered = new WeakSet<Page>()
/** Pages that hear the boat through `between`. */
const relayed = new WeakSet<Page>()

/** Stands between a page and the boat. `pass` is for what the boat says, which otherwise goes on as it is. */
const between = (
  page: Page,
  onOpen: (socket: WebSocketRoute, server: WebSocketRoute) => void,
  pass = (message: string | Buffer, send: (message: string | Buffer) => void) => send(message)
) => {
  relayed.add(page)
  return page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    answered.delete(page)
    const server = socket.connectToServer()
    const send = (message: string | Buffer) => {
      socket.send(message)
      if (isAnswer(message)) answered.add(page)
    }
    server.onMessage((message) => pass(message, send))
    onOpen(socket, server)
  })
}

/** Opens a page, and waits until it takes whatever comes next from the boat as new. It can still be asking about plugins. */
async function open(page: Page, address = './#/data') {
  page.on('websocket', (socket) => {
    // With `between`, this is what reaches the test. The page has it once it has been passed on.
    if (relayed.has(page) || !socket.url().includes('serverevents=')) return
    answered.delete(page)
    socket.on('framereceived', ({ payload }) => {
      if (isAnswer(payload)) answered.add(page)
    })
  })
  await page.goto(address)
  await expect(inMenu(page)).toBeVisible()
  // What each list already held loads behind the page, and nothing shows when it has. On a busy computer the store takes
  // seconds, and the page a while longer to take it in.
  await page.waitForLoadState('networkidle')
  await expect.poll(() => answered.has(page), 'The boat’s notifications have come').toBe(true)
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
  await expect(takeover(page)).toContainText('Emergency · just now')
  await expect(takeover(page).getByRole('button')).toHaveCount(1)
  await takeover(other).getByRole('button', { name: 'Acknowledge' }).click()
  for (const screen of [page, other]) {
    await expect(takeover(screen)).toHaveCount(0)
    await expect(toasts(screen).getByRole('group')).toHaveCount(0)
  }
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
  await page.clock.install()
  await page.goto('./#/')
  await page
    .getByRole('main')
    .getByRole('link', { name: /Freeboard/ })
    .first()
    .click()
  const app = page.locator('iframe')
  await expect(app).toBeVisible()
  await page.waitForTimeout(1500)
  const fill = async () => {
    await app
      .contentFrame()
      .locator('body')
      .evaluate((body) => body.requestFullscreen())
    await expect.poll(isFull).toBe(true)
  }
  await fill()
  await says({ [LOW]: LOW_FUEL })
  await expect(toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })).toBeAttached()
  expect(await isFull()).toBe(true)
  await says({ [FAST]: DRAGGING })
  await expect.poll(isFull).toBe(false)
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
  // Someone who goes back to the app has to see it once it covers the screen.
  await fill()
  await page.clock.fastForward(65_000)
  await expect(takeover(page)).toBeVisible()
  await expect.poll(isFull).toBe(false)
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
    const alarm = toasts(visitor).getByRole('group', { name: 'The anchor is dragging' })
    await expect(alarm).toBeVisible()
    await visitor.setViewportSize({ width: 390, height: 760 })
    await expect.poll(async () => (await alarm.boundingBox())!.y).toBe(0)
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
  // The fuel was raised meanwhile, so it is news. The anchor was answered before, and still is.
  await expect(toast).toContainText('and 1 more')
  await expect(toasts(page).getByRole('group')).toHaveCount(1)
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
    // It leaves no room for the menu, which that page covers.
    expect(over.x).toBe(0)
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
  await expect(takeover(page)).toHaveAccessibleName('The anchor is dragging')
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
  await between(page, (socket, server) => {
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
  await between(page, (socket) => {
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
    await between(
      page,
      (socket) => {
        tell = () => socket.send(statuses())
      },
      (message, send) => {
        const said = JSON.parse(String(message)) as { type?: string }
        send(said.type === 'PROVIDERSTATUS' ? statuses() : message)
      }
    )
    /** Changes what the server says of it, and has it say so at once instead of within five seconds. */
    return async (next: typeof now) => {
      now = next
      tell()
      await settle(page)
    }
  }
  const row = (page: Page) => page.getByRole('main').getByRole('link', { name: /has a problem/ })

  test('is announced once it has failed for a minute', async ({ page }) => {
    const works = { type: 'status', message: 'Started' }
    const say = await pretend(page, works)
    // A failure that is there when the page first knows of these isn't news, and `open` can settle before it asks.
    const lists = ['**/skServer/plugins', '**/skServer/webapps', `**${DISMISSED}`].map(async (list) =>
      (await page.waitForResponse(list)).finished()
    )
    await Promise.all([open(page), ...lists])
    // It has to be seen working first, too.
    await say(works)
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
    await between(page, (socket) => {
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
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1280, height: 800 }
})) {
  test(`an alarm covers the page’s bar and moves nothing, on a ${device}`, async ({ page }) => {
    await page.setViewportSize(size)
    const alarm = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
    const box = async (it: Locator) => (await it.boundingBox())!
    const title = page.getByRole('heading', { level: 1 })
    for (const address of ['./#/', './#/data', './#/plugins/signalk-to-nmea2000', './#/settings']) {
      await open(page, address)
      const before = await box(title)
      await says({ [FAST]: DRAGGING })
      await expect(alarm).toBeVisible()
      const [bar, main, more] = [
        await box(alarm),
        await box(page.locator('main')),
        await box(page.locator('main').getByRole('button', { name: 'More', exact: true }))
      ]
      expect(await box(title)).toEqual(before)
      // As wide as the page, beside the menu.
      expect([bar.x, bar.width, bar.y]).toEqual([main.x, main.width, main.y])
      expect(bar.y + bar.height).toBeGreaterThanOrEqual(more.y + more.height)
      expect(bar.y + bar.height).toBeLessThanOrEqual(before.y)
      await says({ [FAST]: OVER })
      await expect(alarm).toHaveCount(0)
    }
    await says({ [FAST]: DRAGGING })
    await page.goto('./#/apps/%40mxtommy%2Fkip')
    const app = page.locator('main iframe')
    await expect(app).toBeVisible()
    await expect(alarm).toBeVisible()
    // It takes no room from the app, once it has the height of that page's bar.
    await expect(async () => {
      const bar = await box(alarm)
      expect(bar.y).toBe((await box(page.locator('main'))).y)
      expect(bar.y + bar.height).toBeLessThanOrEqual((await box(app)).y)
    }).toPass({ timeout: 5000 })
  })
}

test('an alarm on a phone leaves the page where it is, and lets a finger on its way through', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await open(page, './#/settings')
  const title = page.getByRole('heading', { level: 1 })
  const before = await title.boundingBox()
  await page.evaluate(() => {
    new MutationObserver((_, seeing) => {
      const answer = document.querySelector('[data-alert-bar] [aria-label=Acknowledge]')
      if (!answer) return
      seeing.disconnect()
      const { x, y, width, height } = answer.getBoundingClientRect()
      const under = document.elementFromPoint(x + width / 2, y + height / 2)
      document.body.dataset.first = under?.closest('[data-alert-bar]') ? 'the alarm' : 'the page'
    }).observe(document.body, { childList: true, subtree: true })
  })
  await says({ [FAST]: DRAGGING })
  await expect(page.locator('body')).toHaveAttribute('data-first', 'the page')
  expect(await title.boundingBox()).toEqual(before)
  await expect(inMenu(page)).toBeInViewport({ ratio: 1 })
  // Nothing of the page is under it, so its end can be reached.
  await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight))
  const line = (await page.locator('[data-alert-bar]').boundingBox())!
  expect([line.x, line.width, line.y + line.height]).toEqual([0, 390, 760])
  const main = (await page.locator('main').boundingBox())!
  expect(main.y + main.height).toBeCloseTo(line.y, 0)
  await toasts(page).getByRole('button', { name: 'Acknowledge' }).click()
  await expect(page.locator('[data-alert-bar]')).toHaveCount(0)
})

test('an alarm lets a finger on its way to the page’s bar through, and then takes the next', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  await open(page)
  const more = page.locator('main').getByRole('button', { name: 'More', exact: true })
  const { x, y, width, height } = (await more.boundingBox())!
  // Under the finger as soon as it is there, and again once it has been read.
  const under = () =>
    page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.getAttribute('aria-label'),
      [x + width / 2, y + height / 2]
    )
  await page.evaluate(() => {
    const spot = document.querySelector('main [aria-label=More]')!.getBoundingClientRect()
    new MutationObserver((_, seeing) => {
      if (!document.querySelector('[data-alert-bar]')) return
      seeing.disconnect()
      const under = document.elementFromPoint(spot.x + spot.width / 2, spot.y + spot.height / 2)
      document.body.dataset.first = under?.closest('button')?.getAttribute('aria-label') ?? ''
    }).observe(document.body, { childList: true, subtree: true })
  })
  await says({ [FAST]: DRAGGING })
  await expect(page.locator('body')).toHaveAttribute('data-first', 'More')
  await expect.poll(under).toBe('Acknowledge')
})

test('a touch meant for a warning doesn’t answer the alarm that took its place', async ({ page }) => {
  await open(page)
  await says({ [LOW]: LOW_FUEL })
  const close = toasts(page).getByRole('button', { name: 'Close' })
  // Once it takes touches.
  await close.hover()
  const { x, y, width, height } = (await close.boundingBox())!
  await page.evaluate(
    ([x, y]) => {
      new MutationObserver((_, seeing) => {
        const button = document.querySelector('[data-alert-bar] [aria-label=Acknowledge]')
        if (!button) return
        seeing.disconnect()
        const under = document.elementFromPoint(x!, y!)
        document.body.dataset.first = under?.closest('button, a') ? 'answers' : 'nothing'
      }).observe(document.body, { childList: true, subtree: true })
    },
    [x + width / 2, y + height / 2]
  )
  await says({ [FAST]: DRAGGING })
  await expect(page.locator('body')).toHaveAttribute('data-first', 'nothing')
  await toasts(page).getByRole('button', { name: 'Acknowledge' }).click()
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toHaveCount(0)
})

test('an alarm nobody answers takes over the screen after a minute, and gives back what it covered', async ({
  page
}) => {
  await page.clock.install()
  await open(page)
  await page.getByRole('button', { name: 'Filter by source' }).click()
  const choices = page.getByRole('dialog')
  await expect(choices).toBeVisible()
  await says({ [FAST]: DRAGGING, [LOW]: LOW_FUEL })
  const bar = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await expect(bar).toBeVisible()
  await page.clock.fastForward(50_000)
  await expect(takeover(page)).toHaveCount(0)
  await page.clock.fastForward(12_000)
  await expect(takeover(page)).toHaveAccessibleName('The anchor is dragging')
  await expect(takeover(page)).toContainText('Alarm · 1 min ago')
  await expect(bar).toHaveCount(0)
  // The keyboard reaches nothing behind it.
  await expect(takeover(page)).toBeFocused()
  await page.clock.runFor(1000)
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !document.activeElement!.closest('#root, [role=dialog]'))).toBe(true)
  }
  // Nor does a key close what is there.
  await page.keyboard.press('Escape')
  // Silencing stops the sound, and it still waits.
  await takeover(page).getByRole('button', { name: 'Silence' }).click()
  await expect(takeover(page)).toHaveCount(0)
  await expect(bar).toContainText('Alarm · silenced')
  await expect(choices).toBeVisible()
  await expect(page.locator('#root')).not.toHaveJSProperty('inert', true)
})

test('an emergency gives back a dialog as it was', async ({ page }) => {
  await open(page, './#/settings')
  await askToRestart(page)
  const cancel = page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' })
  await cancel.focus()
  await says({ [FAST]: { ...DRAGGING, state: 'emergency' } })
  await expect(takeover(page)).toBeFocused()
  // In front of it too. A touch goes past what is inert, so only without that does a point say what is drawn there.
  const inFront = await page.evaluate(() => {
    const inert = [...document.querySelectorAll<HTMLElement>('[inert]')]
    for (const one of inert) one.inert = false
    const seen = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('[data-takeover]')
    for (const one of inert) one.inert = true
    return !!seen
  })
  expect(inFront).toBe(true)
  await takeover(page).getByRole('button', { name: 'Acknowledge' }).click()
  await expect(takeover(page)).toHaveCount(0)
  await expect(cancel).toBeFocused()
  await cancel.click()
})

test('an emergency opens the value it’s about, and is back on leaving that page', async ({ page }) => {
  await open(page, './#/plugins')
  await says({ [FAST]: { ...DRAGGING, state: 'emergency' } })
  await takeover(page).getByRole('link', { name: 'The anchor is dragging' }).click()
  await expect(page).toHaveURL(/#\/data\/navigation\/anchor$/)
  await expect(page.getByRole('main').getByRole('group', { name: 'Notification' })).toBeVisible()
  await expect(takeover(page)).toHaveCount(0)
  await page.goBack()
  await expect(takeover(page)).toBeVisible()
})

test('an emergency says why it couldn’t be answered, and can then be closed', async ({ page }) => {
  await open(page)
  await says({ [FAST]: { ...DRAGGING, state: 'emergency' } })
  await page.route('**/notifications/*/acknowledge', (route) => route.abort())
  await takeover(page).getByRole('button', { name: 'Acknowledge' }).click()
  const message = page.getByRole('region', { name: 'Messages' })
  await expect(message).toContainText('Couldn’t acknowledge it')
  // In front, where it can be read and closed.
  await message.getByRole('button', { name: 'Close' }).click()
  await expect(takeover(page).getByRole('button', { name: 'Acknowledge' })).toBeEnabled()
  await takeover(page).getByRole('button', { name: 'Close' }).click()
  await expect(takeover(page)).toHaveCount(0)
})

test('however long its message, the answers to an alarm that takes over are in view', async ({ page }) => {
  await page.setViewportSize({ width: 660, height: 320 })
  await open(page)
  await says({ [FAST]: { ...DRAGGING, state: 'emergency', message: 'Water in the bilge. '.repeat(30) } })
  await expect(takeover(page).getByRole('button', { name: 'Acknowledge' })).toBeInViewport({ ratio: 1 })
  // The start of it can be reached, which it can't when what is too tall is centered.
  const top = await takeover(page).getByRole('img', { name: 'Emergency' }).boundingBox()
  expect(top!.y).toBeGreaterThanOrEqual(0)
})

test('a touch meant for an alarm doesn’t answer it once it has got worse', async ({ page }) => {
  await open(page)
  await says({ [FAST]: DRAGGING })
  const acknowledge = toasts(page).getByRole('button', { name: 'Acknowledge' })
  await acknowledge.hover()
  await page.evaluate(() => {
    const { x, y, width, height } = document
      .querySelector('[data-alert-bar] [aria-label=Acknowledge]')!
      .getBoundingClientRect()
    new MutationObserver((_, seeing) => {
      if (!document.querySelector('[data-takeover]')) return
      seeing.disconnect()
      const under = document.elementFromPoint(x + width / 2, y + height / 2)
      document.body.dataset.first = under?.closest('button, a') ? 'answers' : 'nothing'
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
  await says({ [FAST]: { ...DRAGGING, state: 'emergency' } })
  await expect(page.locator('body')).toHaveAttribute('data-first', 'nothing')
  await takeover(page).getByRole('button', { name: 'Acknowledge' }).click()
  await expect(takeover(page)).toHaveCount(0)
})

test('an emergency isn’t replaced by another until it is answered', async ({ page }) => {
  await open(page)
  const anchor = { [FAST]: { ...DRAGGING, state: 'emergency', method: ['visual'] } }
  const fuel = { [LOW]: { ...LOW_FUEL, state: 'emergency', method: ['visual', 'sound'] } }
  await says(anchor)
  await expect(takeover(page)).toHaveAccessibleName('The anchor is dragging')
  // Each repeats itself, as instruments do.
  for (const again of [fuel, anchor, fuel, anchor, fuel]) {
    await says(again)
    await page.waitForTimeout(100)
    await expect(takeover(page)).toHaveAccessibleName('The anchor is dragging')
  }
  await takeover(page).getByRole('button', { name: 'Acknowledge' }).click()
  await expect(takeover(page)).toHaveAccessibleName('Fuel is under a quarter')
})

test('an emergency lets a page ask about unsaved changes before it opens the value', async ({ page }) => {
  await open(page, './#/data/environment/depth/belowTransducer?edit')
  await page.getByLabel('Short name').fill('DBT')
  await says({ [LOW]: { ...LOW_FUEL, state: 'emergency' } })
  await takeover(page).getByRole('link', { name: 'Fuel is under a quarter' }).click()
  const question = page.getByRole('alertdialog', { name: 'Leave without saving?' })
  await expect(takeover(page)).toHaveCount(0)
  await question.getByRole('button', { name: 'Keep editing' }).click()
  await expect(takeover(page)).toBeVisible()
  await takeover(page).getByRole('link', { name: 'Fuel is under a quarter' }).click()
  await question.getByRole('button', { name: 'Leave' }).click()
  await expect(page).toHaveURL(/#\/data\/tanks/)
})

test('what took over the screen before the connection dropped doesn’t speak for what is there after', async ({
  page
}) => {
  let drop = () => {}
  let holds = false
  let answer: (() => void) | undefined
  await between(
    page,
    (socket, server) => {
      drop = () => {
        void socket.close()
        void server.close()
      }
    },
    (message, send) => {
      // What says that everything has been sent.
      if (holds && isAnswer(message)) answer = () => send(message)
      else send(message)
    }
  )
  await open(page)
  await says({ [FAST]: { ...DRAGGING, state: 'emergency' } })
  await expect(takeover(page)).toBeVisible()
  holds = true
  drop()
  await says({ [FAST]: { ...DRAGGING, state: 'alarm' } })
  const bar = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await expect(bar).toContainText('Alarm')
  await expect(takeover(page)).toHaveCount(0)
  await expect.poll(() => !!answer, 'The boat has answered').toBe(true)
  answer!()
  await expect(bar).toBeVisible()
  await expect(takeover(page)).toHaveCount(0)
})

test('no shortcut opens anything behind an emergency', async ({ page }) => {
  await open(page, './#/')
  await says({ [FAST]: { ...DRAGGING, state: 'emergency' } })
  await expect(takeover(page)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+k')
  await page.evaluate(() => (document.activeElement as HTMLElement).blur())
  await page.keyboard.press('ControlOrMeta+k')
  // Nor from the message that says why an answer failed, such as one from a proxy that wants a sign-in of its own.
  await page.route('**/notifications/*/acknowledge', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Sign in</h1>' })
  )
  await takeover(page).getByRole('button', { name: 'Acknowledge' }).click()
  await expect(takeover(page).getByRole('button', { name: 'Close' })).toBeVisible()
  await page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('ControlOrMeta+k')
  await page.waitForTimeout(300)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('an answer refused after an alarm has taken over the screen still lets it be closed', async ({ page }) => {
  await page.clock.install()
  await open(page)
  await says({ [FAST]: DRAGGING })
  let refuse = () => {}
  const refused = new Promise<void>((resolve) => (refuse = resolve))
  await page.route('**/notifications/*/acknowledge', async (route) => {
    await refused
    await route.fulfill({ status: 403, json: {} })
  })
  await page.clock.runFor(1000)
  await toasts(page).getByRole('button', { name: 'Acknowledge' }).click()
  await page.clock.fastForward(65_000)
  await expect(takeover(page).getByRole('button', { name: 'Acknowledge' })).toBeDisabled()
  refuse()
  await expect(takeover(page).getByRole('button')).toHaveCount(1)
  await expect(takeover(page).getByRole('button')).toHaveAccessibleName('Close')
})

test('an alarm keeps the keyboard from what it covers, and gives it back', async ({ page }) => {
  await open(page)
  const more = page.locator('main').getByRole('button', { name: 'More', exact: true })
  await more.focus()
  await says({ [FAST]: DRAGGING })
  await expect(more).toBeHidden()
  await expect(page.locator(':focus')).toHaveCount(0)
  await toasts(page).getByRole('button', { name: 'Acknowledge' }).click()
  await expect(more).toBeVisible()
})

test('someone whose answer Signal K refuses can close the alarm', async ({ page }) => {
  await open(page)
  await says({ [FAST]: DRAGGING })
  await page.route('**/notifications/*/acknowledge', (route) => route.fulfill({ status: 403, json: {} }))
  const alarm = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await alarm.getByRole('button', { name: 'Acknowledge' }).click()
  await expect(page.getByText('Couldn’t acknowledge it')).toBeVisible()
  await expect(alarm.getByRole('button')).toHaveCount(1)
  await alarm.getByRole('button', { name: 'Close' }).click()
  await expect(alarm).toHaveCount(0)
})

test('an alarm can be closed while Signal K can’t be reached', async ({ page }) => {
  await open(page)
  await says({ [FAST]: DRAGGING })
  await page.route('**/notifications/*/acknowledge', (route) => route.abort())
  const alarm = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await alarm.getByRole('button', { name: 'Acknowledge' }).click()
  await expect(alarm.getByRole('button', { name: 'Close' })).toBeVisible()
  // To try again once it can be.
  await expect(alarm.getByRole('button', { name: 'Acknowledge' })).toBeEnabled()
  await alarm.getByRole('button', { name: 'Close' }).click()
  await expect(alarm).toHaveCount(0)
})

test('an alarm at the foot of a phone leaves an open sheet where it was for a touch on its way', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await open(page, './#/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Search' }).click()
  const sheet = page.getByRole('dialog', { name: 'Search' })
  await expect(sheet).toBeVisible()
  await page.evaluate(() => {
    new MutationObserver((_, seeing) => {
      if (!document.querySelector('[data-alert-bar]')) return
      seeing.disconnect()
      const under = [5, 30, 55].map((up) => document.elementFromPoint(195, innerHeight - up))
      document.body.dataset.first = String(under.every((each) => each?.closest('[role=dialog]')))
      // From then on, how much of what is beside the sheet shows between it and the alarm, in every frame.
      let most = -Infinity
      const measure = () => {
        const bar = document.querySelector('[data-alert-bar]')
        const sheet = document.querySelector('[role=dialog]')
        if (!bar || !sheet) return
        most = Math.max(most, bar.getBoundingClientRect().y - sheet.getBoundingClientRect().bottom)
        document.body.dataset.most = String(most)
        requestAnimationFrame(measure)
      }
      measure()
    }).observe(document.body, { childList: true, subtree: true })
  })
  await says({ [FAST]: DRAGGING })
  await expect(page.locator('body')).toHaveAttribute('data-first', 'true')
  await expect(page.locator('[data-takes-touches]')).toBeAttached()
  const line = (await page.locator('[data-alert-bar]').boundingBox())!
  await expect
    .poll(async () => (await sheet.boundingBox())!.y + (await sheet.boundingBox())!.height)
    .toBeCloseTo(line.y, 0)
  expect(await page.evaluate(() => Number(document.body.dataset.most))).toBeLessThan(1)
})

test('a warning on a phone covers nothing of an open sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await open(page, './#/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Search' }).click()
  const sheet = page.getByRole('dialog', { name: 'Search' })
  await expect(sheet).toBeVisible()
  await says({ [LOW]: LOW_FUEL })
  const warning = toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })
  await expect(warning).toBeVisible()
  await expect
    .poll(async () => {
      const [bar, its] = [(await page.locator('[data-alert-bar]').boundingBox())!, (await sheet.boundingBox())!]
      return its.y - bar.y - bar.height
    })
    .toBeGreaterThan(-1)
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(warning).toBeVisible()
})

test('an alarm keeps an open sheet where it was for a touch on its way', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await open(page, './#/')
  await page.locator('main').getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.locator('main').getByRole('button', { name: 'Add', exact: true }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Add', exact: true })
  await expect(sheet).toBeVisible()
  // As soon as the bar is there: what is at each point down the top of the sheet. From then on, the gap in every frame.
  await page.evaluate(() => {
    const isOutside = () => {
      const { x, y, width } = document.querySelector('[role=dialog]')!.getBoundingClientRect()
      return [10, 20, 30, 40, 50].some((down) => {
        const under = document.elementFromPoint(x + width / 2, y + down)
        return !under?.closest('[role=dialog], [data-alert-bar]')
      })
    }
    const top = document.querySelector('[role=dialog]')!.getBoundingClientRect().y
    new MutationObserver((_, seeing) => {
      if (!document.querySelector('[data-alert-bar]')) return
      seeing.disconnect()
      const moved = document.querySelector('[role=dialog]')!.getBoundingClientRect().y - top
      document.body.dataset.first = `${moved} ${isOutside()}`
      let most = -Infinity
      const measure = () => {
        const bar = document.querySelector('[data-alert-bar]')!.getBoundingClientRect()
        const gap = document.querySelector('[role=dialog]')!.getBoundingClientRect().y - bar.bottom
        most = Math.max(most, gap)
        Object.assign(document.body.dataset, { now: gap, most })
        requestAnimationFrame(measure)
      }
      measure()
    }).observe(document.body, { childList: true, subtree: true })
  })
  await says({ [FAST]: DRAGGING })
  await expect(page.locator('body')).toHaveAttribute('data-first', '0 false')
  await expect(page.locator('[data-takes-touches]')).toBeAttached()
  // The sheet moves down to the bar's end from behind it, and never leaves a gap between them to touch.
  const gap = (which: 'now' | 'most') => page.evaluate((which) => Number(document.body.dataset[which]), which)
  await expect.poll(() => gap('now')).toBeGreaterThan(-1)
  await page.waitForTimeout(200)
  expect(await gap('now')).toBeGreaterThan(-1)
  expect(await gap('most')).toBeLessThan(1)
})

test('one that is replaced at once takes the touch meant for it', async ({ page }) => {
  await open(page)
  await page.clock.install()
  await says({ [LOW]: LOW_FUEL })
  await expect(toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })).toBeVisible()
  await expect(page.locator('[data-takes-touches]')).toHaveCount(0)
  await page.clock.pauseAt(Date.now() + 100)
  await says({ [FAST]: DRAGGING })
  await expect(toasts(page).getByRole('group', { name: 'The anchor is dragging' })).toBeVisible()
  await expect(page.locator('[data-takes-touches]')).toBeAttached()
  // Nor does it let them through again when the first comes back.
  await says({ [FAST]: OVER })
  await expect(toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })).toBeVisible()
  await expect(page.locator('[data-takes-touches]')).toBeAttached()
})

test('of two warnings, the one that chimed comes first', async ({ page }) => {
  await open(page)
  await says({ [LOW]: { ...LOW_FUEL, method: ['visual', 'sound'] } })
  await says({ [OTHER]: { ...FLAT, state: 'warn', method: ['visual'] } })
  await expect(toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })).toContainText('and 1 more')
})

test('someone who can only look can close an alarm to get the page’s bar back', async ({ page, browser }) => {
  const userId = `looks-${Date.now()}`
  await page.request.post(`/skServer/security/users/${userId}`, { data: { type: 'readonly', password: 'a-password' } })
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    await context.request.post('/signalk/v1/auth/login', { data: { username: userId, password: 'a-password' } })
    const other = await context.newPage()
    await open(other)
    await says({ [FAST]: DRAGGING })
    const alarm = toasts(other).getByRole('group', { name: 'The anchor is dragging' })
    await expect(alarm.getByRole('button')).toHaveAccessibleName('Close')
    await alarm.getByRole('button').click()
    await expect(alarm).toHaveCount(0)
    await other.locator('main').getByRole('button', { name: 'More', exact: true }).click()
    await expect(other.getByRole('menu')).toBeVisible()
    // Until it gets worse.
    await says({ [FAST]: { ...DRAGGING, state: 'emergency' } })
    await expect(takeover(other).getByRole('button')).toHaveAccessibleName('Close')
    await takeover(other).getByRole('button').click()
    await expect(takeover(other)).toHaveCount(0)
    await expect(alarm).toHaveCount(0)
  } finally {
    await page.request.delete(`/skServer/security/users/${userId}`)
    await context.close()
  }
})

test('a warning behind an alarm waits its turn', async ({ page }) => {
  await page.clock.install()
  await open(page)
  await says({ [FAST]: DRAGGING, [LOW]: LOW_FUEL })
  const alarm = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  await expect(alarm).toContainText('and 1 more')
  await page.clock.runFor(10_000)
  await expect(alarm).toContainText('and 1 more')
  await alarm.getByRole('button', { name: 'Acknowledge' }).click()
  const warning = toasts(page).getByRole('group', { name: 'Fuel is under a quarter' })
  await expect(warning).toBeVisible()
  await page.clock.runFor(10_000)
  await expect(warning).toHaveCount(0)
})

test('an alarm keeps clear of an open menu’s items, of a sheet, and of what an admin is asked', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await open(page, './#/')
  const alarm = toasts(page).getByRole('group', { name: 'The anchor is dragging' })
  const more = page.locator('main').getByRole('button', { name: 'More', exact: true })
  await more.click()
  await says({ [FAST]: DRAGGING })
  await expect(alarm).toBeVisible()
  const box = async (it: Locator) => (await it.boundingBox())!
  /** How far something ends above the alarm, which is at the foot. */
  const above = async (it: Locator) => (await box(alarm)).y - (await box(it)).y - (await box(it)).height
  await expect.poll(() => above(page.getByRole('menuitem').last())).toBeGreaterThanOrEqual(0)
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await says({ [FAST]: OVER })
  await expect(alarm).toHaveCount(0)
  await page.locator('main').getByRole('button', { name: 'Add', exact: true }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Add', exact: true })
  await expect(sheet).toBeVisible()
  await says({ [FAST]: DRAGGING })
  await expect(alarm).toBeVisible()
  await expect.poll(() => above(sheet)).toBeGreaterThan(-1)
  // A small phone on its side has it at the foot too.
  await page.setViewportSize({ width: 740, height: 320 })
  await expect.poll(() => above(sheet)).toBeGreaterThan(-1)
  // A larger one has it at the top.
  await page.setViewportSize({ width: 844, height: 320 })
  await expect
    .poll(async () => {
      const [{ y, height }, bar] = [await box(sheet), await box(alarm)]
      return y >= bar.y + bar.height && y + height <= 320
    })
    .toBe(true)
})

test('a toast stays on the screen under a very long title', async ({ page, playwright }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await open(page, `./#/settings/users/${'W'.repeat(500)}`)
  const device = await playwright.request.newContext({ baseURL: SERVER_URL })
  const clientId = `title-${Date.now()}`
  await device.post('/signalk/v1/access/requests', { data: { clientId, description: 'Mast display' } })
  try {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^W+$/)
    await expect(toasts(page).getByRole('group', { name: 'Mast display wants access' })).toBeInViewport({ ratio: 1 })
  } finally {
    await page.request.put(`/skServer/security/access/requests/${clientId}/denied`, { data: {} })
    await device.dispose()
  }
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
      await expect(page.getByText(title)).toBeVisible()
      await expect(toast).toBeVisible()
      await expect(async () => {
        const [words, over] = [(await page.getByText(title).boundingBox())!, (await toast.boundingBox())!]
        // It is at the foot of a phone.
        if (size.width < 768) expect(words.y + words.height).toBeLessThanOrEqual(over.y)
        else expect(over.y + over.height).toBeLessThanOrEqual(words.y)
      }).toPass({ timeout: 5000 })
    }
  }
})
