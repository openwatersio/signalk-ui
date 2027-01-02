import { expect, test, type Page } from '../fixtures'
import { askToRestart } from '../account'
import { IS_ON_GITHUBS_RUNNER, ONLY_ON_GITHUBS_RUNNER } from '../hosted'

/** Small, has a few settings, and needs nothing else. */
const PLUGIN = { id: 'signalk-anchoralarm-plugin', name: 'Anchor Alarm' }
/** Stays installed on the worker's server, so no other test can expect it to be missing. */
const UPDATED = { id: '@signalk/calibration', name: 'Calibration', from: '1.3.1' }

/** Waits until the change is made, then restarts from the bar that every page has. */
const restart = async (page: Page, name: string) => {
  const bar = page.getByRole('status').filter({ hasText: /^Restart Signal K to finish/ })
  await expect(bar).toContainText(name, { timeout: 90_000 })
  await bar.getByRole('button', { name: 'Restart' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByText('Restarting Signal K…')).toBeVisible()
  await expect(page.getByText('Restarting Signal K…')).toBeHidden({ timeout: 60_000 })
  await expect(bar).toHaveCount(0)
}

test('finds, installs, sets up and removes a plugin', async ({ page }) => {
  test.skip(!IS_ON_GITHUBS_RUNNER, ONLY_ON_GITHUBS_RUNNER)
  test.setTimeout(240_000)
  await page.goto('#/plugins')
  // What it shows is part of its name, for someone who says what they see.
  await expect(page.getByRole('link', { name: 'Install a plugin' })).toHaveText('Install')
  await page.getByRole('link', { name: 'Install a plugin' }).click()
  await page.getByLabel('Search all plugins').fill('ancor alarm')
  await page.getByRole('link', { name: new RegExp(`^${PLUGIN.name}`) }).click()

  await page.getByRole('button', { name: 'Install' }).click()
  await restart(page, PLUGIN.name)

  // Still on the same page, which is now where you set it up.
  const enabled = page.getByRole('switch', { name: `${PLUGIN.name} enabled` })
  await expect(enabled).not.toBeChecked()
  await enabled.click()
  await expect(enabled).toBeChecked()
  await page.reload()
  await expect(enabled).toBeChecked()

  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Uninstall' }).click()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Uninstall' }).click()
  await restart(page, PLUGIN.name)
  await expect(page.getByRole('button', { name: 'Install' })).toBeVisible()
})

test('saves settings, and warns before losing them', async ({ page }) => {
  await page.goto('#/plugins/%40signalk%2Fudp-nmea-plugin')
  const form = page.locator('form')
  await form.getByRole('button', { name: 'Add' }).click()
  await form.getByRole('textbox').first().fill('10.0.0.9')
  await page.getByRole('link', { name: 'Plugins' }).click()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(form.getByRole('textbox').first()).toHaveValue('10.0.0.9')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('link', { name: 'Plugins' }).click()
  await expect(page.getByRole('heading', { name: 'Plugins' })).toBeVisible()
})

test('says so when an update of this UI took away files the page still needs', async ({ page }) => {
  const gone = /\/assets\/(SettingsForm|defaults)-[^/]*\.js$/
  const logged: string[] = []
  page.on('console', (message) => void logged.push(message.text()))
  await page.route(gone, (route) => route.fulfill({ status: 404 }))
  await page.goto('#/plugins/%40signalk%2Fudp-nmea-plugin')
  await expect(page.getByText('Couldn’t load the settings')).toBeVisible()
  await expect(page.getByText('These settings can’t be shown here')).toBeHidden()
  await page.getByRole('switch', { name: /enabled$/ }).click()
  await expect(page.getByText('Couldn’t save')).toBeVisible()
  for (const file of ['SettingsForm', 'defaults'])
    expect(logged.join('\n')).toMatch(new RegExp(`dynamically imported module: .*/${file}-`))
  await page.unroute(gone)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('form').getByRole('button', { name: 'Add' })).toBeVisible()
})

test("shows a plugin's own settings screen", async ({ page }) => {
  await page.goto('#/plugins/%40signalk%2Fapp-dock')
  const panel = page.frameLocator('iframe')
  await expect(panel.getByRole('button').first()).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText('won’t load')).toBeHidden()
})

test('still lists and sets up what is installed without the internet', async ({ page }) => {
  await page.route('**/skServer/appstore/**', (route) => route.abort())
  await page.goto('#/plugins')
  await page.getByRole('link', { name: /^KIP/ }).click()
  await expect(page.getByRole('switch', { name: 'Enabled' })).toBeVisible()
  await page.goto('#/plugins/add')
  await expect(page.getByText('Couldn’t load the plugin store')).toBeVisible({ timeout: 30_000 })
})

test('explains what to do when the server will not restart itself', async ({ page }) => {
  await page.route('**/skServer/restart', (route) => route.fulfill({ status: 401, json: 'Restart not allowed' }))
  await askToRestart(page)
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByText('Restart Signal K yourself')).toBeVisible()
})

test('updates a plugin from Notifications', async ({ page }) => {
  test.skip(!IS_ON_GITHUBS_RUNNER, ONLY_ON_GITHUBS_RUNNER)
  test.setTimeout(240_000)
  const { id, name, from } = UPDATED
  const address = `#/plugins/${encodeURIComponent(id)}`
  await page.goto('#/plugins')
  const installed = await page.request.post('/skServer/appstore/install-with-deps', {
    data: { name: id, version: from }
  })
  expect(installed.ok()).toBe(true)
  await page.goto(address)
  await restart(page, name)

  await page.getByRole('link', { name: /^Notifications, \d waiting/ }).click()
  await page
    .getByRole('main')
    .getByRole('link', { name: /update/ })
    .click()
  await expect(page.getByRole('heading', { name: 'Updates', level: 1 })).toBeVisible()
  const { updates } = await (await page.request.get('/skServer/appstore/available/')).json()
  const to = updates.find((update: { name: string }) => update.name === id).version
  expect(to).not.toBe(from)
  await page.getByRole('button', { name: `Update ${name}` }).click()
  await expect(page.getByRole('link', { name: new RegExp(`^${name}.*Needs restart`) })).toBeVisible({ timeout: 90_000 })
  await expect(page.getByRole('link', { name: new RegExp(`^${name}`) })).toContainText(`${from} to ${to}`)
  await restart(page, name)
  await expect(page.getByRole('link', { name: new RegExp(`^${name}`) })).toBeHidden()
  await page.goto(address)
  await expect(page.getByRole('link', { name: `About ${to}` })).toBeVisible()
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
  await page.goto('#/plugins/updates')
  await expect(page.getByRole('heading', { name: '2 available' })).toBeVisible()
  await page.getByRole('button', { name: 'Update all' }).click()
  await expect.poll(() => asked.toSorted()).toEqual(['@mxtommy/kip', '@signalk/freeboard-sk'])
})

test('shows both versions of an update on a narrow phone', async ({ page }) => {
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    await route.fulfill({
      response,
      json: { ...store, updates: [{ name: '@signalk/freeboard-sk', version: '99.0.0' }] }
    })
  })
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('#/plugins/updates')
  const versions = page.getByText(/ to 99\.0\.0$/)
  await expect(versions).toBeVisible()
  // Measured on the block that would cut it short, which the text is in or is.
  for (const text of [versions, page.getByRole('main').getByText('Freeboard-SK', { exact: true })])
    expect(
      await text.evaluate((e) => {
        const block = e.closest('.truncate')!
        return block.scrollWidth <= block.clientWidth
      })
    ).toBe(true)
  await expect(page.locator('main .lucide-chevron-right')).toHaveCount(1)
})

test('says in one message that several updates were refused', async ({ page }) => {
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const updates = ['@mxtommy/kip', '@signalk/freeboard-sk'].map((name) => ({ name, version: '99.0.0' }))
    await route.fulfill({ response, json: { ...(await response.json()), updates } })
  })
  await page.route('**/skServer/appstore/install-with-deps', (route) =>
    route.fulfill({ status: 500, json: 'npm is busy' })
  )
  await page.goto('#/plugins/updates')
  await page.getByRole('button', { name: 'Update all' }).click()
  const said = page.locator('[data-message]')
  await expect(said).toContainText(/Couldn’t update .+npm is busyand 1 more/)
  // Closing it shows the other.
  const first = await said.locator('p').first().innerText()
  await said.getByRole('button', { name: 'Close' }).click()
  await expect(said).toContainText(/Couldn’t update/)
  await expect(said).not.toContainText(first)
  await said.getByRole('button', { name: 'Close' }).click()
  await expect(said).toHaveCount(0)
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
  await page.goto('#/plugins/%40mxtommy%2Fkip')
  await expect(page.getByRole('button', { name: 'Updating…' })).toBeDisabled()
  await expect(page.getByRole('link', { name: 'Open' })).toBeVisible()
})

test('opens a plugin’s app beside the menu, and asks first only when something was changed', async ({ page }) => {
  // A real plugin's form, with a heading. The form fills that in by itself, which is nobody's change.
  await page.route('**/skServer/plugins', async (route) => {
    const response = await route.fetch()
    const plugins = await response.json()
    const kip = {
      id: 'kip',
      packageName: '@mxtommy/kip',
      name: 'KIP',
      version: '1.0.0',
      schema: {
        type: 'object',
        properties: {
          chartPath: { type: 'string', title: 'Chart path', default: '/charts' },
          _notificationsHeader: { type: 'null', title: 'Notifications' }
        }
      },
      data: { enabled: true, configuration: { chartPath: '/charts' } }
    }
    const others = plugins.filter((each: { packageName: string }) => each.packageName !== kip.packageName)
    await route.fulfill({ response, json: [...others, kip] })
  })
  const asked: string[] = []
  page.on('dialog', (dialog) => {
    asked.push(dialog.type())
    void dialog.accept()
  })
  const open = page.getByRole('link', { name: 'Open', exact: true })
  const app = page.locator('iframe')
  await page.goto('#/plugins/%40mxtommy%2Fkip')
  const path = page.getByLabel('Chart path')
  await expect(path).toHaveValue('/charts')
  await open.click()
  await expect(app).toHaveAttribute('src', '/@mxtommy/kip/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  // By address, since the app can add its own steps to the history.
  await page.goto('#/plugins/%40mxtommy%2Fkip')
  await path.fill('/elsewhere')
  await open.click()
  const dialog = page.getByRole('alertdialog', { name: 'Leave without saving?' })
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await expect(path).toHaveValue('/elsewhere')
  await open.click()
  await dialog.getByRole('button', { name: 'Leave' }).click()
  await expect(app).toBeVisible()
  expect(asked).toEqual([])
})

test('drags the items of a list in a plugin’s settings into order', async ({ page }) => {
  await page.route('**/skServer/plugins', async (route) => {
    const response = await route.fetch()
    const plugins = await response.json()
    const kip = {
      id: 'kip',
      packageName: '@mxtommy/kip',
      name: 'KIP',
      version: '1.0.0',
      schema: {
        type: 'object',
        properties: {
          hosts: { type: 'array', title: 'Hosts', items: { type: 'string' } },
          ports: {
            type: 'array',
            title: 'Ports',
            items: { type: 'object', required: ['name'], properties: { name: { type: 'string', title: 'Name' } } }
          }
        }
      },
      data: {
        enabled: true,
        configuration: { hosts: ['a', 'b', 'c'], ports: [{ name: 'Bow' }, {}, { name: 'Mast' }] }
      }
    }
    const others = plugins.filter((each: { packageName: string }) => each.packageName !== kip.packageName)
    await route.fulfill({ response, json: [...others, kip] })
  })
  let sent: unknown
  await page.route('**/skServer/plugins/kip/config', async (route) => {
    sent = route.request().postDataJSON()
    await route.fulfill({ json: 'Saved configuration for plugin kip' })
  })
  await page.goto('#/plugins/%40mxtommy%2Fkip')
  const handle = (name: string) => page.getByRole('button', { name: `Move ${name}`, exact: true })
  const drag = async (from: string, to: string) => {
    // Clear of the bar that Save is in.
    await handle(from).evaluate((button) => button.scrollIntoView({ block: 'center' }))
    const start = (await handle(from).boundingBox())!
    const end = (await handle(to).boundingBox())!
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
    await page.mouse.down()
    await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2 - 4, { steps: 8 })
    await page.mouse.up()
    // A drag takes any click in the 50 ms after it, and the next drag in that time loses that, sooner than a person
    // could make either.
    await page.waitForTimeout(100)
  }
  const hosts = page.locator('form').getByRole('textbox')
  // Two places at once.
  await drag('Item 3', 'Item 1')
  for (const [i, host] of ['c', 'a', 'b'].entries()) await expect(hosts.nth(i)).toHaveValue(host)
  // Letting go of it doesn't open its menu.
  await expect(page.getByRole('menu')).toHaveCount(0)
  // What Save found wrong stays with its item when another is dragged two places past it.
  await page.getByRole('button', { name: 'Save' }).click()
  const problem = page.locator('form [role=alert]')
  await expect(problem).toHaveId('root_ports_1_name-error')
  // An item that opens is dragged closed, by the handle beside it.
  await drag('Mast', 'Bow')
  await expect(problem).toHaveId('root_ports_2_name-error')
  await page.getByLabel('Name').fill('Stern')
  await expect(page.getByRole('button', { name: /^(Bow|Stern|Mast)$/ })).toHaveText([/Mast/, /Bow/, /Stern/])
  await expect(page.getByRole('menu')).toHaveCount(0)
  await handle('Stern').click()
  await page.getByRole('menuitem', { name: 'Move up' }).click()
  await expect(page.getByRole('button', { name: /^(Bow|Stern|Mast)$/ })).toHaveText([/Mast/, /Stern/, /Bow/])
  await page.getByRole('button', { name: 'Save' }).click()
  await expect
    .poll(() => sent)
    .toMatchObject({
      configuration: { hosts: ['c', 'a', 'b'], ports: [{ name: 'Mast' }, { name: 'Stern' }, { name: 'Bow' }] }
    })
})

test('says that checking for updates needs the internet when Signal K couldn’t reach the store', async ({ page }) => {
  // The store is reachable when the page opens, so that what the check says comes from asking again.
  let isReachable = true
  await page.route('**/skServer/appstore/refresh', (route) => route.fulfill({ json: { ok: true } }))
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), storeAvailable: isReachable } })
  })
  const opened = page.waitForResponse('**/skServer/appstore/available/')
  await page.goto('#/plugins')
  const check = async () => {
    await page.locator('main').getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Check for updates' }).click()
  }
  await opened
  isReachable = false
  await check()
  await expect(page.getByText('Couldn’t check for updates')).toBeVisible()
  await expect(page.getByText('This needs the internet.')).toBeVisible()
  await expect(page.getByText('Checked for updates')).toHaveCount(0)

  isReachable = true
  await check()
  await expect(page.getByText('Checked for updates')).toBeVisible()
})

test('the list leads to the updates', async ({ page }) => {
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const updates = ['@mxtommy/kip', '@signalk/freeboard-sk'].map((name) => ({ name, version: '99.0.0' }))
    await route.fulfill({ response, json: { ...store, updates } })
  })
  await page.goto('#/plugins')
  await expect(page.getByRole('link', { name: '2 updates available' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Updates' })).toBeHidden()
  await page.getByRole('link', { name: '2 updates available' }).click()
  await expect(page.getByRole('heading', { name: 'Updates', level: 1 })).toBeVisible()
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
  await page.goto('#/plugins')
  const setup = page.locator('section', { has: page.getByRole('heading', { name: 'Needs setup' }) })
  await expect(setup.getByRole('link', { name: /^Fresh/ })).toBeVisible()

  await page.getByRole('combobox', { name: 'Filter' }).click()
  await page.getByRole('option', { name: 'Enabled', exact: true }).click()
  await expect(page).toHaveURL(/show=on/)
  await expect(page.getByRole('link', { name: /^Fresh/ })).toBeHidden()
  await expect(page.getByRole('link', { name: /Disabled$/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /^KIP/ })).toBeVisible()

  await page.goto('#/plugins?show=off')
  await expect(page.getByRole('combobox', { name: 'Filter' })).toContainText('Disabled')
  await expect(page.getByRole('link', { name: /^Fresh/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^KIP/ })).toBeHidden()

  // A name every object has is not a filter.
  await page.goto('#/plugins?show=constructor')
  await expect(page.getByRole('link', { name: /^KIP/ })).toBeVisible()

  await page.goto('#/plugins?show=problems')
  await expect(page.getByText('No problems')).toBeVisible()
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page.getByRole('link', { name: /^KIP/ })).toBeVisible()
})

test('turns the data log on from the log page', async ({ page }) => {
  await page.goto('#/plugins/%40signalk%2Fudp-nmea-plugin/log')
  const dataLog = page.getByRole('switch', { name: 'Keep a data log' })
  await dataLog.click()
  await expect(dataLog).toBeChecked()
  const plugins = await (await page.request.get('/skServer/plugins')).json()
  expect(plugins.find((p: { id: string }) => p.id === 'udp-nmea-sender').data.enableLogging).toBe(true)
  await dataLog.click()
  await expect(dataLog).not.toBeChecked()
})

test('holds the data log’s switch until the server says whether it keeps any', async ({ page }) => {
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/skServer/settings', async (route) => {
    const response = await route.fetch()
    await held
    await route.fulfill({ response })
  })
  await page.goto('#/plugins/%40signalk%2Fudp-nmea-plugin/log')
  const dataLog = page.getByRole('switch', { name: 'Keep a data log' })
  await expect(page.getByRole('switch', { name: 'Debug logging' })).toBeEnabled()
  await expect(dataLog).toBeDisabled()
  answer()
  await expect(dataLog).toBeEnabled()
})

test('says when uninstalling is refused', async ({ page }) => {
  await page.route('**/skServer/appstore/remove/**', (route) => route.fulfill({ status: 500, json: 'npm is busy' }))
  // What comes with the server can't be uninstalled, so this needs one that didn't.
  await page.route('**/skServer/webapps', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: [...(await response.json()), { name: 'signalk-added', version: '1.0.0' }] })
  })
  await page.goto('#/plugins/signalk-added')
  await expect(page.getByRole('heading', { name: 'Added' })).toBeVisible()
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Uninstall' }).click()
  await page.getByRole('button', { name: 'Uninstall' }).click()
  await expect(page.getByText('Couldn’t uninstall Added')).toBeVisible()
})

test('goes back to an older version, after asking', async ({ page }) => {
  const asked: { name: string; version: string }[] = []
  await page.route('https://registry.npmjs.org/**', (route) =>
    route.fulfill({
      json: {
        'dist-tags': { latest: '99.0.0', beta: '99.1.0-beta.1' },
        versions: { '0.0.1': {}, '0.0.2': { deprecated: 'broken' }, '99.0.0': {}, '99.1.0-beta.1': {} }
      }
    })
  )
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON())
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/%40mxtommy%2Fkip')
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Versions' }).click()
  await expect(page.getByText('99.1.0-beta.1')).toBeVisible()
  await expect(page.getByText('beta', { exact: true })).toBeVisible()
  await expect(page.getByText('0.0.2')).toBeHidden()

  await page.getByRole('button', { name: 'Install 0.0.1' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('Install KIP 0.0.1?')).toBeVisible()
  await dialog.getByRole('button', { name: 'Install' }).click()
  await expect(page).toHaveURL(/kip$/)
  expect(asked).toEqual([{ name: '@mxtommy/kip', version: '0.0.1' }])
})

test('counts a version that waits for a restart as the one installed', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  const name = '@mxtommy/kip'
  let running = ''
  // The store as Signal K sends it after an update: the plugin still at the version that runs, and among what
  // changed with the version now installed.
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const was = store.installed.find((each: { name: string }) => each.name === name)
    running = was.version
    const updated = { ...was, installedVersion: was.version, pendingVersion: '99.0.0' }
    await route.fulfill({ response, json: { ...store, installing: [updated] } })
  })
  await page.route('https://registry.npmjs.org/**', (route) =>
    route.fulfill({
      json: { 'dist-tags': { latest: '99.0.0' }, versions: { [running]: {}, '98.0.0': {}, '99.0.0': {} } }
    })
  )
  await page.goto('#/plugins/%40mxtommy%2Fkip/versions')
  await expect(page.getByText('KIP 99.0.0 is installed.')).toBeVisible()
  await expect(page.getByRole('main').getByText('Installed', { exact: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Install 99.0.0' })).toHaveCount(0)
  // The version that still runs can be put back, and so the update undone.
  await expect(page.getByRole('button', { name: `Install ${running}` })).toBeEnabled()
  // One below the version that waits is older, though newer than the one that runs.
  await page.getByRole('button', { name: 'Install 98.0.0' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('This version is older than the one installed')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  // Going back to the version that runs is no step down from what saved the settings.
  await page.getByRole('button', { name: `Install ${running}` }).click()
  await expect(dialog).toContainText('Signal K needs a restart afterwards.')
  await expect(dialog).not.toContainText('older')
})

test('warns about a version older than the one that runs, while an older one still waits', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  let running = ''
  // Someone went back to 0.0.1 and hasn't restarted: the version that saved the settings still runs.
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const was = store.installed.find((each: { name: string }) => each.name === '@mxtommy/kip')
    running = was.version
    const changed = { ...was, installedVersion: was.version, pendingVersion: '0.0.1' }
    await route.fulfill({ response, json: { ...store, installing: [changed] } })
  })
  await page.route('https://registry.npmjs.org/**', (route) =>
    route.fulfill({
      json: { 'dist-tags': { latest: running }, versions: { '0.0.1': {}, '0.0.2': {}, [running]: {} } }
    })
  )
  await page.goto('#/plugins/%40mxtommy%2Fkip/versions')
  await expect(page.getByText('KIP 0.0.1 is installed.')).toBeVisible()
  await page.getByRole('button', { name: 'Install 0.0.2' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('This version is older than the one installed')
})

test('says what comes along with another version, and installs none when that can’t be said', async ({ page }) => {
  const asked: string[] = []
  await page.route('https://registry.npmjs.org/**', (route) =>
    route.fulfill({ json: { 'dist-tags': { latest: '99.0.0' }, versions: { '0.0.1': {}, '99.0.0': {} } } })
  )
  let answers = false
  await page.route(/\/skServer\/appstore\/plugin\/(@|%40)mxtommy\/kip$/, (route) =>
    answers
      ? route.fulfill({
          json: { name: '@mxtommy/kip', version: '99.0.0', requires: [{ name: 'signalk-nowhere', installed: false }] }
        })
      : route.fulfill({ status: 503, json: { error: 'Plugin details not available' } })
  )
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON().name)
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/%40mxtommy%2Fkip/versions')
  const install = page.getByRole('button', { name: 'Install 0.0.1' })
  await install.click()
  await expect(page.getByText('Couldn’t update KIP')).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)

  answers = true
  await install.click()
  await expect(
    page.getByRole('alertdialog').getByText('It needs signalk-nowhere, which is installed with it.')
  ).toBeVisible()
  expect(asked).toEqual([])
})

test('says when the versions can’t be loaded, or the server won’t change them', async ({ page }) => {
  await page.route('https://registry.npmjs.org/**', (route) => route.abort())
  await page.goto('#/plugins/%40mxtommy%2Fkip/versions')
  await expect(page.getByText('Couldn’t load the versions')).toBeVisible()

  await page.route('https://registry.npmjs.org/**', (route) => route.fulfill({ status: 404, json: {} }))
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('No versions to choose from')).toBeVisible()

  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const updates = [{ name: '@mxtommy/kip', version: '99.0.0', updateDisabled: true }]
    await route.fulfill({ response, json: { ...(await response.json()), updates } })
  })
  await page.reload()
  await expect(page.getByText('Updates are disabled')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Install/ })).toHaveCount(0)
})

test('shows a removal that waits its turn as one, and not as an update', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  // The store as Signal K sends it while a removal waits behind another change: the plugin is among what is changing
  // and what is on offer, with `isWaiting` and nothing that says it is a removal.
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const name = '@mxtommy/kip'
    const without = (list: { name: string }[]) => list.filter((each) => each.name !== name)
    const was = [...store.installed, ...store.available].find((each: { name: string }) => each.name === name)
    const queued = { ...was, version: '99.0.0', installedVersion: was.version, isWaiting: true }
    await route.fulfill({
      response,
      json: {
        ...store,
        updates: without(store.updates),
        installed: without(store.installed),
        available: [...without(store.available), queued],
        installing: [queued]
      }
    })
  })
  await page.goto('#/plugins')
  const row = page.getByRole('main').getByRole('link', { name: /KIP/ })
  await expect(row).toContainText('Waiting')
  await page.goto('#/plugins/updates')
  await expect(page.getByText('Everything is up to date')).toBeVisible()
  await expect(page.getByRole('main').getByText('KIP')).toHaveCount(0)

  await page.goto('#/plugins/%40mxtommy%2Fkip')
  await expect(page.getByRole('button', { name: 'Waiting…' })).toBeDisabled()
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Website' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Uninstall' })).toHaveCount(0)
})

test('leaves Signal K’s own update out of the plugins', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  // What Signal K lists of itself while it installs its own update: one entry among what is changing.
  const itself = { name: 'signalk-server', version: '99.0.0', isPlugin: false, isWebapp: false, npmUrl: null }
  let more: object = { isInstalling: true }
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    await route.fulfill({ response, json: { ...store, serverUpdate: '99.0.0', installing: [{ ...itself, ...more }] } })
  })
  await page.goto('#/plugins')
  await expect(page.getByRole('heading', { name: 'Installed' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'New' })).toHaveCount(0)
  await expect(page.getByRole('main').getByText('Server', { exact: true })).toHaveCount(0)

  // Nor when it failed, which is no plugin's problem.
  more = { installFailed: true }
  await page.goto('#/plugins?show=problems')
  await page.reload()
  await page.getByRole('link', { name: /Notifications/ }).click()
  await expect(page.getByText('Couldn’t update Signal K')).toBeVisible()
  await page.goBack()
  await expect(page.getByText('No problems')).toBeVisible()

  // It has no plugin's page either.
  await page.goto('#/plugins/signalk-server')
  await expect(page.getByRole('button', { name: /^Install/ })).toHaveCount(0)
  await expect(page.getByText('There’s nothing called signalk-server.')).toBeVisible()

  await page.goto('#/plugins/add?q=server')
  await expect(page.getByRole('main').getByRole('link').first()).toBeVisible()
  await expect(page.getByRole('main').getByText('Server', { exact: true })).toHaveCount(0)
})

/**
 * The store as Signal K sends it after an update failed: the plugin is among what is changing and what is on offer, and
 * no longer among the updates or what is installed.
 */
type Listed = { name: string; version: string; installedVersion?: string }

function afterFailing(store: Record<string, Listed[]>, name: string, version: string) {
  const without = (list: { name: string }[]) => list.filter((each) => each.name !== name)
  const was = [...store.installed!, ...store.available!].find((each) => each.name === name)! as Listed
  const installedVersion = was.installedVersion ?? was.version
  const failed = { ...was, version, installedVersion, pendingVersion: version, installFailed: true }
  return {
    ...store,
    updates: without(store.updates!),
    installed: without(store.installed!),
    available: [...without(store.available!), failed],
    installing: [failed]
  }
}

test('offers an update again after it failed', async ({ page }) => {
  const asked: object[] = []
  // Otherwise what another test installs would bring the server's own lists, which have no failed one.
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: afterFailing(await response.json(), '@mxtommy/kip', '99.0.0') })
  })
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON())
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/updates')
  await expect(page.getByRole('heading', { name: '1 available' })).toBeVisible()
  const row = page.getByRole('main')
  await expect(row).toContainText('Update failed')
  await expect(row).toContainText(' to 99.0.0')
  await expect(page.getByRole('button', { name: 'Update all' })).toBeVisible()
  await expect(row.getByRole('button', { name: 'Update KIP' })).toHaveText('Try again')

  // Its own page offers it too, on the button and in the menu.
  await page.goto('#/plugins/%40mxtommy%2Fkip')
  await expect(page.getByText('Update failed.')).toBeVisible()
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Update to 99.0.0' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Update', exact: true }).click()
  // The test server's KIP needs a plugin that isn't installed, which is asked about first.
  await page.getByRole('alertdialog').getByRole('button', { name: 'Update' }).click()
  await expect.poll(() => asked).toEqual([{ name: '@mxtommy/kip', version: '99.0.0' }])
})

test('counts a failed update the same on Updates and on Notifications', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  // One update that failed, one that is on offer, and one that Signal K holds back, which isn't counted.
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = afterFailing(await response.json(), '@mxtommy/kip', '99.0.0')
    const [offered, held] = store.installed.filter((each) => each.name !== '@mxtommy/kip')
    const updates = [
      { ...offered!, version: '99.0.0' },
      { ...held!, version: '99.0.0', updateDisabled: true }
    ]
    const others = store.installed.filter((each) => each !== offered && each !== held)
    await route.fulfill({ response, json: { ...store, installed: [...others, ...updates], updates } })
  })
  await page.goto('#/plugins/updates')
  await expect(page.getByRole('main')).toContainText('Update failed')
  await expect(page.getByRole('heading', { name: '2 available' })).toBeVisible()
  await page.goto('#/notifications')
  await expect(page.getByRole('main').getByText('2 plugins have updates', { exact: true })).toBeVisible()
})

test('offers a failed update again without the internet, and says what it needs', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  // Signal K's answer without the internet: nothing on offer and no updates, and the failed one among what is
  // changing, with the installed version as its own and the version that failed.
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const was = store.installed.find((each: { name: string }) => each.name === '@mxtommy/kip')
    const failed = { ...was, installedVersion: was.version, pendingVersion: '99.0.0', installFailed: true }
    await route.fulfill({
      response,
      json: { ...store, storeAvailable: false, available: [], updates: [], installing: [failed] }
    })
  })
  await page.route('**/skServer/appstore/install-with-deps', (route) =>
    route.fulfill({ status: 500, json: { error: 'fetch failed' } })
  )
  await page.goto('#/plugins/updates')
  const main = page.getByRole('main')
  await expect(main).toContainText('Update failed')
  await expect(page.getByRole('heading', { name: '1 available' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Updated' })).toHaveCount(0)
  await main.getByRole('button', { name: 'Update KIP' }).click()
  await expect(page.getByText('Couldn’t update KIP')).toBeVisible()
  await expect(page.getByText('This needs the internet.')).toBeVisible()
  await expect(page.getByText('fetch failed')).toHaveCount(0)
})

test('has no heading over an update that failed and can’t be tried again', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  // A Signal K too old to name the version that failed, without the internet.
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const was = store.installed.find((each: { name: string }) => each.name === '@mxtommy/kip')
    const failed = { ...was, installedVersion: was.version, installFailed: true }
    await route.fulfill({
      response,
      json: { ...store, storeAvailable: false, available: [], updates: [], installing: [failed] }
    })
  })
  await page.goto('#/plugins/updates')
  await expect(page.getByRole('main')).toContainText('Update failed')
  await expect(page.getByRole('main').getByRole('heading')).toHaveText(['Updates'])
})

test('shows what npm said when an install fails', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: afterFailing(await response.json(), '@mxtommy/kip', '99.0.0') })
  })
  await page.route('**/skServer/appstore/installLog/**', (route) =>
    route.fulfill({ json: { name: '@mxtommy/kip', code: 1, log: 'npm ERR! no space left' } })
  )
  await page.goto('#/plugins/%40mxtommy%2Fkip')
  await page.getByText('Details', { exact: true }).click()
  await expect(page.getByText('npm finished with code 1')).toBeVisible()
  await expect(page.getByText('npm ERR! no space left')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download' }).click()
  expect((await download).suggestedFilename()).toBe('-mxtommy-kip-install.log')
  await page.getByRole('button', { name: 'Copy' }).click()
  await expect(page.getByText('Copied')).toBeVisible()
})

test('says what a plugin needs, and asks before installing it too', async ({ page }) => {
  const asked: string[] = []
  const needy = {
    name: 'signalk-needy',
    version: '1.0.0',
    requires: ['signalk-nowhere', '@mxtommy/kip'],
    recommends: ['@mxtommy/kip']
  }
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const available = [...store.available, needy]
    await route.fulfill({ response, json: { ...store, available } })
  })
  // By name alone, as the list has them.
  await page.route('**/skServer/appstore/plugin/signalk-needy', (route) => route.fulfill({ json: needy }))
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON().name)
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/signalk-needy')
  const needs = page.locator('section', { has: page.getByRole('heading', { name: 'Required plugins' }) })
  await expect(needs.getByText('signalk-nowhere')).toBeVisible()
  await expect(needs.getByRole('link', { name: /^KIP.*Installed$/ })).toBeVisible()
  const goesWith = page.locator('section', { has: page.getByRole('heading', { name: 'Recommended plugins' }) })
  await expect(goesWith.getByRole('link', { name: /^KIP/ })).toBeVisible()

  await page.getByRole('button', { name: 'Install' }).click()
  const dialog = page.getByRole('alertdialog')
  // What is already installed isn't installed again.
  await expect(dialog.getByText('It needs signalk-nowhere, which is installed with it.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Install' }).click()
  await expect.poll(() => asked).toEqual(['signalk-needy'])
})

test('asks from what a plugin’s details name, which the list of plugins mostly leaves out', async ({ page }) => {
  const asked: string[] = []
  const needy = { name: 'signalk-needy', version: '1.0.0' }
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    await route.fulfill({ response, json: { ...store, available: [...store.available, needy] } })
  })
  let answer = () => {}
  const isAsked = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/skServer/appstore/plugin/signalk-needy', async (route) => {
    // Held until Install is pressed, as on a server that has to ask npm first.
    await isAsked
    await route.fulfill({
      json: {
        ...needy,
        // As the server names them there: with whether each is installed.
        requires: [
          { name: 'signalk-nowhere', installed: false },
          { name: 'signalk-elsewhere', displayName: 'Elsewhere', installed: false },
          { name: '@mxtommy/kip', installed: true }
        ],
        recommends: [{ name: '@mxtommy/kip', installed: true }]
      }
    })
  })
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON().name)
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/signalk-needy')
  const install = page.getByRole('button', { name: 'Install' })
  await install.click()
  // Nothing is sent before the details say what comes along.
  await expect(install).toBeDisabled()
  expect(asked).toEqual([])
  answer()
  const dialog = page.getByRole('alertdialog')
  await expect(
    dialog.getByText('It needs signalk-nowhere and signalk-elsewhere, which are installed with it.')
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Install' }).click()
  await expect.poll(() => asked).toEqual(['signalk-needy'])

  const needs = page.locator('section', { has: page.getByRole('heading', { name: 'Required plugins' }) })
  await expect(needs.getByText('signalk-nowhere')).toBeVisible()
  await expect(needs.getByRole('link', { name: /^KIP.*Installed$/ })).toBeVisible()
  const goesWith = page.locator('section', { has: page.getByRole('heading', { name: 'Recommended plugins' }) })
  await expect(goesWith.getByRole('link', { name: /^KIP/ })).toBeVisible()
})

test('asks before an update from the page’s menu too', async ({ page }) => {
  const asked: { name: string; version: string }[] = []
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    await route.fulfill({ response, json: { ...store, updates: [{ name: '@mxtommy/kip', version: '99.0.0' }] } })
  })
  let answers = false
  await page.route(/\/skServer\/appstore\/plugin\/(@|%40)mxtommy\/kip$/, (route) =>
    answers
      ? route.fulfill({
          json: { name: '@mxtommy/kip', version: '99.0.0', requires: [{ name: 'signalk-nowhere', installed: false }] }
        })
      : route.fulfill({ status: 503, json: { error: 'Plugin details not available' } })
  )
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON())
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/%40mxtommy%2Fkip')
  const update = async () => {
    await page.locator('main').getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Update to 99.0.0' }).click()
  }
  await update()
  await expect(page.getByText('Couldn’t update KIP')).toBeVisible()
  expect(asked).toEqual([])

  answers = true
  await update()
  const dialog = page.getByRole('alertdialog', { name: 'Update KIP?' })
  await expect(dialog.getByText('It needs signalk-nowhere, which is installed with it.')).toBeVisible()
  expect(asked).toEqual([])
  await dialog.getByRole('button', { name: 'Update' }).click()
  await expect.poll(() => asked).toEqual([{ name: '@mxtommy/kip', version: '99.0.0' }])
})

test('waits for a slow install without offering it again', async ({ page }) => {
  // Signal K looks the plugin up before it answers, which can take a while on a boat's internet.
  const plain = { name: 'signalk-plain', version: '1.0.0' }
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    await route.fulfill({ response, json: { ...store, available: [...store.available, plain] } })
  })
  await page.route('**/skServer/appstore/plugin/signalk-plain', (route) =>
    route.fulfill({ json: { ...plain, requires: [], recommends: [] } })
  )
  let asked = 0
  let answer = () => {}
  const isAnswered = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked++
    await isAnswered
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/signalk-plain')
  const install = page.getByRole('button', { name: 'Install' })
  await install.click()
  await expect.poll(() => asked).toBe(1)
  // Longer than any limit the page could have put on it by mistake would be too slow a test, so this only holds it a while.
  await page.waitForTimeout(3000)
  await expect(install).toBeDisabled()
  await expect(page.getByText('Couldn’t install')).toHaveCount(0)
  // The menu has nothing to start another with either.
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Versions' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: /^Update/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  answer()
  await expect(install).toBeEnabled()
  expect(asked).toBe(1)
})

test('installs nothing when a plugin’s details don’t say what it needs', async ({ page }) => {
  const asked: string[] = []
  const needy = { name: 'signalk-needy', version: '1.0.0' }
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    await route.fulfill({ response, json: { ...store, available: [...store.available, needy] } })
  })
  // Each says nothing of what it needs: no answer, none the catalog knows of, and an answer about something else.
  const silent = [
    { status: 503, json: { error: 'Plugin details not available' }, says: 'Plugin details not available' },
    { status: 404, json: { error: 'Plugin not found' }, says: 'Plugin not found' },
    { json: { error: 'busy' }, says: 'Signal K answered with something else.' },
    { json: { name: 'signalk-other', version: '1.0.0', requires: [] }, says: 'Signal K answered with something else.' },
    { json: needy, says: 'Signal K answered with something else.' }
  ]
  let answer: (typeof silent)[number] | undefined = silent[0]
  await page.route('**/skServer/appstore/plugin/signalk-needy', (route) =>
    route.fulfill(answer ?? { json: { ...needy, requires: [{ name: 'signalk-nowhere', installed: false }] } })
  )
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON().name)
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/signalk-needy')
  const install = page.getByRole('button', { name: 'Install' })
  for (answer of silent) {
    const answered = page.waitForResponse('**/skServer/appstore/plugin/signalk-needy')
    await install.click()
    await answered
    await expect(page.getByText('Couldn’t install Needy').first()).toBeVisible()
    await expect(page.getByText(answer!.says).first()).toBeVisible()
    await expect(install).toBeEnabled()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect(asked).toEqual([])
  }

  // The same press once they answer.
  answer = undefined
  await install.click()
  await expect(page.getByRole('alertdialog').getByText('It needs signalk-nowhere')).toBeVisible()
  expect(asked).toEqual([])
})

test('installs at once a plugin whose details name nothing it needs', async ({ page }) => {
  const asked: string[] = []
  // The list names one, as it can for a version that is installed. The install goes by the details.
  const plain = { name: 'signalk-plain', version: '1.0.0' }
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const available = [...store.available, { ...plain, requires: ['signalk-nowhere'] }]
    await route.fulfill({ response, json: { ...store, available } })
  })
  let needs: object[] = []
  await page.route('**/skServer/appstore/plugin/signalk-plain', (route) =>
    route.fulfill({ json: { ...plain, requires: needs, recommends: [] } })
  )
  await page.route('**/skServer/appstore/install-with-deps', async (route) => {
    asked.push(route.request().postDataJSON().name)
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/signalk-plain')
  await page.getByRole('button', { name: 'Install' }).click()
  await expect.poll(() => asked).toEqual(['signalk-plain'])
  await expect(page.getByRole('alertdialog')).toHaveCount(0)

  // A newer version can need one. The page has the answer from before, and asks again at the press.
  needs = [{ name: 'signalk-nowhere', installed: false }]
  await page.getByRole('button', { name: 'Install' }).click()
  await expect(page.getByRole('alertdialog').getByText('It needs signalk-nowhere')).toBeVisible()
  expect(asked).toEqual(['signalk-plain'])
})

test('still shows the last problem after a plugin has recovered', async ({ page }) => {
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    const status = {
      id: 'udp-nmea-sender',
      statusType: 'plugin',
      type: 'status',
      message: 'Started',
      lastError: 'EADDRINUSE: port 10110 is taken',
      lastErrorTimeStamp: '2026-01-02T03:04:05.000Z'
    }
    socket.send(JSON.stringify({ type: 'PROVIDERSTATUS', data: [status] }))
  })
  await page.goto('#/plugins/%40signalk%2Fudp-nmea-plugin')
  await expect(page.getByText(/^Last problem, .*: EADDRINUSE: port 10110 is taken$/)).toBeVisible()
  await expect(page.getByText('Started', { exact: true })).toBeHidden()
})

/** A plugin of its own in the catalog, with everything the catalog can say about one. */
const detailed = async (page: Page, detail: object = {}) => {
  const picture = (color: string) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="${color}"/></svg>`)}`
  const entry = {
    name: 'signalk-detailed',
    version: '2.0.0',
    isPlugin: true,
    isWebapp: true,
    categories: ['AIS', 'Utility'],
    npmUrl: 'https://www.npmjs.com/package/signalk-detailed',
    screenshots: [picture('teal'), picture('navy')]
  }
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    await route.fulfill({ response, json: { ...store, available: [...store.available, entry] } })
  })
  await page.route('**/skServer/appstore/plugin/signalk-detailed', (route) =>
    route.fulfill({
      json: {
        ...entry,
        readme: 'It does things.',
        changelog: '## [v2.0.0](https://example.com/v2)\n\n# Highlights\n\n- Charts the fog',
        changelogFormat: 'markdown',
        indicators: {
          score: 60,
          checks: [
            { id: 'compatible', status: 'ok', title: 'Installs successfully', subtitle: 'npm install succeeded' },
            { id: 'activates', status: 'fail', title: 'Activates', subtitle: 'start() did not complete' },
            { id: 'plotter-extension', status: 'ok', title: 'Plotter extension', subtitle: 'Registers one or more' }
          ],
          rawMetrics: { stars: 12, downloadsPerWeek: 3400 }
        },
        pluginCi: {
          status: 'ok',
          commit_url: 'https://example.com/commit',
          workflow_run_url: 'https://example.com/run',
          tested_at: '2026-03-04T05:06:07Z',
          jobs: [
            { platform: 'linux-arm64', node: 24, conclusion: 'success', job_url: 'https://example.com/job/1' },
            { platform: 'linux-arm64', node: 26, conclusion: 'failure', job_url: 'https://example.com/job/2' },
            { platform: 'windows', node: 24, conclusion: 'skipped' }
          ]
        },
        ...detail
      }
    })
  )
  await page.goto('#/plugins/signalk-detailed')
}

test('says what kind of plugin it is, and links to its package', async ({ page }) => {
  await detailed(page)
  const details = page.locator('section', { has: page.getByRole('heading', { name: 'Details' }) })
  await expect(details.getByText('Plugin with an app')).toBeVisible()
  await expect(details.getByText('AIS, Utility')).toBeVisible()
  await expect(details.getByRole('link', { name: 'signalk-detailed' })).toHaveAttribute(
    'href',
    'https://www.npmjs.com/package/signalk-detailed'
  )
  await expect(page.getByText(/These details were saved/)).toBeHidden()
})

test('shows only the README at an address of its own, for the phone apps', async ({ page }) => {
  await detailed(page, {
    readme: `# Detailed\n\nIt does things.\n\n![Chart](docs/chart.png)\n\n| ${'Wide | '.repeat(40)}\n|${' --- |'.repeat(40)}`,
    githubUrl: 'https://github.com/example/detailed'
  })
  await page.route('https://raw.githubusercontent.com/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'
    })
  )
  // The apps open every page about plugins where versions up to 0.1.0 have it.
  await page.goto('#/addons/signalk-detailed/readme')
  await expect(page).toHaveURL(/#\/plugins\/signalk-detailed\/readme$/)
  await expect(page).toHaveTitle('Detailed · Signal K')
  await expect(page.getByText('It does things.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Chart' })).toHaveAttribute(
    'src',
    'https://raw.githubusercontent.com/example/detailed/HEAD/docs/chart.png'
  )
  for (const around of ['navigation', 'heading', 'button'] as const) await expect(page.getByRole(around)).toHaveCount(0)
  await page.setViewportSize({ width: 320, height: 600 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

  // Out of reach of the internet, the server lists only what is installed, and still has the README it saved.
  await page.route('**/skServer/appstore/available/', (route) =>
    route.fulfill({ json: { available: [], installed: [], installing: [], updates: [], storeAvailable: false } })
  )
  await page.reload()
  await expect(page.getByText('It does things.')).toBeVisible()
})

test('says when the details are ones the server saved earlier', async ({ page }) => {
  await detailed(page, { fromCache: true, storeAvailable: false, fetchedAt: Date.UTC(2026, 0, 2, 12) })
  await expect(page.getByText(/These details were saved on January 2, 2026/)).toBeVisible()
})

test('fills the screen with a screenshot, and moves between them', async ({ page }) => {
  await detailed(page)
  await page.getByRole('button', { name: 'Screenshot 2 of Detailed' }).click()
  const viewer = page.getByRole('dialog', { name: 'Screenshots of Detailed' })
  const first = viewer.getByRole('img', { name: 'Screenshot 1 of Detailed' })
  const second = viewer.getByRole('img', { name: 'Screenshot 2 of Detailed' })
  // It opens on the one that was pressed.
  await expect(second).toBeInViewport()
  await expect(first).not.toBeInViewport()
  await viewer.getByRole('button', { name: 'Previous screenshot' }).click()
  await expect(first).toBeInViewport()
  await expect(second).not.toBeInViewport()
  await page.keyboard.press('ArrowRight')
  // All the way there, so the wheel doesn't turn while it is still moving.
  await expect(second).toBeInViewport({ ratio: 0.99 })
  await second.hover()
  await page.mouse.wheel(0, -120)
  await expect(first).toBeInViewport({ ratio: 0.99 })
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
})

test('shows what changed in each version', async ({ page }) => {
  await detailed(page)
  await page.getByRole('link', { name: 'What’s new' }).click()
  await expect(page.getByRole('heading', { name: 'What’s new' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'v2.0.0' })).toBeVisible()
  // A heading the author gave their notes isn't taken for the page's title.
  await expect(page.getByRole('heading', { name: 'Highlights' })).toBeVisible()
  await expect(page.getByText('Charts the fog')).toBeVisible()
})

test('a README’s links to its own headings scroll there, and Back still leaves the page', async ({ page }) => {
  const long = 'Something to read.\n\n'.repeat(60)
  await detailed(page, { readme: `[Wiring](#wiring)\n\n${long}## Wiring\n\n${long}` })
  await page.goto('#/plugins')
  await page.goto('#/plugins/signalk-detailed')
  const address = page.url()
  const link = page.getByRole('link', { name: 'Wiring' })
  const heading = page.getByRole('heading', { name: 'Wiring' })
  await expect(heading).not.toBeInViewport()
  await link.click()
  await expect(heading).toBeInViewport({ ratio: 1 })
  // Under the page's bar, and not behind it.
  const bar = (await page.locator('[data-page-bar]').boundingBox())!
  const gap = (await heading.boundingBox())!.y - bar.y - bar.height
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThan(50)
  expect(page.url()).toBe(address)
  await page.goBack()
  await expect(page).toHaveURL(/#\/plugins$/)
})

test('leaves out What’s new and Checks when the catalog has neither', async ({ page }) => {
  await detailed(page, {
    changelog: '2.0.0\n1.0.0',
    changelogFormat: 'synthesized',
    indicators: undefined,
    pluginCi: undefined
  })
  await expect(page.getByText('It does things.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'What’s new' })).toBeHidden()
  await expect(page.getByRole('link', { name: 'Checks' })).toBeHidden()
  await page.goto('#/plugins/signalk-detailed/changes')
  await expect(page.getByText('No release notes')).toBeVisible()
  await page.goto('#/plugins/signalk-detailed/checks')
  await expect(page.getByText('No checks')).toBeVisible()
})

test('shows how much a plugin is used when that is all the catalog has', async ({ page }) => {
  await detailed(page, { indicators: { rawMetrics: { stars: 12 } }, pluginCi: undefined })
  await page.getByRole('link', { name: 'Checks' }).click()
  const numbers = page.locator('section', { has: page.getByRole('heading', { name: 'Statistics' }) })
  await expect(numbers.getByText('12')).toBeVisible()
  await expect(page.getByText('No checks')).toBeHidden()
})

test('still says how the checks went when the details can’t be loaded', async ({ page }) => {
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const checks = ['compatible', 'loads', 'activates'].map((id) => ({ id, status: id === 'loads' ? 'fail' : 'ok' }))
    const lost = { name: 'signalk-lost', version: '1.0.0', indicators: { checks } }
    await route.fulfill({ response, json: { ...store, available: [...store.available, lost] } })
  })
  await page.route('**/skServer/appstore/plugin/signalk-lost', (route) =>
    route.fulfill({ status: 404, json: { error: 'Plugin not found' } })
  )
  await page.goto('#/plugins/signalk-lost')
  const details = page.locator('section', { has: page.getByRole('heading', { name: 'Details' }) })
  await expect(details.getByText('Problems found')).toBeVisible()
  // Nothing to open, so it isn't a link.
  await expect(page.getByRole('link', { name: /Checks/ })).toBeHidden()
})

test('says so when only the server has looked at a plugin', async ({ page }) => {
  // What the server sends for a package the registry doesn't know: its own reading, and no test results.
  const checks = [
    { id: 'tests-pass', status: 'warn', title: 'Plugin test suite', subtitle: 'Unable to determine', unknown: true },
    { id: 'documentation', status: 'warn', title: 'Documentation coverage', subtitle: 'README is present but brief' }
  ]
  await detailed(page, { indicators: { score: 50, checks, rawMetrics: {} }, pluginCi: undefined })
  await page.getByRole('link', { name: 'Checks' }).click()
  await expect(page.getByText(/hasn’t tried Detailed yet/)).toBeVisible()
  await expect(page.getByText('README is present but brief')).toBeVisible()
  await expect(page.getByText('Not known')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The author’s tests' })).toBeHidden()
})

test('waits for the catalog before saying a plugin can’t be found', async ({ page }) => {
  await detailed(page, { fromCache: true, storeAvailable: false, fetchedAt: Date.UTC(2026, 0, 2, 12) })
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  // Added last, so it runs first and then hands over to the route that adds the plugin.
  await page.route('**/skServer/appstore/available/', async (route) => {
    await held
    await route.fallback()
  })
  await page.goto('#/plugins/signalk-detailed/checks')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Checks' })).toBeVisible()
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible()
  await expect(page.getByText('Not found')).toBeHidden()
  release()
  await expect(page.getByText('It didn’t start with its default settings')).toBeVisible()
  // Saved details say so here too, not only on About.
  await expect(page.getByText(/These details were saved on January 2, 2026/)).toBeVisible()
})

test('shows what automatic tests found', async ({ page }) => {
  await detailed(page)
  await page.getByRole('link', { name: 'Checks' }).click()
  await expect(page.getByRole('heading', { name: 'Checks' })).toBeVisible()
  // Plain words for the checks this UI knows, and the registry's own for the rest.
  await expect(page.getByText('npm installed it without errors')).toBeVisible()
  await expect(page.getByText('It didn’t start with its default settings')).toBeVisible()
  await expect(page.getByText('Registers one or more')).toBeVisible()

  const tests = page.locator('section', { has: page.getByRole('heading', { name: 'The author’s tests' }) })
  await expect(tests.getByText('March 4, 2026')).toBeVisible()
  await expect(tests.getByText('Linux on ARM, such as a Raspberry Pi')).toBeVisible()
  await expect(tests.getByRole('link', { name: 'passed Node 24' })).toHaveAttribute('href', 'https://example.com/job/1')
  await expect(tests.getByRole('link', { name: 'failed Node 26' })).toBeVisible()
  await expect(tests.getByText('Node 24, skipped')).toBeVisible()

  const numbers = page.locator('section', { has: page.getByRole('heading', { name: 'Statistics' }) })
  await expect(numbers.getByText('3,400')).toBeVisible()
  await expect(numbers.getByText('Open issues')).toBeHidden()
})

test('says which plugins are no longer maintained, and searches inside a category', async ({ page }) => {
  await page.route('**/skServer/appstore/available/', async (route) => {
    const response = await route.fetch()
    const store = await response.json()
    const abandoned = {
      name: 'signalk-abandoned',
      displayName: 'Given Up On',
      version: '1.0.0',
      categories: ['AIS'],
      deprecated: true
    }
    const kept = { name: 'signalk-looked-after', displayName: 'Looked After', version: '1.0.0', categories: ['AIS'] }
    const giveUp = (e: { name: string }) => (e.name === '@signalk/udp-nmea-plugin' ? { ...e, deprecated: true } : e)
    await route.fulfill({
      response,
      json: { ...store, available: [...store.available, abandoned, kept], installed: store.installed.map(giveUp) }
    })
  })
  await page.goto('#/plugins/add/category/2')
  const row = (name: string) => page.getByRole('link', { name })
  await expect(row('Given Up On').getByLabel('Has a problem')).toBeVisible()
  await expect(row('Looked After')).toBeVisible()
  await expect(row('Looked After').getByLabel('Has a problem')).toBeHidden()

  await page.getByLabel('Search AIS and radar').fill('given')
  await expect(row('Given Up On')).toBeVisible()
  await expect(row('Looked After')).toBeHidden()
  // A word from the category's own name doesn't match everything in it.
  await page.getByLabel('Search AIS and radar').fill('radar')
  await expect(row('Given Up On')).toBeHidden()
  // Something that is in the catalog, but in another category.
  await page.getByLabel('Search AIS and radar').fill('anchor alarm')
  await expect(page.getByText('Nothing in AIS and radar matches “anchor alarm”')).toBeVisible()
  await page.getByRole('link', { name: 'Search all plugins' }).click()
  await expect(row(PLUGIN.name).first()).toBeVisible()

  // The list of every one can be searched too.
  await page.goto('#/plugins/add/all')
  await expect(row('Looked After')).toBeVisible()
  await page.getByLabel('Search all plugins').fill('given')
  await expect(row('Given Up On')).toBeVisible()
  await expect(row('Looked After')).toBeHidden()

  // One that is already installed says both, in the catalog and in the list people manage theirs from.
  await page.goto('#/plugins/add?q=udp+nmea0183+sender')
  await expect(row('UDP NMEA0183 Sender').getByLabel('Has a problem')).toBeVisible()
  await expect(row('UDP NMEA0183 Sender')).toContainText('Installed')
  // It counts as a problem there, but not one to act on, so the mark stays gray.
  await page.goto('#/plugins?show=problems')
  await expect(row('UDP NMEA0183 Sender').getByLabel('Has a problem')).not.toHaveClass(/text-destructive/)
  // Its page is where it says what the problem is.
  await row('UDP NMEA0183 Sender').click()
  await expect(page.getByText('No longer maintained.')).toBeVisible()
})

test('opens what an address from an earlier release was for', async ({ page }) => {
  await page.goto('#/')
  await expect(page.getByRole('link', { name: 'Plugins' })).toBeVisible()
  await page.goto('#/addons/%40signalk%2Fudp-nmea-plugin/log')
  await expect(page).toHaveURL(/#\/plugins\/%40signalk%2Fudp-nmea-plugin\/log$/)
  await expect(page.getByRole('heading', { name: / log$/, level: 1 })).toBeVisible()
  // Back leaves it, and isn't sent forward again.
  await page.goBack()
  await expect(page).toHaveURL(/#\/$/)

  await page.goto('#/addons?q=udp')
  await expect(page).toHaveURL(/#\/plugins\?q=udp$/)
  await expect(page.getByLabel('Search installed plugins')).toHaveValue('udp')

  await page.goto('#/settings/features?setting=addons_applicationData')
  await expect(page).toHaveURL(/setting=plugins_applicationData$/)
  await expect(page.getByRole('switch', { name: 'App data storage' })).toBeInViewport()
  await expect(page.locator('main div:focus')).toContainText('App data storage')
})

test('goes up from a page a link opened, also after searching it', async ({ page }) => {
  await page.goto('#/plugins/add/all')
  const search = page.getByLabel('Search all plugins')
  await search.fill('anchor')
  await expect(page).toHaveURL(/q=anchor/)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'Install a plugin', level: 1 })).toBeVisible()

  // Opened from another page, it goes back there with its search.
  await search.fill('tides')
  await page.getByRole('link', { name: /tides/i }).first().click()
  await expect(page).not.toHaveURL(/q=/)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(search).toHaveValue('tides')
})

test('has no Enabled switch for a plugin that can’t run', async ({ page }) => {
  // What the server says of a WebAssembly plugin while WebAssembly is disabled. It takes no options for it.
  // The server lists its keywords, and one with a settings screen of its own would save from there.
  const wind = {
    id: 'wind',
    packageName: 'wind',
    name: 'Wind',
    version: '1.0.0',
    type: 'wasm',
    state: 'disabled',
    keywords: ['signalk-plugin-configurator']
  }
  await page.route('**/skServer/plugins', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: [...(await response.json()), { ...wind, data: {} }] })
  })
  await page.goto('#/plugins/wind')
  await expect(page.getByText('This plugin can’t run, because WebAssembly is disabled on this server.')).toBeVisible()
  await expect(page.getByRole('switch')).toHaveCount(0)
  await expect(page.getByText('No settings')).toBeVisible()
  // Its log is there to read, without what would be saved as the plugin's options.
  await page.getByRole('link', { name: 'Log' }).click()
  await expect(page.getByRole('switch', { name: 'Show the whole server log' })).toBeVisible()
  await expect(page.getByRole('switch')).toHaveCount(1)
  await page.goBack()

  // The same plugin where it can run.
  await page.unroute('**/skServer/plugins')
  await page.route('**/skServer/plugins', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: [...(await response.json()), { ...wind, state: 'running', data: {} }] })
  })
  await page.reload()
  await expect(page.getByRole('switch', { name: 'Wind enabled' })).toBeVisible()
  // Signal K keeps no data log for a WebAssembly plugin, so its log page doesn't offer one.
  await page.getByRole('link', { name: 'Log' }).click()
  await expect(page.getByRole('switch', { name: 'Debug logging' })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Keep a data log' })).toHaveCount(0)
})

test('sets up a plugin that saved null as its settings, as one that has none', async ({ page }) => {
  const tides = {
    id: 'tides',
    packageName: 'tides',
    name: 'Tides',
    version: '1.0.0',
    schema: { type: 'object', required: ['station'], properties: { station: { type: 'string', title: 'Station' } } },
    // What the server answers with after a plugin saved null as its settings.
    data: { enabled: false, configuration: null }
  }
  let saved: unknown
  await page.route('**/skServer/plugins', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: [...(await response.json()), tides] })
  })
  await page.route('**/skServer/plugins/tides/config', async (route) => {
    saved = route.request().postDataJSON()
    await route.fulfill({ json: {} })
  })
  await page.goto('#/plugins/tides')
  await page.getByRole('switch', { name: 'Tides enabled' }).click()
  await expect(page.getByText('Fill in the settings first')).toBeVisible()
  expect(saved).toBeUndefined()

  await page.getByLabel('Station').fill('Seattle')
  await page.getByRole('button', { name: 'Save and enable' }).click()
  await expect.poll(() => saved).toEqual({ enabled: true, configuration: { station: 'Seattle' } })
})
