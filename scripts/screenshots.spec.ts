// Takes the screenshots the README shows, into docs/screenshots/. Run it with `npm run screenshots`.
// To add one, add a line to SCREENS, or a test of its own when the screen needs setting up first.
import { devices, expect, test, type Page } from '../test/server'
import { report } from '../test/report'

const DIR = 'docs/screenshots'
const TABLET = { viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2 }
const { defaultBrowserType: _, ...pixel } = devices['Pixel 7']
const PHONE = { ...pixel, viewport: { width: 390, height: 760 } }

/** A boat sailing by day, so every run starts from the same colors. */
const DAY = { 'environment.displayMode': null, 'environment.mode': 'day', 'navigation.state': 'sailing' }

/** The heading a screen shows once its data is in. The page has another one before then. */
const READY: Record<string, string> = { data: 'Alarm limits', 'alarm-limit': 'New alarm limit' }

const SCREENS = {
  home: '#/',
  data: '#/data/environment/depth/belowTransducer',
  'data-group': '#/data/environment/wind',
  'alarm-limit': '#/data/environment/depth/belowTransducer?limit=new',
  addons: '#/addons',
  'add-addons': '#/addons/add',
  'addon-settings': '#/addons/signalk-to-nmea2000',
  settings: '#/settings',
  'source-device': '#/settings/connections/nmea0183-sample-data/devices/II',
  security: '#/settings/security',
  'server-log': '#/settings/server-log'
}

/** Waits until the page has what it asked for, and nothing is still moving into place. */
async function settle(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
}

/** Waits for a value a new server may not have yet, then opens the page again with the value there from the start. */
async function arrived(page: Page, name: string) {
  if (!READY[name]) return
  const heading = page.getByRole('heading', { name: READY[name] })
  await expect(heading).toBeVisible({ timeout: 25_000 })
  await page.reload()
  await expect(heading).toBeInViewport()
}

async function shoot(page: Page, name: string) {
  await settle(page)
  await page.screenshot({ path: `${DIR}/${name}.png` })
}

test.use({ ...TABLET, colorScheme: 'light' })

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await report(page, DAY)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

// Leaves the server as it was found, saying nothing about the light or whether the boat is moving.
test.afterEach(async ({ page }) => {
  await report(page, { ...DAY, 'environment.mode': null, 'navigation.state': null })
})

for (const [name, address] of Object.entries(SCREENS))
  test(name, async ({ page }) => {
    await page.goto(address)
    await arrived(page, name)
    await shoot(page, name)
  })

test('notifications', async ({ page }) => {
  const waiting = {
    'notifications.electrical.batteries.house.capacity.stateOfCharge': ['warn', 'House battery is at 20%'],
    'notifications.environment.depth.belowKeel': ['alarm', 'Shallow water: 1.8 m under the keel'],
    'notifications.tanks.freshWater.0.currentLevel': ['alert', 'Fresh water is under a quarter']
  }
  const raise = (level?: string) =>
    report(
      page,
      Object.fromEntries(
        Object.entries(waiting).map(([path, [state, message]]) => [
          path,
          { state: level ?? state, message, method: ['visual', 'sound'] }
        ])
      )
    )
  await raise()
  try {
    await page.goto('#/notifications')
    await expect(page.getByText('Fresh water is under a quarter')).toBeVisible()
    await shoot(page, 'notifications')
  } finally {
    await raise('normal')
  }
})

test('the colors the boat chooses', async ({ page }) => {
  const looks = {
    light: DAY,
    dark: { 'environment.mode': 'night', 'navigation.state': 'anchored' },
    night: { 'environment.mode': 'night', 'navigation.state': 'sailing' }
  }
  await page.setViewportSize({ width: 900, height: 560 })
  await page.goto('#/preferences')
  await expect(page.getByRole('radio', { name: /^Automatic/ }).first()).toBeVisible()
  for (const [look, values] of Object.entries(looks)) {
    await report(page, values)
    await expect(page.locator('html')).toHaveAttribute('data-theme', look)
    await shoot(page, `appearance-${look}`)
  }
})

test.describe('on a phone', () => {
  test.use(PHONE)
  for (const name of ['home', 'data', 'addons'] as const)
    test(`${name} on a phone`, async ({ page }) => {
      await page.goto(SCREENS[name])
      await arrived(page, name)
      await shoot(page, `phone-${name}`)
    })
})
