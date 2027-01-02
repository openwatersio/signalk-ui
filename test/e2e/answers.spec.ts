import { expect, test, type Page } from '../fixtures'
import { askToRestart } from '../account'

// Something between this UI and Signal K, such as a proxy with its sign-in page, can answer a save with a 200 of its own.
// Nothing here reaches the server, so what was there is still there afterwards.

const ELSE = 'Signal K answered with something else.'

/** Has something else answer every write to an address, and lists what was sent there. */
async function answerInstead(page: Page, address: string) {
  const sent: string[] = []
  await page.route(address, (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    sent.push(route.request().method())
    return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>Sign in</title>' })
  })
  return sent
}

async function isRefused(page: Page, title: string) {
  const messages = page.getByRole('region', { name: 'Messages' })
  await expect(messages).toContainText(title)
  await expect(messages).toContainText(ELSE)
}

const save = (page: Page) => page.getByRole('button', { name: 'Save' })

const noRestart = (page: Page) =>
  expect(page.getByRole('status').filter({ hasText: /^Restart Signal K (yourself )?to finish/ })).toHaveCount(0)

test('stops looking for connections when the search didn’t start', async ({ page }) => {
  let answer = () => {}
  const isReady = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/skServer/runDiscovery', async (route) => {
    await isReady
    return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>Sign in</title>' })
  })
  await page.goto('#/settings/connections/new')
  const found = page.getByRole('heading', { name: 'Discovered connections' })
  await expect(found).toBeVisible()
  answer()
  // Sooner than a search would take. Nobody asked for it, so nothing says so.
  await expect(found).toHaveCount(0, { timeout: 3000 })
})

test('keeps what was typed about the boat', async ({ page }) => {
  await answerInstead(page, '**/skServer/vessel')
  await page.goto('#/settings/boat')
  await page.getByLabel('Name').fill('Sanderling')
  await save(page).click()
  await isRefused(page, 'Couldn’t save')
  await expect(page.getByLabel('Name')).toHaveValue('Sanderling')
  await expect(save(page)).toBeVisible()
})

test('keeps a server setting, and asks for no restart', async ({ page }) => {
  await answerInstead(page, '**/skServer/settings')
  await page.goto('#/settings/network')
  const compress = page.getByRole('switch', { name: 'Compress live data' })
  await compress.click()
  await save(page).click()
  await isRefused(page, 'Couldn’t save')
  await expect(compress).toBeChecked()
  await expect(save(page)).toBeVisible()
  await noRestart(page)
})

test('keeps a security setting, and asks for no restart', async ({ page }) => {
  await answerInstead(page, '**/skServer/security/config')
  await page.goto('#/settings/security')
  await page.getByLabel('Allowed websites').fill('https://example.com')
  await save(page).click()
  await isRefused(page, 'Couldn’t save')
  await expect(page.getByLabel('Allowed websites')).toHaveValue('https://example.com')
  await noRestart(page)
})

test('doesn’t say that security will be disabled or enabled', async ({ page }) => {
  await answerInstead(page, '**/skServer/disableSecurity')
  await answerInstead(page, '**/skServer/enableSecurity')
  await page.goto('#/settings/security')
  await page.getByRole('button', { name: 'Disable security' }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByLabel('Password').fill('admin')
  await dialog.getByRole('button', { name: 'Disable' }).click()
  await expect(dialog.getByRole('alert')).toHaveText(ELSE)
  await noRestart(page)

  let hasBackup = true
  await page.route('**/skServer/security/hasBackup', (route) => route.fulfill({ json: { hasBackup } }))
  await page.route('**/skServer/loginStatus', (route) =>
    route.fulfill({ json: { status: 'notLoggedIn', authenticationRequired: false } })
  )
  await page.reload()
  await page.getByLabel('Username').fill('skipper')
  await page.getByLabel('Password').fill('rope')
  await page.getByRole('button', { name: 'Enable security' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(ELSE)
  await expect(page.getByLabel('Username')).toHaveValue('skipper')
  await noRestart(page)

  hasBackup = false
  await page.reload()
  await page.getByLabel('Username').fill('skipper')
  await page.getByLabel('Password').fill('rope')
  await page.getByRole('button', { name: 'Enable security' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(ELSE)
  await expect(page.getByLabel('Username')).toHaveValue('skipper')
  await noRestart(page)
})

test('keeps a new user, and a change to one', async ({ page }) => {
  await page.route('**/skServer/security/users', (route) =>
    route.fulfill({
      json: [
        { userId: 'admin', type: 'admin' },
        { userId: 'deckhand', type: 'readonly' }
      ]
    })
  )
  const sent = await answerInstead(page, '**/skServer/security/users/*')
  await page.goto('#/settings/users/new')
  await page.getByLabel('Username').fill('cook')
  await page.getByLabel('Password').fill('rope')
  await page.getByRole('combobox', { name: 'Permission' }).click()
  await page.getByRole('option', { name: 'Read and write' }).click()
  await page.getByRole('button', { name: 'Add user' }).click()
  await isRefused(page, 'Couldn’t add them')
  await expect(page.getByLabel('Username')).toHaveValue('cook')
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click()

  await page.goto('#/settings/users/deckhand')
  await page.getByLabel('New password').fill('knot')
  await save(page).click()
  await isRefused(page, 'Couldn’t save')
  await expect(page.getByLabel('New password')).toHaveValue('knot')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Remove user' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await isRefused(page, 'Couldn’t remove them')
  await expect(page).toHaveURL(/\/users\/deckhand$/)
  expect(sent).toEqual(['POST', 'PUT', 'DELETE'])
})

test('keeps a change to a device, and the device', async ({ page }) => {
  await page.route('**/skServer/security/devices', (route) =>
    route.fulfill({ json: [{ clientId: 'helm', description: 'Helm display', permissions: 'readonly' }] })
  )
  const sent = await answerInstead(page, '**/skServer/security/devices/helm')
  await page.goto('#/settings/devices/helm')
  const description = page.getByRole('textbox')
  await description.fill('Chart table')
  await save(page).click()
  await isRefused(page, 'Couldn’t save')
  await expect(description).toHaveValue('Chart table')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Remove device' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await isRefused(page, 'Couldn’t remove it')
  await expect(page).toHaveURL(/\/devices\/helm$/)
  expect(sent).toEqual(['PUT', 'DELETE'])
})

test('says that a request for access wasn’t answered', async ({ page }) => {
  await page.route('**/skServer/security/access/requests', (route) =>
    route.fulfill({
      json: [
        {
          accessIdentifier: 'plotter',
          accessDescription: 'Chart plotter',
          requestId: 'one',
          permissions: 'readonly',
          ip: '10.0.0.8'
        }
      ]
    })
  )
  const sent = await answerInstead(page, '**/skServer/security/access/requests/plotter/*')
  await page.goto('#/notifications')
  await page.getByRole('button', { name: 'Approve' }).click()
  await isRefused(page, 'Couldn’t answer it')
  await page.getByRole('button', { name: 'Deny' }).click()
  await expect.poll(() => sent).toEqual(['PUT', 'PUT'])
})

test('keeps the order of sources', async ({ page }) => {
  await answerInstead(page, '**/skServer/priorities')
  await page.goto('#/settings/priority')
  const delay = page.getByLabel('Delay (seconds)')
  await delay.fill('45')
  await save(page).click()
  await isRefused(page, 'Couldn’t save')
  await expect(delay).toHaveValue('45')
  await expect(save(page)).toBeVisible()
})

test('keeps the name typed for a source', async ({ page }) => {
  await answerInstead(page, '**/skServer/sourceAliases')
  await page.goto('#/settings/connections/nmea0183-sample-data/devices/II')
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Masthead')
  await save(page).click()
  await isRefused(page, 'Couldn’t save')
  await expect(name).toHaveValue('Masthead')
  await expect(page.getByRole('heading', { name: 'Masthead' })).toHaveCount(0)
})

test('keeps a plugin’s settings, and whether it is on', async ({ page }) => {
  const sent = await answerInstead(page, '**/skServer/plugins/udp-nmea-sender/config')
  await page.goto('#/plugins/%40signalk%2Fudp-nmea-plugin')
  const enabled = page.getByRole('switch', { name: 'Enabled' })
  const wasOn = await enabled.isChecked()
  await enabled.click()
  await isRefused(page, 'Couldn’t save')
  await expect(enabled).toBeChecked({ checked: wasOn })

  const form = page.locator('form')
  await form.getByRole('button', { name: 'Add' }).click()
  const address = form.getByRole('textbox').first()
  await address.fill('10.0.0.9')
  await save(page).click()
  await expect.poll(() => sent).toEqual(['POST', 'POST'])
  await expect(address).toHaveValue('10.0.0.9')
  await expect(save(page)).toBeVisible()
})

test('says that a plugin’s own settings screen wasn’t saved', async ({ page }) => {
  const sent = await answerInstead(page, '**/skServer/plugins/*/config')
  await page.goto('#/plugins/%40signalk%2Fapp-dock')
  const panel = page.frameLocator('iframe')
  await panel.getByRole('spinbutton').first().fill('64')
  await panel.getByRole('button', { name: 'Save Configuration' }).click()
  await isRefused(page, 'Couldn’t save')
  await expect(panel.getByRole('spinbutton').first()).toHaveValue('64')
  // The screen waits for the answer too, and has words of its own for it.
  const saved = panel.getByText(/Configuration saved/)
  // Looked at once, since the words leave by themselves.
  expect(await saved.count()).toBe(0)
  expect(sent).toEqual(['POST'])
  await page.route('**/skServer/plugins/*/config', (route) => {
    const id = decodeURIComponent(route.request().url().split('/').at(-2)!)
    return route.fulfill({ json: `Saved configuration for plugin ${id}` })
  })
  await panel.getByRole('button', { name: 'Save Configuration' }).click()
  await expect(saved.first()).toBeVisible()
})

test('says that what answered a backup wasn’t Signal K', async ({ page }) => {
  await answerInstead(page, '**/skServer/validateBackup')
  await page.goto('#/settings/backups')
  await page
    .getByLabel('Backup file')
    .setInputFiles({ name: 'signalk-1.backup', mimeType: 'application/zip', buffer: Buffer.from('PK') })
  await isRefused(page, 'Couldn’t read that backup')
})

test('reads no backup from a list of something else', async ({ page }) => {
  await page.route('**/skServer/validateBackup', (route) => route.fulfill({ json: [{ error: 'Sign in' }] }))
  await page.goto('#/settings/backups')
  await page
    .getByLabel('Backup file')
    .setInputFiles({ name: 'signalk-1.backup', mimeType: 'application/zip', buffer: Buffer.from('PK') })
  await isRefused(page, 'Couldn’t read that backup')
})

test('keeps what was chosen to restore, and says it didn’t start', async ({ page }) => {
  await page.route('**/skServer/validateBackup', (route) =>
    route.fulfill({ contentType: 'text/plain', body: '["settings.json","security.json"]' })
  )
  await answerInstead(page, '**/skServer/restore')
  await page.goto('#/settings/backups')
  await page
    .getByLabel('Backup file')
    .setInputFiles({ name: 'signalk-1.backup', mimeType: 'application/zip', buffer: Buffer.from('PK') })
  await page.getByRole('checkbox').first().click()
  await page.getByRole('button', { name: 'Restore' }).click()
  await isRefused(page, 'Couldn’t restore it')
  await expect(page.getByRole('checkbox').first()).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
})

test('follows a restore that goes on without an answer', async ({ page }) => {
  let say = (_data: object) => {}
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    socket.connectToServer()
    say = (data) => socket.send(JSON.stringify({ type: 'RESTORESTATUS', from: 'signalk-server', data }))
  })
  await page.route('**/skServer/validateBackup', (route) =>
    route.fulfill({ contentType: 'text/plain', body: '["settings.json"]' })
  )
  await answerInstead(page, '**/skServer/restore')
  await page.goto('#/settings/backups')
  const choose = page.getByLabel('Backup file')
  await choose.setInputFiles({ name: 'signalk-1.backup', mimeType: 'application/zip', buffer: Buffer.from('PK') })
  const restore = page.getByRole('button', { name: 'Restore' })
  await restore.click()
  await isRefused(page, 'Couldn’t restore it')
  await expect(restore).toBeEnabled()

  say({ state: 'Installing Plugins', message: '', percentComplete: 100 })
  await expect(page.getByText('Installing Plugins · 100%')).toBeVisible()
  await expect(restore).toBeDisabled()
  // Another page shows it too, and starts no second one.
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('link', { name: /^Backups/ }).click()
  await expect(page.getByText('Installing Plugins · 100%')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Choose a backup' })).toHaveCount(0)
  say({ state: 'error', message: 'No space left', percentComplete: '-' })
  await expect(page.getByRole('button', { name: 'Choose a backup' })).toBeVisible()

  await choose.setInputFiles({ name: 'signalk-1.backup', mimeType: 'application/zip', buffer: Buffer.from('PK') })
  await restore.click()
  await expect(restore).toBeEnabled()
  // Signal K tells how the last one ended again when it is connected to again.
  const done = { state: 'Complete', message: 'Please restart', percentComplete: 100 }
  say(done)
  await expect(page.getByText(/^Restart Signal K to finish/)).toBeVisible()
  await expect(restore).toBeEnabled()
  say({ state: 'Installing Plugins', message: '', percentComplete: 100 })
  await expect(restore).toBeDisabled()
  say(done)
  await expect(page.getByText('Restored. Restart Signal K to use it.')).toBeVisible()
})

test('shows what Signal K did when its answer was lost', async ({ page }) => {
  const cook = '/skServer/security/users/cook'
  await page.route(`**${cook}`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    await route.fetch()
    return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>Sign in</title>' })
  })
  try {
    await page.goto('#/settings/users')
    const row = page.getByRole('link', { name: /^cook/ })
    await expect(page.getByRole('link', { name: /^admin/ })).toBeVisible()
    expect(await row.count()).toBe(0)
    await page.getByRole('link', { name: 'Add user' }).click()
    await page.getByLabel('Username').fill('cook')
    await page.getByLabel('Password').fill('rope')
    await page.getByRole('button', { name: 'Add user' }).click()
    await isRefused(page, 'Couldn’t add them')
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click()
    await expect(row).toBeVisible()
  } finally {
    await page.request.delete(cook)
  }
})

test('says that the server log wasn’t cleared', async ({ page }) => {
  await answerInstead(page, '**/skServer/log')
  await page.goto('#/settings/server-log')
  await page.getByRole('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Clear the log' }).click()
  await expect(page.getByRole('region', { name: 'Messages' })).toContainText(ELSE)
})

for (const [name, address] of [
  ['Keep logging after a restart', 'rememberDebug'],
  ['signalk-server:api:course', 'debug']
])
  test(`says that debug logging wasn’t changed, with ${address}`, async ({ page }) => {
    await answerInstead(page, `**/skServer/${address}`)
    await page.goto('#/settings/server-log/detail')
    await page.getByRole('switch', { name, exact: true }).click()
    await isRefused(page, 'Couldn’t change it')
  })

test('says that Signal K wasn’t restarted', async ({ page }) => {
  await answerInstead(page, '**/skServer/restart')
  await askToRestart(page)
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
  await isRefused(page, 'Couldn’t restart Signal K')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})
