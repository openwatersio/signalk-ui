import { expect, test, type Locator, type Page } from '@playwright/test'

/** Small, has a few settings, and needs nothing else. */
const EXTENSION = { id: 'signalk-anchoralarm-plugin', name: 'Anchor Alarm' }

/** The page of the extension that changed has a Restart button, and so does Notifications on every page. */
const restart = async (page: Page, from: Locator) => {
  await from.getByRole('button', { name: 'Restart' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByText('Restarting Signal K…')).toBeVisible()
  await expect(page.getByText('Restarting Signal K…')).toBeHidden({ timeout: 60_000 })
}

test('finds, installs, sets up and removes an extension', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto('#/extensions')
  await page.getByRole('link', { name: 'Add an extension' }).click()
  await page.getByLabel('Search all extensions').fill('ancor alarm')
  await page.getByRole('link', { name: new RegExp(`^${EXTENSION.name}`) }).click()

  await page.getByRole('button', { name: 'Install' }).click()
  await expect(page.getByRole('button', { name: 'Restart to finish' })).toBeVisible({ timeout: 90_000 })
  await restart(page, page.getByRole('main'))

  // Still on the same page, which is now where you set it up.
  const turnedOn = page.getByRole('switch', { name: 'Turned on' })
  await expect(turnedOn).not.toBeChecked()
  await turnedOn.click()
  await expect(turnedOn).toBeChecked()
  await page.reload()
  await expect(turnedOn).toBeChecked()

  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Uninstall' }).click()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Uninstall' }).click()
  await expect(page.getByRole('button', { name: 'Restart to finish' })).toBeVisible({ timeout: 90_000 })
  const waiting = page.getByRole('button', { name: /^Notifications, \d waiting/ })
  await waiting.click()
  await restart(page, page.getByRole('dialog', { name: 'Notifications' }))
  await expect(page.getByRole('button', { name: 'Install' })).toBeVisible()
})

test('saves settings, and warns before losing them', async ({ page }) => {
  await page.goto('#/extensions/%40signalk%2Fudp-nmea-plugin')
  const form = page.locator('form')
  await form.getByRole('button', { name: 'Add' }).click()
  await form.getByRole('textbox').first().fill('10.0.0.9')
  await page.getByRole('link', { name: 'Extensions' }).click()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(form.getByRole('textbox').first()).toHaveValue('10.0.0.9')
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('link', { name: 'Extensions' }).click()
  await expect(page.getByRole('heading', { name: 'Extensions' })).toBeVisible()
})

test("shows an extension's own settings screen", async ({ page }) => {
  await page.goto('#/extensions/%40signalk%2Fapp-dock')
  const panel = page.frameLocator('iframe')
  await expect(panel.getByRole('button').first()).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText('won’t load')).toBeHidden()
})

test('still lists and sets up what is installed without the internet', async ({ page }) => {
  await page.route('**/skServer/appstore/**', (route) => route.abort())
  await page.goto('#/extensions')
  await page.getByRole('link', { name: /^KIP/ }).click()
  await expect(page.getByRole('switch', { name: 'Turned on' })).toBeVisible()
  await page.goto('#/extensions/add')
  await expect(page.getByText('Can’t load the catalog')).toBeVisible({ timeout: 30_000 })
})

test('explains what to do when the server will not restart itself', async ({ page }) => {
  await page.route('**/skServer/restart', (route) => route.fulfill({ status: 401, json: 'Restart not allowed' }))
  await page.goto('#/extensions')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Restart Signal K' }).click()
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByText('Restart Signal K yourself')).toBeVisible()
})

test('updates an extension from Notifications', async ({ page }) => {
  test.setTimeout(240_000)
  const { id, name } = EXTENSION
  await page.goto('#/extensions')
  const installed = await page.request.post('/skServer/appstore/install-with-deps', {
    data: { name: id, version: '2.0.0' }
  })
  expect(installed.ok()).toBe(true)
  await page.goto(`#/extensions/${id}`)
  await expect(page.getByRole('button', { name: 'Restart to finish' })).toBeVisible({ timeout: 90_000 })
  await restart(page, page.getByRole('main'))

  await page.getByRole('button', { name: /^Notifications, \d waiting/ }).click()
  await page
    .getByRole('dialog', { name: 'Notifications' })
    .getByRole('link', { name: /update/ })
    .click()
  await expect(page.getByRole('heading', { name: 'Updates', level: 1 })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeHidden()
  await page.getByRole('button', { name: `Update ${name}` }).click()
  await expect(page.getByRole('link', { name: new RegExp(`^${name}.*Needs restart`) })).toBeVisible({ timeout: 90_000 })
  await restart(page, page.getByRole('main'))
  await expect(page.getByRole('link', { name: new RegExp(`^${name}`) })).toBeHidden()
  await page.goto(`#/extensions/${id}`)
  await expect(page.getByRole('link', { name: 'About 2.0.1' })).toBeVisible()
})

test('updates everything at once', async ({ page }) => {
  const asked: string[] = []
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const updates = ['@mxtommy/kip', '@signalk/freeboard-sk'].map((name) => ({ name, version: '99.0.0' }))
    await route.fulfill({ response, json: { ...store, updates } })
  })
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON().name)
    await route.fulfill({ json: {} })
  })
  await page.goto('#/extensions/updates')
  await expect(page.getByRole('heading', { name: '2 available' })).toBeVisible()
  await page.getByRole('button', { name: 'Update all' }).click()
  await expect.poll(() => asked.toSorted()).toEqual(['@mxtommy/kip', '@signalk/freeboard-sk'])
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('says what is happening where the button was', async ({ page }) => {
  // The live connection would report what the server is really doing.
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const installing = [{ name: '@mxtommy/kip', version: '99.0.0', isInstalling: true }]
    await route.fulfill({ response, json: { ...store, installing } })
  })
  await page.goto('#/extensions/%40mxtommy%2Fkip')
  await expect(page.getByRole('button', { name: 'Updating…' })).toBeDisabled()
  await expect(page.getByRole('link', { name: 'Open' })).toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('the list leads to the updates', async ({ page }) => {
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const updates = ['@mxtommy/kip', '@signalk/freeboard-sk'].map((name) => ({ name, version: '99.0.0' }))
    await route.fulfill({ response, json: { ...store, updates } })
  })
  await page.goto('#/extensions')
  await expect(page.getByRole('link', { name: '2 updates available' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Updates' })).toBeHidden()
  await page.getByRole('link', { name: '2 updates available' }).click()
  await expect(page.getByRole('heading', { name: 'Updates', level: 1 })).toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('narrows the list to what is on, off or needs setting up', async ({ page }) => {
  await page.route('**/skServer/plugins', async (route) => {
    const response = await route.fetch()
    const plugins = await response.json()
    const fresh = {
      id: 'fresh',
      packageName: 'signalk-fresh',
      name: 'Fresh',
      version: '1.0.0',
      schema: { type: 'object', properties: { port: { type: 'string' } } },
      data: null
    }
    await route.fulfill({ response, json: [...plugins, fresh] })
  })
  await page.goto('#/extensions')
  const setup = page.locator('section', { has: page.getByRole('heading', { name: 'Needs setup' }) })
  await expect(setup.getByRole('link', { name: /^Fresh/ })).toBeVisible()

  await page.getByRole('combobox', { name: 'Show' }).click()
  await page.getByRole('option', { name: 'On', exact: true }).click()
  await expect(page).toHaveURL(/show=on/)
  await expect(page.getByRole('link', { name: /^Fresh/ })).toBeHidden()
  await expect(page.getByRole('link', { name: /Off$/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /^KIP/ })).toBeVisible()

  await page.goto('#/extensions?show=off')
  await expect(page.getByRole('link', { name: /^Fresh/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^KIP/ })).toBeHidden()

  // A name every object has is not a filter.
  await page.goto('#/extensions?show=constructor')
  await expect(page.getByRole('link', { name: /^KIP/ })).toBeVisible()

  await page.goto('#/extensions?show=problems')
  await expect(page.getByText('No problems')).toBeVisible()
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page.getByRole('link', { name: /^KIP/ })).toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('turns the data log on from the log page', async ({ page }) => {
  await page.goto('#/extensions/%40signalk%2Fudp-nmea-plugin/log')
  const dataLog = page.getByRole('switch', { name: 'Keep a data log' })
  await dataLog.click()
  await expect(dataLog).toBeChecked()
  const plugins = await (await page.request.get('/skServer/plugins')).json()
  expect(plugins.find((p: { id: string }) => p.id === 'udp-nmea-sender').data.enableLogging).toBe(true)
  await dataLog.click()
  await expect(dataLog).not.toBeChecked()
})

test('says when uninstalling is refused', async ({ page }) => {
  await page.route('**/skServer/appstore/remove/**', (route) => route.fulfill({ status: 500, json: 'npm is busy' }))
  // What comes with the server can't be uninstalled, so this needs one that didn't.
  await page.route('**/skServer/webapps', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: [...(await response.json()), { name: 'signalk-added', version: '1.0.0' }] })
  })
  await page.goto('#/extensions/signalk-added')
  await expect(page.getByRole('heading', { name: 'Added' })).toBeVisible()
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Uninstall' }).click()
  await page.getByRole('button', { name: 'Uninstall' }).click()
  await expect(page.getByText('Couldn’t uninstall Added')).toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})
