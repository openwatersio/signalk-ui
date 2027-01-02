import { expect, test, type Page } from '../fixtures'
import { SERVER_URL } from '../ports'

/** Says on every page that something waits for a restart. */
const restartBar = (page: Page) => page.getByRole('status').filter({ hasText: /^Restart Signal K to finish/ })
/** Leaves once what was changed is saved, which is the sign that it worked. */
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save' })

test('saves the boat, and keeps what was left empty empty', async ({ page }) => {
  await page.goto('#/settings/server')
  await page.getByRole('link', { name: /^Boat/ }).click()
  await page.getByLabel('Name').fill('Wren')
  await page.getByLabel('Length overall (m)').fill('11.6')
  await page.getByLabel('Draft (m)').fill('')
  await page.getByLabel('MMSI').fill('12345')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Use nine digits')).toBeVisible()

  await page.getByLabel('MMSI').fill('366123456')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(saveButton(page)).toHaveCount(0)
  // Nothing pops up to say so.
  // Counted once, since a message leaves by itself before a retry would give up.
  await page.waitForTimeout(500)
  expect(await page.locator('[data-message]').count()).toBe(0)
  await page.reload()
  await expect(page.getByLabel('Name')).toHaveValue('Wren')
  await expect(page.getByLabel('Length overall (m)')).toHaveValue('11.6')
  await expect(page.getByLabel('Draft (m)')).toHaveValue('')
  await expect(page.getByLabel('MMSI')).toHaveValue('366123456')
  const vessel = await (await page.request.get('/skServer/vessel')).json()
  expect(vessel).toMatchObject({ name: 'Wren', mmsi: '366123456', length: 11.6 })
  expect(vessel.draft).toBeUndefined()
  // Nobody chose a menu, so none of its choices was saved.
  await expect(page.getByRole('combobox', { name: 'Ship type' })).toContainText('Not set')
  await expect(page.getByRole('combobox', { name: 'Hull' })).toContainText('Not set')
  expect(vessel.aisShipType).toBeUndefined()
  expect(vessel.hullType).toBeUndefined()
  // Home is headed by the boat's name.
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(page.getByRole('heading', { name: 'Wren' })).toBeVisible()
})

test('places a GPS antenna', async ({ page }) => {
  await page.goto('#/settings/server')
  await page.getByRole('link', { name: /^GPS antennas/ }).click()
  await page.getByRole('button', { name: /^Add/ }).click()
  await page.getByRole('combobox', { name: 'Source' }).click()
  await page.getByRole('option').first().click()
  await page.getByLabel('From the bow (m)').fill('3.5')
  await page.getByRole('combobox', { name: 'Side' }).click()
  await page.getByRole('option', { name: 'Port' }).click()
  await page.getByLabel('From the centerline (m)').fill('0.4')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(saveButton(page)).toHaveCount(0)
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
  await expect(saveButton(page)).toHaveCount(0)
  const users = await (await page.request.get('/skServer/security/users')).json()
  expect(users).toContainEqual(expect.objectContaining({ userId: 'deckhand', type: 'readonly' }))

  // Only the password, which never comes back from the server.
  await page.getByLabel('New password').fill('knot')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  await expect(page.getByLabel('New password')).toHaveValue('')

  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Remove user' }).click()
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page).toHaveURL(/#\/settings\/users$/)
  await expect(page.getByRole('link', { name: /^deckhand/ })).toHaveCount(0)

  await page.getByRole('link', { name: /^admin \(you\)/ }).click()
  await expect(page.getByText('This is you.')).toBeVisible()
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Remove user' })).toBeDisabled()
})

test.describe('access requests', () => {
  /** Starts the ID of everyone and everything that asks here, so only they are cleaned up. */
  const ASKING = 'asking-'

  // Others count what is waiting on the same server, and none should be left with access.
  test.afterEach(async ({ page }) => {
    const security = '/skServer/security'
    const idsOf = async (what: string, key: string): Promise<string[]> => {
      const all: Record<string, string>[] = await (await page.request.get(`${security}/${what}`)).json()
      return all.map((one) => String(one[key])).filter((id) => id.startsWith(ASKING))
    }
    for (const id of await idsOf('access/requests', 'accessIdentifier'))
      await page.request.put(`${security}/access/requests/${id}/denied`, { data: {} })
    for (const id of await idsOf('devices', 'clientId')) await page.request.delete(`${security}/devices/${id}`)
    for (const id of await idsOf('users', 'userId')) await page.request.delete(`${security}/users/${id}`)
  })

  test('approves a device that asks, from Notifications', async ({ page, playwright }) => {
    // A device asks without being signed in.
    const device = await playwright.request.newContext({ baseURL: SERVER_URL })
    const clientId = `${ASKING}${Date.now()}`
    const asked = await device.post('/signalk/v1/access/requests', {
      data: { clientId, description: 'Helm display' }
    })
    expect(asked.status()).toBe(202)

    await page.goto('#/settings/server')
    await page.getByRole('link', { name: /^Notifications, \d+ waiting/ }).click()
    const card = page.getByRole('group', { name: 'Helm display wants access' })
    await card.getByRole('combobox', { name: 'Permission' }).click()
    await page.getByRole('option', { name: 'Read and write' }).click()
    await card.getByRole('button', { name: 'Approve' }).click()
    await expect(card).toHaveCount(0)

    await page.goto('#/settings/server')
    await page.getByRole('link', { name: /^Devices/ }).click()
    await expect(page.getByRole('link', { name: /^Helm display\s*Read and write · Never expires/ })).toBeVisible()
    await device.dispose()
  })

  test('gives a device admin when it asked for less, and denies another', async ({ page, playwright }) => {
    const device = await playwright.request.newContext({ baseURL: SERVER_URL })
    const id = Date.now()
    for (const description of ['Bridge tablet', 'Unknown phone']) {
      const asked = await device.post('/signalk/v1/access/requests', {
        data: { clientId: `${ASKING}${description.replace(' ', '-')}-${id}`, description, permissions: 'readwrite' }
      })
      expect(asked.status()).toBe(202)
    }

    await page.goto('#/notifications')
    const card = page.getByRole('group', { name: 'Bridge tablet wants access' })
    await expect(card.getByText(/^Asked for read and write/)).toBeVisible()
    const permission = card.getByRole('combobox', { name: 'Permission' })
    await expect(permission).toContainText('Read and write')
    await permission.click()
    await page.getByRole('option', { name: 'Admin' }).click()
    await expect(card.getByText(/^Can change everything/)).toBeVisible()
    await card.getByRole('combobox', { name: 'Expiration' }).click()
    await page.getByRole('option', { name: 'Expires after a week' }).click()
    await card.getByRole('button', { name: 'Approve' }).click()
    await expect(card).toHaveCount(0)
    const phone = page.getByRole('group', { name: 'Unknown phone wants access' })
    await phone.getByRole('button', { name: 'Deny' }).click()
    await expect(phone).toHaveCount(0)

    await page.goto('#/settings/devices')
    await expect(page.getByRole('link', { name: /^Bridge tablet\s*Admin · Expires / })).toBeVisible()
    await expect(page.getByRole('link', { name: /^Unknown phone/ })).toHaveCount(0)
    await device.dispose()
  })

  test('gives an account to a person who asks', async ({ page, playwright }) => {
    const visitor = await playwright.request.newContext({ baseURL: SERVER_URL })
    const userId = `${ASKING}${Date.now()}`
    const asked = await visitor.post('/signalk/v1/access/requests', { data: { userId, password: 'a-password' } })
    expect(asked.status()).toBe(202)

    await page.goto('#/notifications')
    const card = page.getByRole('group', { name: `${userId} wants an account` })
    // An account doesn't expire, so there is nothing to choose.
    await expect(card.getByRole('combobox')).toHaveCount(1)
    await card.getByRole('button', { name: 'Approve' }).click()
    await expect(card).toHaveCount(0)
    await page.goto('#/settings/users')
    await expect(page.getByRole('link', { name: new RegExp(`^${userId}\\s*Read only`) })).toBeVisible()
    await visitor.dispose()
  })

  test('approves neither of two that ask under one name', async ({ page, playwright }) => {
    const stranger = await playwright.request.newContext({ baseURL: SERVER_URL })
    const name = `${ASKING}${Date.now()}`
    for (const data of [
      { clientId: name, description: 'Spare tablet' },
      { userId: name, password: 'a-password' }
    ])
      expect((await stranger.post('/signalk/v1/access/requests', { data })).status()).toBe(202)

    await page.goto('#/notifications')
    const person = page.getByRole('group', { name: `${name} wants an account` })
    const device = page.getByRole('group', { name: 'Spare tablet wants access' })
    await person.getByRole('button', { name: 'Approve' }).click()
    await expect(page.getByText('Another request uses the same name. Deny both, and they can ask again.')).toBeVisible()
    await expect(person).toBeVisible()
    await expect(device).toBeVisible()
    // Signal K denies the first of them, whichever was meant, so both are denied together.
    await person.getByRole('button', { name: 'Deny' }).click()
    await expect(person).toHaveCount(0)
    await expect(device).toHaveCount(0)
    const devices = await (await page.request.get('/skServer/security/devices')).json()
    expect(devices.filter((d: { clientId: string }) => d.clientId === name)).toEqual([])
    await stranger.dispose()
  })

  test('denies one whose namesake has already gone', async ({ page, playwright }) => {
    const device = await playwright.request.newContext({ baseURL: SERVER_URL })
    const clientId = `${ASKING}${Date.now()}`
    await device.post('/signalk/v1/access/requests', { data: { clientId, description: 'Lone tablet' } })
    await page.route('**/skServer/security/access/requests', async (route) => {
      const all = await (await route.fetch()).json()
      const gone = { requestId: 'gone', accessIdentifier: clientId, accessDescription: 'Gone tablet' }
      await route.fulfill({ json: [...all, gone] })
    })
    await page.goto('#/notifications')
    const card = page.getByRole('group', { name: 'Lone tablet wants access' })
    await expect(page.getByRole('group', { name: 'Gone tablet wants access' })).toBeVisible()
    await card.getByRole('button', { name: 'Deny' }).click()
    await expect(card).toHaveCount(0)
    await expect(page.getByText('Couldn’t answer it')).toHaveCount(0)
    await device.dispose()
  })

  test('denies one that the page doesn’t show, along with its namesake', async ({ page, playwright }) => {
    const stranger = await playwright.request.newContext({ baseURL: SERVER_URL })
    const name = `${ASKING}${Date.now()}`
    await stranger.post('/signalk/v1/access/requests', { data: { userId: name, password: 'one-password' } })
    // Whatever the server says of the second never reaches the page.
    await page.routeWebSocket(/serverevents/, () => {})
    await page.goto('#/notifications')
    const card = page.getByRole('group', { name: `${name} wants an account` })
    await expect(card).toHaveCount(1)
    await stranger.post('/signalk/v1/access/requests', { data: { userId: name, password: 'another-password' } })
    await card.getByRole('button', { name: 'Deny' }).click()
    await expect(card).toHaveCount(0)
    const left = await (await page.request.get('/skServer/security/access/requests')).json()
    expect(left.filter((r: { accessIdentifier: string }) => r.accessIdentifier === name)).toEqual([])
    await stranger.dispose()
  })

  test('denies every one on the page with the name when the list can’t be read', async ({ page, playwright }) => {
    const stranger = await playwright.request.newContext({ baseURL: SERVER_URL })
    const name = `${ASKING}${Date.now()}`
    for (const password of ['one-password', 'another-password'])
      await stranger.post('/signalk/v1/access/requests', { data: { userId: name, password } })
    await page.goto('#/notifications')
    const cards = page.getByRole('group', { name: `${name} wants an account` })
    await expect(cards).toHaveCount(2)
    await page.route('**/skServer/security/access/requests', (route) => route.abort())
    await cards.first().getByRole('button', { name: 'Deny' }).click()
    await expect(cards).toHaveCount(0)
    const left = await (await page.request.get('/skServer/security/access/requests')).json()
    expect(left.filter((r: { accessIdentifier: string }) => r.accessIdentifier === name)).toEqual([])
    await stranger.dispose()
  })

  test('approves nothing when the request on the page is gone', async ({ page, playwright }) => {
    const device = await playwright.request.newContext({ baseURL: SERVER_URL })
    const clientId = `${ASKING}${Date.now()}`
    const asked = await device.post('/signalk/v1/access/requests', { data: { clientId, description: 'Old tablet' } })
    const { requestId } = await asked.json()
    await page.goto('#/notifications')
    const card = page.getByRole('group', { name: 'Old tablet wants access' })
    await expect(card).toBeVisible()
    // Signal K drops one after an hour without saying so.
    // Another can have the name by then, and the ID can be another's.
    const others = [
      { requestId: 'new', accessIdentifier: clientId, accessDescription: 'New tablet' },
      { requestId, accessIdentifier: 'someone-else', accessDescription: 'Someone else' }
    ]
    await page.route('**/skServer/security/access/requests', (route) => route.fulfill({ json: others }))
    await card.getByRole('button', { name: 'Approve' }).click()
    await expect(page.getByText('It has ended, or was answered somewhere else.')).toBeVisible()
    await expect(card).toHaveCount(0)
    const devices = await (await page.request.get('/skServer/security/devices')).json()
    expect(devices.filter((d: { clientId: string }) => d.clientId === clientId)).toEqual([])
    await device.dispose()
  })

  test('asks when a device’s access ends, even one that also names a person', async ({ page, playwright }) => {
    const device = await playwright.request.newContext({ baseURL: SERVER_URL })
    const clientId = `${ASKING}${Date.now()}`
    const data = { clientId, userId: 'anna', password: 'a-password', description: 'Two-faced tablet' }
    expect((await device.post('/signalk/v1/access/requests', { data })).status()).toBe(202)
    await page.goto('#/notifications')
    const card = page.getByRole('group', { name: 'Two-faced tablet wants access' })
    await card.getByRole('combobox', { name: 'Expiration' }).click()
    await page.getByRole('option', { name: 'Expires after a week' }).click()
    await card.getByRole('button', { name: 'Approve' }).click()
    await expect(card).toHaveCount(0)
    await page.goto('#/settings/devices')
    await expect(page.getByRole('link', { name: /^Two-faced tablet\s*Read only · Expires / })).toBeVisible()
    await device.dispose()
  })

  test('lists a device whose description isn’t words', async ({ page, playwright }) => {
    const device = await playwright.request.newContext({ baseURL: SERVER_URL })
    const clientId = `${ASKING}${Date.now()}`
    await device.post('/signalk/v1/access/requests', { data: { clientId, description: 'Tablet' } })
    const approved = await page.request.put(`/skServer/security/access/requests/${clientId}/approved`, {
      data: { permissions: 'readonly', expiration: 'NEVER' }
    })
    expect(approved.ok()).toBe(true)
    // Signal K 2.38.2 keeps a number a device asked with. Given here, so that a server that refuses one passes too.
    await page.route('**/skServer/security/devices', async (route) => {
      const all: { clientId: string }[] = await (await route.fetch()).json()
      await route.fulfill({ json: all.map((d) => (d.clientId === clientId ? { ...d, description: 7 } : d)) })
    })

    await page.goto('#/settings/devices')
    await page.getByRole('link', { name: new RegExp(`^${clientId}`) }).click()
    await expect(page.getByRole('heading', { level: 1, name: clientId })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('')
    await page.unroute('**/skServer/security/devices')
    await page.getByRole('textbox', { name: 'Name' }).fill('Helm display')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Helm display' })).toBeVisible()
    await device.dispose()
  })

  test('says when access requests can’t be loaded', async ({ page }) => {
    await page.route('**/skServer/security/access/requests', (route) => route.fulfill({ status: 500, body: 'Broken' }))
    await page.goto('#/notifications')
    // It never says all is well, not even while it is still trying.
    await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible()
    await expect(page.getByText('Nothing needs your attention')).toHaveCount(0)
    await expect(page.getByText('Couldn’t load access requests')).toBeVisible()
    await expect(page.getByText('Nothing needs your attention')).toHaveCount(0)
    await expect(page.getByRole('link', { name: /^Notifications, \d+ waiting/ })).toBeVisible()
    await page.unroute('**/skServer/security/access/requests')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByText('Couldn’t load access requests')).toHaveCount(0)
  })
})

test('saves network settings, which then wait for a restart', async ({ page }) => {
  await page.goto('#/settings/server')
  const before = await (await page.request.get('/skServer/settings')).json()
  await page.getByRole('link', { name: /^Network/ }).click()
  await page.getByRole('switch', { name: 'Compress live data' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(restartBar(page)).toBeVisible()
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  const read = async (): Promise<unknown> => (await page.request.get('/skServer/settings')).json()
  // Nothing on another page changes.
  expect(await read()).toEqual({ ...before, options: { ...before.options, wsCompression: true } })
  // Every page says so until then, also after a reload.
  await page.goto('#/data')
  await page.reload()
  await expect(restartBar(page)).toContainText('Network settings')
  await restartBar(page).getByRole('button', { name: 'Restart' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(restartBar(page)).toBeVisible()
  await page.goto('#/settings/network')
  await page.getByRole('switch', { name: 'Compress live data' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect.poll(read).toEqual(before)
})

test('leads to Signal K’s version from Notifications and search, and back', async ({ page }) => {
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ json: { ...(await response.json()), serverUpdate: '99.0.0', canUpdateServer: true } })
  })
  const row = page.locator('main div:focus')
  await page.goto('#/')
  await page.getByRole('link', { name: /^Notifications, \d+ waiting/ }).click()
  await page.getByRole('link', { name: /^Signal K has an update/ }).click()
  await expect(row).toContainText('Version 99.0.0 is available')
  await expect(row.getByRole('button', { name: 'Update' })).toBeInViewport()

  await page.getByLabel('Search settings').fill('signal k version')
  await page.getByRole('link', { name: /^Signal K version/ }).click()
  await expect(row).toContainText(/Signal K \d/)
  await page.goBack()
  await expect(page.getByLabel('Search settings')).toHaveValue('signal k version')
})

test('asks before turning off a feature this UI needs', async ({ page }) => {
  const sent: unknown[] = []
  await page.route('**/skServer/settings', (route) => {
    if (route.request().method() !== 'PUT') return route.fallback()
    sent.push(route.request().postDataJSON())
    return route.fulfill({ json: 'ok' })
  })
  await page.goto('#/settings/features')
  await page.getByRole('switch', { name: 'Plugins', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Disable Plugins?' })
  await expect(dialog).toContainText('/admin/')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(sent).toEqual([])
  await page.getByRole('switch', { name: 'Plugins', exact: true }).click()

  // One it doesn't need saves without asking.
  await page.getByRole('switch', { name: 'Playground' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(restartBar(page)).toBeVisible()
  expect(sent).toEqual([{ options: {}, interfaces: expect.objectContaining({ playground: false, plugins: true }) }])

  await page.getByRole('switch', { name: 'Web apps' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Disable' }).click()
  await expect.poll(() => sent.length).toBe(2)
  expect(sent[1]).toMatchObject({ interfaces: { webapps: false } })
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  // What was "saved" never reached the server, so the form still has it to save.
  await page.getByRole('button', { name: 'Cancel' }).click()
})

test('sets how data logs are kept', async ({ page }) => {
  await page.goto('#/settings/data-logs')
  const deleting = page.getByRole('switch', { name: 'Delete old data logs' })
  await expect(page.getByLabel('Files to keep')).toHaveValue('24')
  await deleting.click()
  await expect(page.getByLabel('Files to keep')).toBeHidden()
  await deleting.click()
  await expect(page.getByLabel('Files to keep')).toHaveValue('24')
  await page.getByLabel('Files to keep').fill('12')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(restartBar(page)).toBeVisible()
  const settings = await (await page.request.get('/skServer/settings')).json()
  expect(settings).toMatchObject({ keepMostRecentLogsOnly: true, logCountToKeep: 12 })
})

test('stops logging each request, from the server log', async ({ page }) => {
  await page.goto('#/settings/server-log')
  const logging = page.getByRole('switch', { name: 'Log each request' })
  const read = async () =>
    (await (await page.request.get('/skServer/settings')).json()).options.accessLogging as boolean
  await expect(logging).toBeChecked()
  await logging.click()
  await expect(restartBar(page)).toBeVisible()
  await expect(logging).not.toBeChecked()
  expect(await read()).toBe(false)
  await logging.click()
  await expect.poll(read).toBe(true)
})

test('says that a restart is needed when someone leaves before the save has answered', async ({ page }) => {
  let answer = () => {}
  const isLeft = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/skServer/settings', async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback()
    await isLeft
    return route.fulfill({ json: 'Settings changed' })
  })
  await page.goto('#/settings/network')
  await page.getByRole('switch', { name: 'Compress live data' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('link', { name: 'Data', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Data', level: 1 })).toBeVisible()
  await expect(restartBar(page)).toHaveCount(0)
  answer()
  await expect(restartBar(page)).toContainText('Network settings')
})

test('says that other sites wait for a restart, and other security settings don’t', async ({ page }) => {
  let saved = {}
  await page.route('**/skServer/security/config', async (route) => {
    if (route.request().method() !== 'PUT')
      return route.fulfill({ json: { ...(await (await route.fetch()).json()), ...saved } })
    saved = route.request().postDataJSON()
    return route.fulfill({ json: 'saved' })
  })
  await page.goto('#/settings/security')
  await page.getByRole('switch', { name: 'Allow people to request accounts' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(saveButton(page)).toHaveCount(0)
  await expect(restartBar(page)).toHaveCount(0)

  await page.getByLabel('Allowed websites').fill('https://example.com')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(restartBar(page)).toContainText('Security')
})

test('lets only apps set the course, right away', async ({ page }) => {
  await page.goto('#/settings?q=chart+plotter')
  await page.getByRole('link', { name: /^Ignore courses from instruments\s*Source priority/ }).click()
  await expect(page.locator('main div:focus')).toContainText('Ignore courses from instruments')
  const only = page.getByRole('switch', { name: 'Ignore courses from instruments' })
  const read = async () =>
    (await (await page.request.get('/signalk/v2/api/vessels/self/navigation/course/_config')).json()) as unknown
  await only.click()
  const dialog = page.getByRole('alertdialog', { name: 'Ignore courses from instruments?' })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(only).not.toBeChecked()
  expect(await read()).toEqual({ apiOnly: false })
  await only.click()
  await dialog.getByRole('button', { name: 'Ignore courses' }).click()
  await expect(only).toBeChecked()
  expect(await read()).toEqual({ apiOnly: true })
  await only.click()
  await expect(only).not.toBeChecked()
  expect(await read()).toEqual({ apiOnly: false })
})

test('finds a setting from the Settings page, and goes to it', async ({ page }) => {
  await page.goto('#/settings')
  const search = page.getByLabel('Search settings')
  await search.fill('app data storage')
  await page.getByRole('link', { name: /^App data storage\s*Server features · Plugins and apps/ }).click()
  await expect(page.getByRole('switch', { name: 'App data storage' })).toBeInViewport()
  await expect(page.locator('main div:focus')).toContainText('App data storage')
  await expect(page.getByLabel('Search these settings')).toHaveCount(0)

  await page.getByRole('button', { name: 'Back' }).click()
  await expect(search).toHaveValue('app data storage')
  // Everything is loaded by now, so the page opens with its form in place.
  await search.fill('playground')
  await page.getByRole('link', { name: /^Playground/ }).click()
  await expect(page.getByRole('switch', { name: 'Playground' })).toBeInViewport()

  // Coming back to the page returns to where it was left, not to the setting.
  await page.locator('main').evaluate((main) => main.scrollTo(0, 0))
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Server features' })).toBeHidden()
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Server features' })).toBeInViewport()
  await expect(page.getByRole('switch', { name: 'Playground' })).not.toBeInViewport()
  await page.getByRole('button', { name: 'Back' }).click()
  await search.fill('submarine pizza')
  await expect(page.getByRole('link', { name: 'Search all plugins' })).toHaveAttribute(
    'href',
    '#/plugins/add?q=submarine%20pizza'
  )
  await search.fill('units')
  await page.getByRole('link', { name: /^Preferred units/ }).click()
  await expect(page.getByRole('combobox', { name: 'Preferred units' })).toBeInViewport()
  await expect(page.locator('main div:focus')).toContainText('Preferred units')
  await expect(search).toHaveValue('')
  // The first page has no Back of its own.
  await page.goBack()
  await expect(search).toHaveValue('units')
  await search.fill('mmsi')
  await expect(page.getByRole('link', { name: /^MMSI\s*Boat/ })).toBeVisible()
  await search.press('Enter')
  await expect(page.getByLabel('MMSI')).toBeInViewport()
})

test('lists the plugins last on the boat’s page, over Restart, and each opens its own page', async ({ page }) => {
  await page.goto('#/settings/server')
  const group = page.locator('section', { has: page.getByRole('heading', { name: 'Plugins', exact: true }) })
  const row = group.getByRole('link', { name: /^Course Provider/ })
  await expect(row).toHaveAttribute('href', '#/plugins/%40signalk%2Fcourse-provider')
  // One that isn't enabled says so, as it does in Plugins.
  await expect(group.getByRole('link', { name: /^Set System Time/ })).toContainText('Disabled')
  const main = page.locator('main')
  const order = await main.evaluate((el) => (el as HTMLElement).innerText)
  expect(order.indexOf('Server features')).toBeLessThan(order.indexOf('Course Provider'))
  expect(order.lastIndexOf('Restart Signal K')).toBeGreaterThan(order.indexOf('Set System Time'))
  await row.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Course Provider' })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(row).toBeVisible()
})

test('finds a plugin’s setting, and goes to it on the plugin’s page', async ({ page }) => {
  await page.goto('#/settings/server')
  const search = page.getByLabel('Search settings')
  await search.fill('enable sound')
  await page.getByRole('link', { name: /^Enable sound\s*Course Provider · Notifications/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Course Provider' })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Enable sound' })).toBeInViewport()
  await expect(page.locator('main div:focus')).toContainText('Enable sound')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(search).toHaveValue('enable sound')
  // By its name, and by what the server calls it.
  await search.fill('course provider')
  await expect(page.getByRole('link', { name: /^Course Provider/ })).toHaveCount(1)
  await search.fill('course data provider built-in')
  await search.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Course Provider' })).toBeVisible()
})

test('says when it couldn’t search the plugins’ settings', async ({ page }) => {
  await page.route('**/skServer/plugins', (route) => route.fulfill({ status: 500, body: 'No' }))
  await page.goto('#/settings/server?q=enable%20sound')
  await expect(page.getByText('Couldn’t search every setting')).toBeVisible()
  await page.unroute('**/skServer/plugins')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('link', { name: /^Enable sound/ })).toBeVisible()
  await expect(page.getByText('Couldn’t search every setting')).toHaveCount(0)
})

test('searches without the plugins while they are disabled as a server feature', async ({ page }) => {
  await page.route('**/skServer/settings', async (route) => {
    const response = await route.fetch()
    const settings = await response.json()
    await route.fulfill({ response, json: { ...settings, interfaces: { ...settings.interfaces, plugins: false } } })
  })
  // The plugins it listed before they were disabled are still kept, and aren't shown.
  await page.goto('#/plugins')
  await expect(page.getByRole('link', { name: /^Course Provider/ })).toBeVisible()
  await page.route('**/skServer/plugins', (route) => route.fulfill({ status: 404, body: 'Not found' }))
  // Without loading the page again, which would forget them.
  await page.evaluate(() => (location.hash = '#/settings/server?q=submarine%20pizza'))
  await expect(page.getByText('No settings match “submarine pizza”')).toBeVisible()
  await expect(page.getByText('Couldn’t search every setting')).toHaveCount(0)
  await page.getByLabel('Search settings').fill('')
  await expect(page.getByRole('link', { name: /^Server features/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Plugins', exact: true })).toHaveCount(0)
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
  await expect(page.getByRole('combobox', { name: 'Colors' })).toBeVisible()
})

test('records more detail in the server log', async ({ page }) => {
  await page.goto('#/settings/server-log')
  await page.getByRole('link', { name: /^Debug logging/ }).click()
  await page.getByLabel('Search').fill('api:course')
  await page.getByRole('switch', { name: 'signalk-server:api:course' }).click()
  await expect(page.getByRole('switch', { name: 'signalk-server:api:course' })).toBeChecked()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByText('For 1 part of Signal K')).toBeVisible()
  await page.getByRole('link', { name: /^Debug logging/ }).click()
  await page.getByLabel('Search').fill('api:course')
  await page.getByRole('switch', { name: 'signalk-server:api:course' }).click()
  await expect(page.getByRole('switch', { name: 'signalk-server:api:course' })).not.toBeChecked()
})

for (const [order, said] of [
  ['before', ['error', 'Complete']],
  ['after', ['Complete', 'error']]
] as const) {
  test(`keeps the error of a restore that failed ${order} Signal K said it was done`, async ({ page }) => {
    // Signal K's answers and what it says of the restore are made up, so nothing is restored.
    let stream: { send: (message: string) => void } | undefined
    await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
      const server = socket.connectToServer()
      server.onMessage((message) => socket.send(message))
      stream = socket
    })
    const say = (state: string, message: string) =>
      stream!.send(JSON.stringify({ type: 'RESTORESTATUS', from: 'signalk-server', data: { state, message } }))
    await page.route('**/skServer/validateBackup', (route) => route.fulfill({ body: '["settings.json"]' }))
    await page.route('**/skServer/restore', (route) => route.fulfill({ status: 202 }))

    await page.goto('#/settings/backups')
    const backup = { name: 'a.backup', mimeType: 'application/zip', buffer: Buffer.from('') }
    await page.getByLabel('Backup file').setInputFiles(backup)
    await page.getByRole('button', { name: 'Restore' }).click()
    await expect(page.getByText('Starting')).toBeVisible()
    say('Copying Files', 'Copying settings.json')
    say('Installing Plugins', '')
    for (const state of said) say(state, state === 'error' ? 'ENOSPC: no space left on device' : 'Please restart')
    await expect(page.getByText('Couldn’t restore it: ENOSPC: no space left on device')).toBeVisible()
    await expect(page.getByText('Restored. Restart Signal K to use it.')).toHaveCount(0)
    await expect(restartBar(page)).toHaveCount(0)

    // Trying again starts over, and one that works says so.
    await page.getByRole('button', { name: 'Restore' }).click()
    await expect(page.getByText('ENOSPC: no space left on device')).toHaveCount(0)
    say('Copying Files', 'Copying settings.json')
    say('Installing Plugins', '')
    say('Complete', 'Please restart')
    await expect(page.getByText('Restored. Restart Signal K to use it.')).toBeVisible()
    await expect(restartBar(page)).toContainText('Restored backup')

    // One that fails after that, without a word of why, leaves the restart that the one before asked for.
    await page.getByLabel('Backup file').setInputFiles(backup)
    await page.getByRole('button', { name: 'Restore' }).click()
    say('Copying Files', 'Copying settings.json')
    say('Installing Plugins', '')
    for (const state of said) stream!.send(JSON.stringify({ type: 'RESTORESTATUS', data: { state } }))
    await expect(page.getByText('Couldn’t restore it', { exact: true })).toBeVisible()
    await expect(restartBar(page)).toContainText('Restored backup')
  })
}

test('keeps the restart a restore asked for when Signal K refuses the next one', async ({ page }) => {
  let stream: { send: (message: string) => void } | undefined
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    const server = socket.connectToServer()
    server.onMessage((message) => socket.send(message))
    stream = socket
  })
  const say = (state: string, message: string) =>
    stream!.send(JSON.stringify({ type: 'RESTORESTATUS', from: 'signalk-server', data: { state, message } }))
  let isRefused = false
  await page.route('**/skServer/validateBackup', (route) => route.fulfill({ body: '["settings.json"]' }))
  await page.route('**/skServer/restore', (route) =>
    route.fulfill(isRefused ? { status: 400, body: 'restore file does not exist' } : { status: 202 })
  )
  const backup = { name: 'a.backup', mimeType: 'application/zip', buffer: Buffer.from('') }

  await page.goto('#/settings/backups')
  await page.getByLabel('Backup file').setInputFiles(backup)
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Starting')).toBeVisible()
  say('Copying Files', 'Copying settings.json')
  say('Installing Plugins', '')
  say('Complete', 'Please restart')
  await expect(restartBar(page)).toContainText('Restored backup')

  // Signal K refuses a backup it no longer has, and still sends an error about it, without naming a file.
  isRefused = true
  await page.getByLabel('Backup file').setInputFiles(backup)
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Couldn’t restore it')).toBeVisible()
  say('error', 'ENOENT: no such file or directory')
  say('Installing Plugins', '')
  await expect(page.getByText('Restored. Restart Signal K to use it.')).toHaveCount(0)
  await expect(restartBar(page)).toContainText('Restored backup')
})

test('backs up and restores', async ({ page }) => {
  await page.goto('#/settings/backups')
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download a backup' }).click()
  const backup = await download
  expect(backup.suggestedFilename()).toMatch(/^signalk-.*\.backup$/)
  const file = test.info().outputPath(backup.suggestedFilename())
  await backup.saveAs(file)

  await page.getByLabel('Backup file').setInputFiles(file)
  await expect(page.getByText('Choose what to restore:')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /The boat’s details/ })).toBeChecked()
  for (const box of await page.getByRole('checkbox').all()) {
    const name = await box.evaluate((el) => el.closest('label')?.textContent ?? '')
    if (!name.includes('The boat’s details')) await box.click()
  }
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Restored. Restart Signal K to use it.')).toBeVisible()
  await expect(restartBar(page)).toContainText('Restored backup')
  // The server tells every page about the restore until it restarts, and later tests use the same one.
  await restartBar(page).getByRole('button', { name: 'Restart' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByText('Restarting Signal K…')).toBeVisible()
  await expect(page.getByText('Restarting Signal K…')).toBeHidden({ timeout: 60_000 })
  await expect(restartBar(page)).toHaveCount(0)
})

test('puts sources in order', async ({ page }) => {
  // The test server has one source for everything, so two are made up.
  await page.route('**/skServer/reconciledGroups', (route) =>
    route.fulfill({
      json: [
        {
          id: 'gps1+gps2',
          matchedSavedId: null,
          sources: ['gps1.GP', 'gps2.GP', 'gps3.GP'],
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
  await page.goto('#/settings/server')
  await page.getByRole('link', { name: /^Source priority/ }).click()
  const group = page.getByRole('region', { name: 'Position and Speed over ground' })
  await expect(group.getByRole('switch', { name: 'Enabled' })).toBeChecked()
  const handle = (source: string) => group.getByRole('button', { name: `Move ${source}` })
  const order = () =>
    group.getByRole('button', { name: /^Move / }).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
  const inOrder = (...sources: number[]) => expect.poll(order).toEqual(sources.map((n) => `Move gps${n}.GP`))
  // Its menu is for those who can't drag.
  await handle('gps1.GP').click()
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await handle('gps2.GP').click()
  await page.getByRole('menuitem', { name: 'Move up' }).click()
  await inOrder(2, 1, 3)
  await expect(handle('gps2.GP')).toBeFocused()
  // A key that has nowhere to move it changes nothing.
  await page.keyboard.press('ArrowUp')
  await expect(saveButton(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await inOrder(1, 2, 3)
  await handle('gps1.GP').focus()
  await page.keyboard.press('ArrowUp')
  await handle('gps3.GP').focus()
  await page.keyboard.press('ArrowDown')
  await expect(saveButton(page)).toHaveCount(0)
  // The focus goes along, up and down.
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await inOrder(3, 1, 2)
  await expect(handle('gps3.GP')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await inOrder(1, 3, 2)
  await expect(handle('gps3.GP')).toBeFocused()
  await handle('gps2.GP').focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await inOrder(2, 1, 3)
  await handle('gps3.GP').focus()
  await page.keyboard.press('ArrowUp')
  await inOrder(2, 3, 1)
  const from = (await handle('gps2.GP').boundingBox())!
  const to = (await handle('gps1.GP').boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2 + 4, { steps: 8 })
  await page.mouse.up()
  await inOrder(3, 1, 2)
  // Letting go of it doesn't open its menu.
  await expect(page.getByRole('menu')).toHaveCount(0)
  // The drag takes any click in the 50 ms after it, sooner than a person could make one.
  await page.waitForTimeout(100)
  // Its menu still opens from the keyboard.
  await handle('gps2.GP').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu', { name: 'Move gps2.GP' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(handle('gps2.GP')).toBeFocused()
  await page.getByLabel('Delay (seconds)').fill('30')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(saveButton(page)).toHaveCount(0)
  expect(sent).toEqual({
    groups: [{ id: 'gps1+gps2', sources: ['gps3.GP', 'gps1.GP', 'gps2.GP'] }],
    overrides: {},
    defaults: { fallbackMs: 30_000 }
  })
})

test('asks before leaving an unsaved source priority', async ({ page }) => {
  await page.goto('#/settings/priority')
  // The phone apps ask by themselves. This tells the iPhone app when, and Android's asks as a browser does.
  const marked = page.locator('html[data-unsaved]')
  await expect(page.getByLabel('Delay (seconds)')).toBeVisible()
  await expect(marked).toHaveCount(0)
  await page.getByLabel('Delay (seconds)').fill('30')
  await expect(marked).toHaveCount(1)
  const asks = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })))
  expect(await asks()).toBe(true)
  await page.getByRole('button', { name: 'Back' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Leave without saving?' })
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.getByLabel('Delay (seconds)')).toHaveValue('30')
  await page.getByRole('button', { name: 'Back' }).click()
  await dialog.getByRole('button', { name: 'Leave' }).click()
  await expect(page).toHaveURL(/#\/settings\/server$/)
  await expect(marked).toHaveCount(0)
  expect(await asks()).toBe(false)
})

test('asks once before a browser’s Back leaves an unsaved source priority', async ({ page }) => {
  await page.goto('#/settings/server')
  await page.getByRole('link', { name: /^Source priority/ }).click()
  const delay = page.getByLabel('Delay (seconds)')
  await delay.fill('30')
  await page.goBack()
  const dialog = page.getByRole('alertdialog', { name: 'Leave without saving?' })
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(delay).toHaveValue('30')
  await page.goBack()
  await dialog.getByRole('button', { name: 'Leave' }).click()
  await expect(page).toHaveURL(/#\/settings\/server$/)
  await expect(dialog).toHaveCount(0)
})

test('saves data timeouts', async ({ page }) => {
  await page.goto('#/settings/timeouts')
  await page.getByRole('switch', { name: 'Clear values that stop arriving' }).click()
  await page.getByLabel('Timeout (seconds)').fill('45')
  await page.getByLabel('Timeout (minutes)').fill('90')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(restartBar(page)).toBeVisible()
  const settings = await (await page.request.get('/skServer/settings')).json()
  expect(settings.pruneContextsMinutes).toBe(90)
  expect(settings.staleness).toMatchObject({ enforceDataTimeouts: true, defaultTimeout: 45 })
})

/** Holds what saves a connection until it's told to answer, and notes the page's title as soon as the address changes. */
async function holdSave(page: Page, method: string) {
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/skServer/providers{,/*}', async (route) => {
    if (route.request().method() === method) await held
    await route.fallback()
  })
  await page.evaluate(() => {
    const replaceState = history.replaceState.bind(history)
    history.replaceState = (...to) => {
      replaceState(...to)
      queueMicrotask(() => (document.body.dataset.titleOnArrival ??= document.querySelector('h1')?.textContent ?? ''))
    }
  })
  return answer
}

test('adds a connection, changes it, turns it off and removes it', async ({ page }) => {
  await page.goto('#/settings/server')
  await page.getByRole('link', { name: /^Connections/ }).click()
  await page.getByRole('link', { name: 'Add connection' }).click()
  await page.getByLabel('Name').fill('plotter')
  await page.getByRole('combobox', { name: 'Type' }).click()
  await page.getByRole('option', { name: 'NMEA 0183' }).click()
  await page.getByRole('combobox', { name: 'Connection method' }).click()
  await page.getByRole('option', { name: 'TCP, from another device' }).click()
  await expect(page.getByLabel('Network port')).toHaveValue('10110')
  await page.getByLabel('Address').fill('127.0.0.1')
  const answer = await holdSave(page, 'POST')
  await page.getByLabel('Network port').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Saving…')).toBeVisible()
  await page.keyboard.type('9')
  await expect(page.getByLabel('Network port')).toHaveValue('10110')
  answer()
  await expect(page).toHaveURL(/#\/settings\/connections\/plotter$/)
  await expect(page.locator('body')).toHaveAttribute('data-title-on-arrival', 'plotter')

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
  await expect(saveButton(page)).toHaveCount(0)
  expect(await read()).toMatchObject({ options: { port: 10199 } })

  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('switch', { name: 'plotter enabled' }).click()
  await expect.poll(async () => (await read())?.enabled).toBe(false)
  await expect(page.getByRole('link', { name: /^plotter\s*Disabled/ })).toBeVisible()

  await page.getByRole('link', { name: /^plotter/ }).click()
  // The page before has a More button too, and stays a moment.
  await expect(page.getByRole('heading', { name: 'plotter', level: 1 })).toBeVisible()
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Remove connection' }).click()
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page).toHaveURL(/#\/settings\/connections$/)
  expect(await read()).toBeUndefined()
})

test('renames a connection, and takes nothing typed while it does', async ({ page }) => {
  const options = { type: 'tcp', host: '127.0.0.1', port: 10110 }
  const added = await page.request.post('/skServer/providers', {
    data: { id: 'radar', type: 'NMEA0183', enabled: false, options }
  })
  expect(added.ok()).toBe(true)
  await page.goto('#/settings/connections/radar')
  await page.getByLabel('Name').fill('sounder')
  const answer = await holdSave(page, 'PUT')
  await page.getByLabel('Network port').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Saving…')).toBeVisible()
  await page.keyboard.type('9')
  await expect(page.getByLabel('Network port')).toHaveValue('10110')
  answer()
  await expect(page).toHaveURL(/#\/settings\/connections\/sounder$/)
  await expect(page.locator('body')).toHaveAttribute('data-title-on-arrival', 'sounder')
  expect((await page.request.delete('/skServer/providers/sounder')).ok()).toBe(true)
})

test('chooses which plugin answers for history, and says when the chosen one is away', async ({ page }) => {
  const chosen: string[] = []
  await page.route('**/signalk/v2/api/history/_providers/_default/*', async (route) => {
    chosen.push(route.request().url().split('/').pop()!)
    await route.fulfill({ json: { state: 'COMPLETED' } })
  })
  let configuredId = 'udp-nmea-sender'
  let choose = () => {}
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    const says = (data: object) => socket.send(JSON.stringify({ type: 'HISTORYPROVIDERS', data }))
    const ids = ['one', 'two']
    says({ ids, defaultId: 'two', configuredId, configuredAvailable: false })
    choose = () => says({ ids, defaultId: 'one', configuredId: 'one', configuredAvailable: true })
  })
  await page.goto('#/settings/server')
  await page.getByRole('link', { name: /^History/ }).click()
  await expect(page.getByText(/isn’t running, so two is in use for now/)).toBeVisible()
  await page.getByRole('link', { name: /^Notifications, \d waiting/ }).click()
  await page.getByRole('link', { name: /isn’t keeping history/ }).click()

  // One that was uninstalled can't be turned back on, so nothing waits on it.
  configuredId = 'gone'
  await page.reload()
  await expect(page.getByText('The chosen plugin isn’t installed, so two is in use for now')).toBeVisible()
  await expect(page.getByRole('link', { name: /isn’t keeping history/ })).toBeHidden()

  await page.getByRole('combobox', { name: 'History provider' }).click()
  await page.getByRole('option').first().click()
  await expect.poll(() => chosen).toEqual(['one'])
  choose()
  await expect(page.getByRole('combobox', { name: 'History provider' })).toContainText('one')
  // The menu shows the choice, so nothing else says so.
  await page.waitForTimeout(500)
  await expect(page.locator('[data-message]')).toHaveCount(0)
})

test('leaves History out on a Signal K too old to say what keeps it', async ({ page }) => {
  await page.route('**/signalk', (route) =>
    route.fulfill({ json: { server: { id: 'signalk-server-node', version: '2.30.0' } } })
  )
  await page.goto('#/settings/server')
  await expect(page.getByRole('link', { name: /^Data timeouts/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^History/ })).toBeHidden()
  await page.goto('#/settings/history')
  await expect(page.getByText('Needs a newer Signal K')).toBeVisible()
})

test('has Restart, Help and the standard admin UI in the menu of every page, after the page’s own', async ({
  page
}) => {
  for (const [address, own] of [
    ['', []],
    ['/server', []],
    ['/network', []],
    ['/server-log', ['Clear the log']]
  ] as const) {
    // From a page without the menu, since the one before stays a moment.
    await page.goto('#/notifications')
    await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible()
    await page.goto(`#/settings${address}`)
    await page.locator('main').getByRole('button', { name: 'More', exact: true }).click()
    await expect(page.getByRole('menuitem')).toHaveText([...own, 'Restart Signal K', 'Help', 'Standard admin UI'])
    await expect(page.getByRole('menu').getByRole('separator')).toHaveCount(own.length ? 2 : 1)
    await page.keyboard.press('Escape')
  }
})

test('leaves the menu, the way back and Help to a phone app that shows a page of it', async ({ page }) => {
  // The apps mark the page once there is one to mark, and this can run before that.
  await page.addInitScript(() => {
    const mark = () => document.documentElement && (document.documentElement.dataset.inApp = '')
    new MutationObserver((_, watching) => mark() === '' && watching.disconnect()).observe(document, { childList: true })
    mark()
  })
  await page.goto('#/settings/users')
  await expect(page.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'More', exact: true })).toHaveCount(0)

  // Further in, the app's own way back would leave all of it.
  await page.getByRole('link', { name: 'Add user' }).click()
  await expect(page.getByRole('heading', { name: 'Add user', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0)

  // What only this page can do stays with it.
  await page.goto('#/settings/server-log')
  await page.reload()
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await expect(page.getByRole('menuitem')).toHaveText(['Clear the log'])
})
