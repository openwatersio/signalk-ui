import { expect, test, type Page } from '../fixtures'
import { askToRestart } from '../account'

const restartBar = (page: Page) => page.getByRole('status').filter({ hasText: /^Restart Signal K/ })
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click()
/** Restarts Signal K from the bar, and waits until it is back. */
const restart = async (page: Page) => {
  await restartBar(page).getByRole('button', { name: 'Restart' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByText('Restarting Signal K…')).toBeVisible()
  await expect(page.getByText('Restarting Signal K…')).toBeHidden({ timeout: 45_000 })
}

test('knows that Signal K restarted with live data off', async ({ page }) => {
  test.setTimeout(180_000)
  const live = page.getByRole('switch', { name: 'Live data over WebSocket' })
  await page.goto('#/settings/features')
  await live.click()
  await save(page)
  await page.getByRole('alertdialog').getByRole('button', { name: 'Disable' }).click()
  try {
    await expect(restartBar(page)).toContainText('Server features')
    await restart(page)
    await expect(restartBar(page)).toHaveCount(0)
    // The page showing again says that Signal K is back, so nothing pops up.
    // Counted once, since a message leaves by itself before a retry would give up.
    await page.waitForTimeout(500)
    expect(await page.locator('[data-message]').count()).toBe(0)
    await page.reload()

    // Without live data from the start, too.
    await live.click()
    await save(page)
    await expect(restartBar(page)).toContainText('Server features')
    await restart(page)
    await expect(restartBar(page)).toHaveCount(0)
  } finally {
    // Whether or not the test got that far, the next one needs live data.
    const running = () =>
      page.request.get('/signalk/v1/stream').then(
        (answer) => answer.status(),
        () => 0
      )
    await expect.poll(running, { timeout: 60_000 }).toBeGreaterThan(403)
    await expect.poll(running, { timeout: 60_000 }).toBeLessThan(500)
    if ((await running()) === 404) {
      const { interfaces } = await (await page.request.get('/skServer/settings')).json()
      const data = { options: {}, interfaces: { ...interfaces, ws: true } }
      expect(await page.request.put('/skServer/settings', { data })).toBeOK()
      expect(await page.request.put('/skServer/restart')).toBeOK()
      await expect.poll(running, { timeout: 60_000 }).toBe(426)
    }
  }
})

test('says so when the request to restart never reaches Signal K', async ({ page }) => {
  await page.route('**/skServer/restart', (route) => route.abort())
  await askToRestart(page)
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByText('Couldn’t restart Signal K')).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('is as far from the bottom of its box as from the top while it restarts', async ({ page }) => {
  await page.route('**/skServer/restart', (route) => route.fulfill({ json: 'Restarting...' }))
  await askToRestart(page)
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
  const title = page.getByRole('heading', { name: 'Restarting Signal K…' })
  await expect(title).toBeVisible()
  const box = page.getByRole('alertdialog').filter({ has: title })
  await expect(async () => {
    const [inner, outer] = [(await title.boundingBox())!, (await box.boundingBox())!]
    const above = inner.y - outer.y
    const below = outer.y + outer.height - inner.y - inner.height
    expect(Math.abs(above - below)).toBeLessThan(1)
  }).toPass({ timeout: 5000 })
})

test('offers no restart that Signal K would refuse, with security off', async ({ page }) => {
  await page.route('**/skServer/loginStatus', (route) =>
    route.fulfill({ json: { status: 'notLoggedIn', authenticationRequired: false } })
  )
  await page.goto('#/settings/server')
  await expect(page.getByText('Security is disabled, so nobody signs in')).toBeVisible()
  await expect(page.getByText(/^Signal K \d/)).toBeVisible()
  await expect(page.getByText('Restart Signal K')).toHaveCount(0)
  await page.getByRole('main').getByRole('button', { name: 'More', exact: true }).click()
  await expect(page.getByRole('menuitem')).toHaveText(['Help', 'Standard admin UI'])
})

test('holds Restart back while something is being installed', async ({ page }) => {
  let isInstalling = true
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const tides = store.available.find((e: { name: string }) => e.name === 'signalk-tides')
    await route.fulfill({ response, json: { ...store, installing: isInstalling ? [{ ...tides, isInstalling }] : [] } })
  })
  await page.goto('#/settings/server')
  const button = page.getByRole('main').getByRole('button', { name: 'Restart', exact: true })
  const item = page.getByRole('menuitem', { name: 'Restart Signal K' })
  const more = page.getByRole('main').getByRole('button', { name: 'More', exact: true })
  await expect(button).toBeDisabled()
  await more.click()
  await expect(item).toBeDisabled()
  isInstalling = false
  await page.reload()
  await expect(button).toBeEnabled()
  await more.click()
  await expect(item).toBeEnabled()
})

test('ends the boat’s page with Restart, where search leads', async ({ page }) => {
  await page.goto('#/settings?q=restart')
  await page.getByRole('link', { name: /^Restart Signal K/ }).click()
  const row = page.locator('main div:focus')
  await expect(row).toContainText('Restart Signal K')
  await expect(row).toBeInViewport({ ratio: 1 })
  expect(await row.evaluate((e) => !e.nextElementSibling && !e.parentElement!.nextElementSibling)).toBe(true)
  await row.getByRole('button', { name: 'Restart', exact: true }).click()
  await expect(page.getByRole('alertdialog', { name: 'Restart Signal K?' })).toBeVisible()
})

test('keeps the setting an address asks for in view while the page loads, until someone scrolls', async ({ page }) => {
  let answer = () => {}
  const isAnswered = new Promise<void>((done) => (answer = done))
  await page.route('**/skServer/plugins', async (route) => {
    await isAnswered
    await route.continue()
  })
  await page.goto('#/settings/server?setting=restart')
  const row = page.locator('main div:focus')
  await expect(row).toContainText('Restart Signal K')
  await expect(row).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('heading', { name: 'Plugins', exact: true })).toHaveCount(0)
  answer()
  await expect(page.getByRole('heading', { name: 'Plugins', exact: true })).toBeAttached()
  await expect(row).toBeInViewport({ ratio: 1 })

  // As when the bar that asks for a restart comes in above it, once nothing else is still loading.
  await page.waitForLoadState('networkidle')
  const main = page.locator('main')
  await main.evaluate((e) => (e.style.maxHeight = '300px'))
  await expect(row).toBeInViewport({ ratio: 1 })

  await main.hover()
  await page.mouse.wheel(0, -5000)
  await expect.poll(() => main.evaluate((e) => e.scrollTop)).toBe(0)
  await main.evaluate((e) => {
    const page = e.firstElementChild as HTMLElement
    page.style.minHeight = `${page.offsetHeight + 200}px`
  })
  await page.waitForTimeout(300)
  expect(await main.evaluate((e) => e.scrollTop)).toBe(0)
})

test('asks for a restart when the server says that a moved antenna needs one', async ({ page }) => {
  await page.route('**/sensors/gnss', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ json: { result: 'ok', restartRequired: true } })
      : route.fallback()
  )
  await page.goto('#/settings/antennas')
  await page.getByRole('combobox', { name: 'Reported position' }).click()
  await page.getByRole('option', { name: 'Both, as separate sources' }).click()
  await save(page)
  await expect(restartBar(page)).toContainText('GPS antennas')
})

test('stays short at every width, however much waits', async ({ page }) => {
  await page.addInitScript(() => {
    for (let i = 10; i < 29; i++)
      localStorage.setItem(`signalk-ui.waiting.AIS data (NMEA0183) forwarder ${i}`, String(Date.now() + i))
  })
  await page.goto('#/settings')
  const names = restartBar(page).getByText(/and 16 more$/)
  for (const width of [1440, 820, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(names).toBeVisible()
    const lines = await names.evaluate((p) => p.clientHeight / parseFloat(getComputedStyle(p).lineHeight))
    expect(Math.round(lines)).toBeLessThanOrEqual(2)
  }
  await expect(restartBar(page).getByRole('button', { name: 'Restart' })).toBeEnabled()
})

test('names everything that waits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.addInitScript(() => {
    for (const [i, name] of ['Network settings', 'Security', 'Server features', 'Restored backup'].entries())
      localStorage.setItem(`signalk-ui.waiting.${name}`, String(Date.now() + i))
  })
  await page.goto('#/settings')
  const list = restartBar(page)
    .getByText(/^Network settings/)
    .locator('visible=true')
  await expect(list).toHaveText('Network settings, Security, Server features, and Restored backup')
  expect(await list.locator('..').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
})
