import { expect, test } from '../fixtures'

/** Whether or not anything is waiting. */
const NOTIFICATIONS = /^Notifications(, \d+ waiting)?$/

const PAGES = {
  home: '#/',
  notifications: '#/notifications',
  list: '#/addons',
  add: '#/addons/add',
  updates: '#/addons/updates',
  category: '#/addons/add/category/1',
  'not installed': '#/addons/signalk-tides',
  'long settings': '#/addons/signalk-to-nmea2000',
  'own settings screen': '#/addons/%40signalk%2Fapp-dock',
  log: '#/addons/%40mxtommy%2Fkip/log',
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
  boat: '#/settings/boat',
  antennas: '#/settings/antennas',
  users: '#/settings/users',
  user: '#/settings/users/admin',
  'new user': '#/settings/users/new',
  devices: '#/settings/devices',
  'access requests': '#/settings/access-requests',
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
  backups: '#/settings/backups'
}

for (const [name, address] of Object.entries(PAGES)) {
  test(`${name}: nothing breaks or runs off the side`, async ({ page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    await page.goto(address)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(
      page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: NOTIFICATIONS })
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Account' })).toBeVisible()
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

test('the bar is as tall without a menu as with one, so titles stay in place', async ({ page }) => {
  const heightOn = async (address: string, title: string, menus: number) => {
    await page.goto(address)
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
    await expect(page.getByRole('button', { name: 'More' })).toHaveCount(menus)
    return page.locator('.page-bar').evaluate((bar) => bar.getBoundingClientRect().height)
  }
  // Neither has Back, which would hold the bar open by itself.
  const withMenu = await heightOn('#/addons', 'Add-ons', 1)
  expect(await heightOn('#/settings', 'Settings', 0)).toBe(withMenu)
})

test('the bar stays, and takes over the title once it scrolls away', async ({ page }) => {
  await page.goto('#/addons/signalk-to-nmea2000')
  const small = page.locator('[data-slot=bar-title]')
  await expect(page.getByLabel('Search these settings')).toBeVisible()
  await expect(small).toHaveCSS('opacity', '0')
  await page.locator('main').evaluate((main) => main.scrollTo(0, 600))
  await expect(small).toHaveText('NMEA 2000 Output')
  await expect(small).toHaveCSS('opacity', '1')
  await expect(page.getByRole('heading', { level: 1 })).not.toBeInViewport()
  await expect(page.getByRole('button', { name: 'Back' })).toBeInViewport({ ratio: 1 })
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: NOTIFICATIONS })
  ).toBeInViewport({ ratio: 1 })
  await page.locator('main').evaluate((main) => main.scrollTo(0, 0))
  await expect(small).toHaveCSS('opacity', '0')
})
