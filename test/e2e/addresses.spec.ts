import { expect, test } from '../fixtures'

/** The addresses version 0.2.0 had, with the title of what it opens. Links and bookmarks to them stay good. */
const RELEASED: Record<string, string | RegExp> = {
  '/': /./,
  '/notifications': 'Notifications',
  '/data': 'Data',
  '/data/environment/depth/belowTransducer': /./,
  '/data/vessels': /./,
  '/plugins': 'Plugins',
  '/plugins/add': 'Install a plugin',
  '/plugins/add/all': /./,
  '/plugins/add/category/1': /./,
  '/plugins/updates': 'Updates',
  '/plugins/%40mxtommy%2Fkip': /KIP/,
  '/plugins/%40mxtommy%2Fkip/about': /./,
  '/plugins/%40mxtommy%2Fkip/versions': /./,
  '/plugins/%40mxtommy%2Fkip/changes': /./,
  '/plugins/%40mxtommy%2Fkip/checks': /./,
  '/plugins/%40mxtommy%2Fkip/log': /log$/,
  '/settings': 'Settings',
  '/settings?q=port': 'Settings',
  '/settings/boat': 'Boat',
  '/settings/antennas': 'GPS antennas',
  '/settings/users': 'Users',
  '/settings/users/new': 'Add user',
  '/settings/users/admin': 'admin',
  '/settings/devices': 'Devices',
  '/settings/devices/helm': 'Device',
  '/settings/security': 'Security',
  '/settings/network': 'Network',
  '/settings/features': 'Server features',
  '/settings/server-log': 'Server log',
  '/settings/server-log/detail': 'Debug logging',
  '/settings/data-logs': 'Data logs',
  '/settings/backups': 'Backups',
  '/settings/priority': 'Source priority',
  '/settings/timeouts': 'Data timeouts',
  '/settings/connections': 'Connections',
  '/settings/connections/new': 'Add connection',
  '/settings/connections/nmea0183-sample-data': 'nmea0183-sample-data',
  '/settings/connections/nmea0183-sample-data/devices/II': /./,
  '/settings/history': 'History',
  '/settings/units': 'Units',
  '/settings/units/nautical-metric': 'Nautical (Metric)'
}

test('opens every address of the last release', async ({ page }) => {
  test.setTimeout(120_000)
  for (const [address, title] of Object.entries(RELEASED))
    await test.step(address, async () => {
      await page.goto(`./#${address}`)
      await expect(page).toHaveURL((url) => url.hash === `#${address}`)
      await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toHaveText(title)
    })
})

test('opens an app and signing in at the addresses of the last release', async ({ page }) => {
  await page.goto('./#/apps/%40mxtommy%2Fkip')
  await expect(page.locator('iframe[title="KIP"]')).toBeVisible()
  // Someone who is signed in already has nothing to do there.
  await page.goto('./#/sign-in')
  await expect(page).toHaveURL(/#\/$/)
})

test('goes to the version from the address it had in the last release', async ({ page }) => {
  await page.goto('./#/settings?setting=version')
  await expect(page).toHaveURL(/#\/settings\/server\?setting=version$/)
  await expect(page.locator('main div:focus')).toContainText(/Signal K \d/)
})

test('goes to Restart from the address it had in the last release', async ({ page }) => {
  await page.goto('./#/settings/server?setting=restart')
  await expect(page).toHaveURL(/#\/settings\?q=restart$/)
  await expect(page.getByRole('main').getByRole('button', { name: 'Restart', exact: true })).toBeVisible()
})

test('opens what each person chooses from the address it had in the last release', async ({ page }) => {
  for (const address of ['/preferences', '/preferences?from=settings']) {
    await page.goto(`./#${address}`)
    await expect(page).toHaveURL(/#\/settings$/)
    await expect(page.getByRole('combobox', { name: 'Colors' })).toBeVisible()
  }
})
