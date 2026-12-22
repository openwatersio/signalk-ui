import { expect, test } from '../fixtures'
import { SERVER_URL } from '../ports'

test('saves the boat, and keeps what was left empty empty', async ({ page }) => {
  await page.goto('#/settings')
  await page.getByRole('link', { name: /^Boat/ }).click()
  await page.getByLabel('Name').fill('Wren')
  await page.getByLabel('Length overall (m)').fill('11.6')
  await page.getByLabel('Draft (m)').fill('')
  await page.getByLabel('MMSI').fill('12345')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Use nine digits')).toBeVisible()

  await page.getByLabel('MMSI').fill('366123456')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Name')).toHaveValue('Wren')
  await expect(page.getByLabel('Length overall (m)')).toHaveValue('11.6')
  await expect(page.getByLabel('Draft (m)')).toHaveValue('')
  await expect(page.getByLabel('MMSI')).toHaveValue('366123456')
  const vessel = await (await page.request.get('/skServer/vessel')).json()
  expect(vessel).toMatchObject({ name: 'Wren', mmsi: '366123456', length: 11.6 })
  expect(vessel.draft).toBeUndefined()
  // Home is headed by the boat's name.
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(page.getByRole('heading', { name: 'Wren' })).toBeVisible()
})

test('places a GPS antenna', async ({ page }) => {
  await page.goto('#/settings')
  await page.getByRole('link', { name: /^GPS antennas/ }).click()
  await page.getByRole('button', { name: /^Add/ }).click()
  await page.getByRole('combobox', { name: 'Source' }).click()
  await page.getByRole('option').first().click()
  await page.getByLabel('From the bow (m)').fill('3.5')
  await page.getByRole('combobox', { name: 'Side' }).click()
  await page.getByRole('option', { name: 'Port' }).click()
  await page.getByLabel('From the centerline (m)').fill('0.4')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  const saved = await (await page.request.get('/signalk/v2/api/vessels/self/sensors/gnss')).json()
  expect(saved.sensors).toEqual([expect.objectContaining({ sensorId: 'gnss1', fromBow: 3.5, fromCenter: -0.4 })])
  expect(saved.sensors[0].$source).not.toBe('')
})

test('adds a user, changes them and removes them, but never the only admin', async ({ page }) => {
  await page.goto('#/settings/users')
  await page.getByRole('link', { name: 'Add user' }).click()
  await page.getByLabel('Username').fill('deckhand')
  await page.getByLabel('Password').fill('rope')
  await page.getByRole('combobox', { name: 'Permission' }).click()
  await page.getByRole('option', { name: 'Read and write' }).click()
  await page.getByRole('button', { name: 'Add user' }).click()
  await expect(page.getByRole('link', { name: /^deckhand\s*Read and write/ })).toBeVisible()

  await page.getByRole('link', { name: /^deckhand/ }).click()
  await page.getByRole('combobox', { name: 'Permission' }).click()
  await page.getByRole('option', { name: 'Read only' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  const users = await (await page.request.get('/skServer/security/users')).json()
  expect(users).toContainEqual(expect.objectContaining({ userId: 'deckhand', type: 'readonly' }))

  // Only the password, which never comes back from the server.
  await page.getByLabel('New password').fill('knot')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  await expect(page.getByLabel('New password')).toHaveValue('')

  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Remove user' }).click()
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page).toHaveURL(/#\/settings\/users$/)
  await expect(page.getByRole('link', { name: /^deckhand/ })).toHaveCount(0)

  await page.getByRole('link', { name: /^admin \(you\)/ }).click()
  await expect(page.getByText('This is you.')).toBeVisible()
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Remove user' })).toBeDisabled()
})

test('lets in a device that asks, from Notifications', async ({ page, playwright }) => {
  // A device asks without being signed in.
  const device = await playwright.request.newContext({ baseURL: SERVER_URL })
  const clientId = `test-${Date.now()}`
  const asked = await device.post('/signalk/v1/access/requests', {
    data: { clientId, description: 'Helm display' }
  })
  expect(asked.status()).toBe(202)

  await page.goto('#/settings')
  await page.getByRole('link', { name: /^Notifications, \d+ waiting/ }).click()
  await page.getByRole('link', { name: /asking for access/ }).click()
  const card = page.getByRole('group', { name: 'Helm display' })
  await card.getByRole('combobox', { name: 'Permission' }).click()
  await page.getByRole('option', { name: 'Read and write' }).click()
  await card.getByRole('button', { name: 'Let in' }).click()
  await expect(page.getByText('Nobody is waiting')).toBeVisible()

  // Back leads to where it was opened from.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible()
  await page.goto('#/settings')
  await page.getByRole('link', { name: /^Devices/ }).click()
  await expect(page.getByRole('link', { name: /^Helm display\s*Read and write · Never expires/ })).toBeVisible()
  await device.dispose()
})

test('saves server options, which then wait for a restart', async ({ page }) => {
  await page.goto('#/settings')
  await page.getByRole('link', { name: /^Server/ }).click()
  await expect(page.getByText(/^Signal K \d/)).toBeVisible()
  await page.getByLabel('Forget other boats after (minutes)').fill('90')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. Restart Signal K to use them.')).toBeVisible()
  const settings = await (await page.request.get('/skServer/settings')).json()
  expect(settings).toMatchObject({ pruneContextsMinutes: 90, options: { mdns: true } })
  await page.getByRole('link', { name: /^Notifications, \d+ waiting/ }).click()
  await expect(page.getByText('Server options')).toBeVisible()
})

test('finds a setting from the Settings page, and goes to it', async ({ page }) => {
  await page.goto('#/settings')
  const search = page.getByLabel('Search settings')
  await search.fill('log files keep')
  await page.getByRole('link', { name: /^Data log files to keep\s*Server · Logging/ }).click()
  await expect(page.getByLabel('Data log files to keep')).toBeInViewport()
  await expect(page.locator('main div:focus')).toContainText('Data log files to keep')
  await expect(page.getByLabel('Search these settings')).toHaveCount(0)

  await page.getByRole('button', { name: 'Back' }).click()
  await expect(search).toHaveValue('log files keep')
  // Everything is loaded by now, so the page opens with its form in place.
  await search.fill('chart plotters')
  await page.getByRole('link', { name: /^Show apps on chart plotters/ }).click()
  await expect(page.getByRole('switch', { name: 'Show apps on chart plotters' })).toBeInViewport()

  // Coming back to the page returns to where it was left, not to the setting.
  await page.locator('main').evaluate((main) => main.scrollTo(0, 0))
  await page.getByRole('link', { name: /^Backups/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Backups' })).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Server' })).toBeInViewport()
  await expect(page.getByRole('switch', { name: 'Show apps on chart plotters' })).not.toBeInViewport()
  await page.getByRole('button', { name: 'Back' }).click()
  await search.fill('submarine pizza')
  await expect(page.getByRole('link', { name: 'Search add-ons' })).toBeVisible()
  await search.fill('units')
  await page.getByRole('link', { name: /^Preferences/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Preferences' })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(search).toHaveValue('units')
  await search.fill('mmsi')
  await expect(page.getByRole('link', { name: /^MMSI\s*Boat/ })).toBeVisible()
  await search.press('Enter')
  await expect(page.getByLabel('MMSI')).toBeInViewport()
})

test('says when it couldn’t search every setting', async ({ page }) => {
  await page.route('**/skServer/settings', (route) => route.fulfill({ status: 500, body: 'No' }))
  await page.goto('#/settings?q=compress')
  await expect(page.getByText('Couldn’t search every setting')).toBeVisible()
  await page.getByLabel('Search settings').fill('log')
  await expect(page.getByRole('link', { name: /^Server log/ })).toBeVisible()
  await expect(page.getByText('Couldn’t search every setting')).toBeVisible()
  await page.getByLabel('Search settings').fill('compress')
  await page.unroute('**/skServer/settings')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('link', { name: /^Compress live data/ })).toBeVisible()
  await page.getByLabel('Search settings').fill('-')
  await expect(page.getByRole('heading', { name: 'People and devices' })).toBeVisible()
})

test('records more detail in the server log', async ({ page }) => {
  await page.goto('#/settings/server/log')
  await page.getByRole('link', { name: /^Record more detail/ }).click()
  await page.getByLabel('Search').fill('api:course')
  await page.getByRole('switch', { name: 'signalk-server:api:course' }).click()
  await expect(page.getByRole('switch', { name: 'signalk-server:api:course' })).toBeChecked()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByText('For 1 part of Signal K')).toBeVisible()
  await page.getByRole('link', { name: /^Record more detail/ }).click()
  await page.getByLabel('Search').fill('api:course')
  await page.getByRole('switch', { name: 'signalk-server:api:course' }).click()
  await expect(page.getByRole('switch', { name: 'signalk-server:api:course' })).not.toBeChecked()
})

test('backs up and restores', async ({ page }) => {
  await page.goto('#/settings/server/backups')
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download a backup' }).click()
  const backup = await download
  expect(backup.suggestedFilename()).toMatch(/^signalk-.*\.backup$/)
  const file = test.info().outputPath(backup.suggestedFilename())
  await backup.saveAs(file)

  await page.getByLabel('Backup file').setInputFiles(file)
  await expect(page.getByText('Choose what to bring back:')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /The boat’s details/ })).toBeChecked()
  for (const box of await page.getByRole('checkbox').all()) {
    const name = await box.evaluate((el) => el.closest('label')?.textContent ?? '')
    if (!name.includes('The boat’s details')) await box.click()
  }
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Restored. Restart Signal K to use it.')).toBeVisible()
})

test('puts sources in order', async ({ page }) => {
  // The test server has one source for everything, so two are made up.
  await page.route('**/skServer/reconciledGroups', (route) =>
    route.fulfill({
      json: [
        {
          id: 'gps1+gps2',
          matchedSavedId: null,
          sources: ['gps1.GP', 'gps2.GP'],
          paths: ['navigation.position', 'navigation.speedOverGround']
        }
      ]
    })
  )
  let sent: unknown
  await page.route('**/skServer/priorities', (route) => {
    if (route.request().method() !== 'PUT') return route.fallback()
    sent = route.request().postDataJSON()
    return route.fulfill({ json: { result: 'ok' } })
  })
  await page.goto('#/settings')
  await page.getByRole('link', { name: /^Source priority/ }).click()
  const group = page.getByRole('region', { name: 'Position and Speed over ground' })
  await group.getByRole('button', { name: 'Move gps2.GP up' }).click()
  await page.getByLabel('Wait before switching (seconds)').fill('30')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  expect(sent).toEqual({
    groups: [{ id: 'gps1+gps2', sources: ['gps2.GP', 'gps1.GP'] }],
    overrides: {},
    defaults: { fallbackMs: 30_000 }
  })
})

test('saves data timeouts', async ({ page }) => {
  await page.goto('#/settings/timeouts')
  await page.getByRole('switch', { name: 'Clear values that stop arriving' }).click()
  await page.getByLabel('Timeout (seconds)').fill('45')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. Restart Signal K to use them.')).toBeVisible()
  const settings = await (await page.request.get('/skServer/settings')).json()
  expect(settings.staleness).toMatchObject({ enforceDataTimeouts: true, defaultTimeout: 45 })
})

test('adds a connection, changes it, turns it off and removes it', async ({ page }) => {
  await page.goto('#/settings')
  await page.getByRole('link', { name: /^Connections/ }).click()
  await page.getByRole('link', { name: 'Add connection' }).click()
  await page.getByLabel('Name').fill('plotter')
  await page.getByRole('combobox', { name: 'Type' }).click()
  await page.getByRole('option', { name: 'NMEA 0183' }).click()
  await page.getByRole('combobox', { name: 'Connects through' }).click()
  await page.getByRole('option', { name: 'TCP, from another device' }).click()
  await expect(page.getByLabel('Network port')).toHaveValue('10110')
  await page.getByLabel('Address').fill('127.0.0.1')
  await page.getByRole('button', { name: 'Add connection' }).click()
  await expect(page).toHaveURL(/#\/settings\/connections\/plotter$/)

  const read = async () =>
    ((await (await page.request.get('/skServer/providers')).json()) as { id: string; enabled?: boolean }[]).find(
      (c) => c.id === 'plotter'
    )
  expect(await read()).toMatchObject({
    type: 'NMEA0183',
    enabled: true,
    options: { type: 'tcp', host: '127.0.0.1', port: 10110 }
  })

  await page.getByLabel('Network port').fill('10199')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  expect(await read()).toMatchObject({ options: { port: 10199 } })

  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('switch', { name: 'plotter on' }).click()
  await expect.poll(async () => (await read())?.enabled).toBe(false)
  await expect(page.getByRole('link', { name: /^plotter\s*Off/ })).toBeVisible()

  await page.getByRole('link', { name: /^plotter/ }).click()
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Remove connection' }).click()
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page).toHaveURL(/#\/settings\/connections$/)
  expect(await read()).toBeUndefined()
})

test('chooses which add-on answers for history, and says when the chosen one is away', async ({ page }) => {
  const chosen: string[] = []
  await page.route('**/signalk/v2/api/history/_providers/_default/*', async (route) => {
    chosen.push(route.request().url().split('/').pop()!)
    await route.fulfill({ json: { state: 'COMPLETED' } })
  })
  let configuredId = 'udp-nmea-sender'
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    const data = { ids: ['one', 'two'], defaultId: 'two', configuredId, configuredAvailable: false }
    socket.send(JSON.stringify({ type: 'HISTORYPROVIDERS', data }))
  })
  await page.goto('#/settings')
  await page.getByRole('link', { name: /^History/ }).click()
  await expect(page.getByText(/isn’t running, so two is answering for now/)).toBeVisible()
  await page.getByRole('link', { name: /^Notifications, \d waiting/ }).click()
  await page.getByRole('link', { name: /isn’t keeping history/ }).click()

  // One that was uninstalled can't be turned back on, so nothing waits on it.
  configuredId = 'gone'
  await page.reload()
  await expect(page.getByText('The add-on chosen to answer isn’t installed, so two is answering for now')).toBeVisible()
  await expect(page.getByRole('link', { name: /isn’t keeping history/ })).toBeHidden()

  await page.getByRole('combobox', { name: 'Answered by' }).click()
  await page.getByRole('option').first().click()
  await expect(page.getByText('Saved')).toBeVisible()
  expect(chosen).toEqual(['one'])
})

test('leaves History out on a Signal K too old to say what keeps it', async ({ page }) => {
  await page.route('**/signalk', (route) =>
    route.fulfill({ json: { server: { id: 'signalk-server-node', version: '2.30.0' } } })
  )
  await page.goto('#/settings')
  await expect(page.getByRole('link', { name: /^Data timeouts/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^History/ })).toBeHidden()
  await page.goto('#/settings/history')
  await expect(page.getByText('Needs a newer Signal K')).toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})
