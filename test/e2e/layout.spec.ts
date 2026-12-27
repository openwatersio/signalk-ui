import { expect, SIGNED_IN, test } from '../fixtures'
import { forgetDashboards, haveOneDashboard } from '../home'

/** Whether or not anything is waiting. */
const NOTIFICATIONS = /^Notifications(, \d+ waiting)?$/

const PAGES = {
  home: '#/',
  notifications: '#/notifications',
  list: '#/plugins',
  add: '#/plugins/add',
  updates: '#/plugins/updates',
  category: '#/plugins/add/category/1',
  'not installed': '#/plugins/signalk-tides',
  'long settings': '#/plugins/signalk-to-nmea2000',
  'own settings screen': '#/plugins/%40signalk%2Fapp-dock',
  log: '#/plugins/%40mxtommy%2Fkip/log',
  data: '#/data',
  'data group': '#/data/environment',
  'data level': '#/data/environment/wind',
  'data search': '#/data?q=wind',
  'data item': '#/data/environment/wind/speedApparent',
  'value settings': '#/data/environment/depth/belowTransducer?edit',
  'new alarm limit': '#/data/environment/depth/belowTransducer?limit=new',
  'data from one source': '#/data/navigation?q=speed&source=nmea0183-sample-data.II',
  'other vessels': '#/data/vessels',
  'a vessel not heard': '#/data/vessels/urn:mrn:imo:mmsi:200000000/navigation',
  'source device': '#/settings/connections/nmea0183-sample-data/devices/II',
  settings: '#/settings',
  'settings search': '#/settings?q=port',
  'the boat’s page': '#/settings/server',
  boat: '#/settings/boat',
  antennas: '#/settings/antennas',
  users: '#/settings/users',
  user: '#/settings/users/admin',
  'new user': '#/settings/users/new',
  devices: '#/settings/devices',
  security: '#/settings/security',
  connections: '#/settings/connections',
  connection: '#/settings/connections/nmea0183-sample-data',
  'new connection': '#/settings/connections/new',
  priority: '#/settings/priority',
  timeouts: '#/settings/timeouts',
  network: '#/settings/network',
  'server features': '#/settings/features',
  'server log': '#/settings/server-log',
  'log detail': '#/settings/server-log/detail',
  'data logs': '#/settings/data-logs',
  backups: '#/settings/backups',
  units: '#/settings/units',
  'unit preset': '#/settings/units/nautical-metric'
}

for (const [when, change] of [
  [test.beforeEach, haveOneDashboard],
  [test.afterEach, forgetDashboards]
] as const)
  when(async ({ playwright, baseURL }) => {
    const admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
    await change(admin)
    await admin.dispose()
  })

for (const [name, address] of Object.entries(PAGES)) {
  test(`${name}: nothing breaks or runs off the side`, async ({ page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    await page.goto(address)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const menu = page.getByRole('navigation', { name: 'Main' })
    for (const name of [NOTIFICATIONS, /^Settings$/]) await expect(menu.getByRole('link', { name })).toBeVisible()
    const title = page.getByRole('heading', { level: 1 })
    for (const width of [320, page.viewportSize()!.width]) {
      await page.setViewportSize({ width, height: 820 })
      expect(
        await page.evaluate(
          () => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth
        )
      ).toBe(0)
      expect(await title.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    }
    expect(problems).toEqual([])
  })
}

test('every place in the menu shows, with its whole name, on a narrow phone and on one held sideways', async ({
  page
}) => {
  for (const [address, width, height] of [
    ['#/data', 320, 640],
    ['#/data', 844, 300],
    ['#/apps/%40mxtommy%2Fkip', 844, 300],
    ['#/data', 1100, 300]
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto(address)
    const places = page.getByRole('navigation', { name: 'Main' }).getByRole('link')
    await expect(places).toHaveCount(5)
    for (const place of await places.all()) {
      await expect(place).toBeInViewport({ ratio: 1 })
      const cut = await place.evaluate((link) =>
        [...link.querySelectorAll('.truncate')].some((e) => e.scrollWidth > e.clientWidth)
      )
      expect(cut, `${await place.textContent()} at ${width}`).toBe(false)
    }
  }
})

test('the bar is as tall without a menu as with one, so titles stay in place', async ({ page }) => {
  const heightOn = async (address: string, title: string, menus: number) => {
    await page.goto(address)
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
    await expect(page.locator('main').getByRole('button', { name: 'More' })).toHaveCount(menus)
    return page.locator('.page-bar').evaluate((bar) => bar.getBoundingClientRect().height)
  }
  // Neither has Back, which would hold the bar open by itself.
  const withMenu = await heightOn('#/plugins', 'Plugins', 1)
  expect(await heightOn('#/notifications', 'Notifications', 0)).toBe(withMenu)
})

test('the bar stays, and takes over the title once it scrolls away', async ({ page }) => {
  await page.goto('#/plugins/signalk-to-nmea2000')
  const small = page.locator('[data-slot=bar-title]')
  await expect(page.getByLabel('Search these settings')).toBeVisible()
  await expect(small).toHaveCSS('opacity', '0')
  await page.locator('main').evaluate((main) => main.scrollTo(0, 600))
  await expect(small).toHaveText('NMEA 2000 Output')
  await expect(small).toHaveCSS('opacity', '1')
  await expect(page.getByRole('heading', { level: 1 })).not.toBeInViewport()
  await expect(page.getByRole('button', { name: 'Back' })).toBeInViewport({ ratio: 1 })
  await page.locator('main').evaluate((main) => main.scrollTo(0, 0))
  await expect(small).toHaveCSS('opacity', '0')
})

test('a preset’s units fit their rows, whatever the width', async ({ page }) => {
  await page.goto('#/settings/units/nautical-metric')
  const flow = page.getByRole('combobox', { name: 'Flow unit' })
  const name = page.getByText('Temperature', { exact: true })
  const right = async (menu: string) => {
    const box = (await page.getByRole('combobox', { name: menu }).boundingBox())!
    return box.x + box.width
  }
  // The last two are either side of where the menus move beside the name.
  for (const width of [320, 390, 607, 608]) {
    await page.setViewportSize({ width, height: 820 })
    await expect(flow).toHaveText(width < 608 ? 'L/h' : 'liters per hour (L/h)', { useInnerText: true })
    expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    expect(await right('Frequency decimal places')).toBeCloseTo(await right('Speed decimal places'), 0)
  }
})

test('the first thing on a page starts at the same height, with or without a heading of its own', async ({ page }) => {
  const gaps: Record<string, number> = {}
  for (const name of ['Users', 'Units', 'Backups']) {
    await page.goto(`#/settings/${name.toLowerCase()}`)
    const title = page.getByRole('heading', { level: 1, name, exact: true })
    await expect(title).toBeVisible()
    // What follows the title's row: a card, or a section whose heading or card comes first.
    const next = title.locator('xpath=../following-sibling::*[1]')
    await expect(next).toBeVisible()
    await expect(page.getByRole('main').getByRole('status', { name: 'Loading' })).toHaveCount(0)
    gaps[name] = await next.evaluate((below) =>
      Math.round(below.getBoundingClientRect().y - below.previousElementSibling!.getBoundingClientRect().bottom)
    )
  }
  expect(gaps).toEqual({ Users: 0, Units: 0, Backups: 0 })
})
