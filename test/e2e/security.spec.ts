import fs from 'node:fs'
import path from 'node:path'
import { expect, request, test, type Page } from '../fixtures'
import { SETTINGS, SIGNED_IN } from '../signalk'
import { SERVER_URL } from '../ports'

const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 })
const turnOff = (page: Page) => page.getByRole('button', { name: 'Disable security' })
const dialog = (page: Page) => page.getByRole('alertdialog', { name: 'Disable security?' })

interface Login {
  authenticationRequired?: boolean
  securityWasEnabled?: boolean
}

/** Signal K as it is, whoever is asking. */
async function login(): Promise<Login | undefined> {
  const api = await request.newContext({ baseURL: SERVER_URL })
  try {
    return (await (await api.get('/skServer/loginStatus')).json()) as Login
  } catch {
    return undefined
  } finally {
    await api.dispose()
  }
}
const isOn = async () => (await login())?.authenticationRequired

/** As someone at the boat's computer does, since Signal K won't with security off. */
async function restartByHand(on: boolean) {
  const file = path.resolve(path.dirname(SETTINGS), '../server.pid')
  const pid = fs.readFileSync(file, 'utf8')
  process.kill(Number(pid), 'SIGTERM')
  await expect.poll(() => fs.readFileSync(file, 'utf8'), { timeout: 45_000 }).not.toBe(pid)
  await expect.poll(isOn, { timeout: 45_000 }).toBe(on)
}

test('turns security off, and back on with the same people', async ({ page, browser }) => {
  test.setTimeout(180_000)
  const crew = '/skServer/security/users/crew'
  expect(await page.request.post(crew, { data: { type: 'readonly', password: 'crew-password' } })).toBeOK()
  const ask = (clientId: string, description: string) =>
    page.request.post('/signalk/v1/access/requests', { data: { clientId, description, permissions: 'readonly' } })
  await ask('helm', 'Helm display')
  const approve = '/skServer/security/access/requests/helm/approved'
  expect(await page.request.put(approve, { data: { permissions: 'readonly', expiration: 'NEVER' } })).toBeOK()
  await ask('late', 'Late display')
  try {
    // Other admins have pages open, and have yet to hear of it.
    const others = await Promise.all([1, 2, 3].map(() => page.context().newPage()))
    const [saving, adding, denying] = others as [Page, Page, Page]
    await saving.goto('./#/settings/security')
    await saving.getByLabel('Allowed websites').fill('https://example.com')
    await adding.goto('./#/settings/users/new')
    await adding.getByLabel('Username').fill('late')
    await adding.getByLabel('Password').fill('a-password')
    await denying.goto('./#/notifications')
    const deny = denying.getByRole('group', { name: 'Late display wants access' }).getByRole('button', { name: 'Deny' })
    await expect(deny).toBeVisible()

    await page.goto('#/settings/security')
    await turnOff(page).click()
    await dialog(page).getByLabel('Password').fill('wrong')
    await dialog(page).getByRole('button', { name: 'Disable' }).click()
    await expect(dialog(page).getByRole('alert')).toHaveText('That password isn’t right.')
    expect(await isOn()).toBe(true)

    await dialog(page).getByLabel('Password').fill('admin')
    await dialog(page).getByRole('button', { name: 'Disable' }).click()
    const waiting = page.getByText('Security will be disabled when Signal K restarts')
    await expect(waiting).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    await saving.getByRole('button', { name: 'Save' }).click()
    await adding.getByRole('button', { name: 'Add user' }).last().click()
    await deny.click()
    for (const other of others) {
      await expect(other.getByText('Signal K has to restart first.')).toBeVisible()
      await other.close()
    }
    // It still knows them.
    expect((await page.request.get('/skServer/loginStatus')).status()).toBe(200)
    // From the server, so it's the same after a reload and for another admin.
    await page.reload()
    await expect(waiting).toBeVisible()
    await expect(page.getByRole('switch')).toHaveCount(0)
    for (const where of ['users', 'users/new', 'devices']) {
      await page.goto(`#/settings/${where}`)
      await expect(waiting).toBeVisible()
      await expect(page.getByRole('link', { name: 'Add user' })).toHaveCount(0)
    }

    await page.goto('#/settings/security')
    const bar = page.getByRole('status').filter({ hasText: /^Restart Signal K to finish/ })
    await expect(bar).toContainText('Security')
    await bar.getByRole('button', { name: 'Restart' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
    await expect(heading(page, 'Security is disabled')).toBeVisible({ timeout: 60_000 })
    await expect(bar).toHaveCount(0)

    // Someone who never signed in can't bring it back without the password of an earlier admin.
    const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const theirs = await stranger.newPage()
    await theirs.goto('./#/settings/security')
    for (const [username, password] of [
      ['admin', 'wrong'],
      ['crew', 'crew-password']
    ]) {
      await theirs.getByLabel('Username').fill(username!)
      await theirs.getByLabel('Password').fill(password!)
      await theirs.getByRole('button', { name: 'Enable security' }).click()
      await expect(theirs.getByRole('alert')).toHaveText('Invalid username or password')
      expect((await login())?.securityWasEnabled).toBe(false)
    }
    // Another site can't change a boat without security through the page's own address: its request goes on as its own,
    // and Signal K refuses it.
    const elsewhere = await stranger.request.post('/skServer/enableSecurity', {
      headers: { origin: 'http://elsewhere.example' },
      data: { restore: true, username: 'admin', password: 'wrong' }
    })
    expect(elsewhere.status()).toBe(403)
    expect(await elsewhere.text()).toBe('Cross-origin requests require security or an allowed origin')
    await stranger.close()

    await page.getByRole('button', { name: 'Start over with a new admin' }).click()
    await expect(page.getByRole('switch', { name: 'Allow anyone to view data' })).toBeVisible()
    await page.getByRole('button', { name: 'Use an earlier admin' }).click()
    await page.getByLabel('Username').fill('admin')
    await page.getByLabel('Password').fill('admin')
    await page.getByRole('button', { name: 'Enable security' }).click()
    await expect(page.getByText('Security will be enabled when Signal K restarts')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Security will be enabled when Signal K restarts')).toBeVisible()

    await restartByHand(true)
    // The session from before is good again.
    await expect(turnOff(page)).toBeVisible({ timeout: 45_000 })
    await page.goto('#/settings/users')
    await expect(page.getByRole('link', { name: /^admin \(you\)/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /^crew/ })).toBeVisible()
    await page.goto('#/settings/devices')
    await expect(page.getByRole('link', { name: /^Helm display/ })).toBeVisible()
  } finally {
    // Whether or not the test got that far, the next one needs security on.
    const users = async () => {
      const answer = await page.request.get('/skServer/security/users').catch(() => undefined)
      return answer?.ok() ? ((await answer.json()) as unknown[]).length : 0
    }
    await expect.poll(isOn, { timeout: 60_000 }).toBeDefined()
    if ((await isOn()) && !(await users())) await restartByHand(false)
    if (!(await isOn())) {
      if (!(await login())?.securityWasEnabled)
        expect(
          await page.request.post('/skServer/enableSecurity', {
            data: { restore: true, username: 'admin', password: 'admin' }
          })
        ).toBeOK()
      await restartByHand(true)
    }
    await page.request.delete(crew)
    await page.request.delete('/skServer/security/devices/helm')
  }
})

test('starts over without them', async ({ page, baseURL }) => {
  test.setTimeout(180_000)
  const admin = { username: 'admin', password: 'admin' }
  const crew = '/skServer/security/users/crew'
  expect(await page.request.post(crew, { data: { type: 'readonly', password: 'crew-password' } })).toBeOK()
  const before = await page.context().storageState()
  try {
    expect(await page.request.post('/skServer/disableSecurity', { data: admin })).toBeOK()
    await restartByHand(false)
    await page.goto('#/settings/security')
    await page.getByRole('button', { name: 'Start over with a new admin' }).click()
    await page.getByLabel('Username').fill(admin.username)
    await page.getByLabel('Password').fill(admin.password)
    await page.getByRole('switch', { name: 'Allow anyone to view data' }).click()
    await page.getByRole('button', { name: 'Enable security' }).click()
    await expect(page.getByText('Security will be enabled when Signal K restarts')).toBeVisible()
  } finally {
    await expect.poll(isOn, { timeout: 60_000 }).toBeDefined()
    if (!(await isOn()) && !(await login())?.securityWasEnabled)
      await page.request.post('/skServer/enableSecurity', { data: { restore: true, ...admin } })
    await restartByHand(true)
    // The server names a session after the address it was asked at, so this one is the UI's.
    const fresh = await request.newContext({ baseURL })
    expect(await fresh.post('/signalk/v1/auth/login', { data: admin })).toBeOK()
    // Sessions from before are no use any more, and the next tests need one.
    await fresh.storageState({ path: SIGNED_IN })
    await fresh.dispose()
  }
  const earlier = await request.newContext({ baseURL, storageState: before })
  expect(await (await earlier.get('/skServer/loginStatus')).json()).toMatchObject({ status: 'notLoggedIn' })
  await earlier.dispose()
  const now = await request.newContext({ baseURL, storageState: SIGNED_IN })
  expect(await (await now.get('/skServer/security/users')).json()).toMatchObject([{ userId: 'admin' }])
  await now.dispose()
})

test('starts with a first admin on a server that can’t turn security off', async ({ page }) => {
  await page.route('**/skServer/security/hasBackup', (route) => route.fulfill({ status: 404, body: 'Cannot GET' }))
  const answered = page.waitForResponse('**/skServer/security/hasBackup')
  await page.goto('#/settings/security')
  await answered
  await expect(page.getByRole('switch', { name: 'Allow anyone to view data' })).toBeVisible()
  await expect(turnOff(page)).toHaveCount(0)
  await page.route('**/skServer/loginStatus', (route) =>
    route.fulfill({ json: { status: 'notLoggedIn', authenticationRequired: false } })
  )
  await page.reload()
  await expect(page.getByRole('button', { name: 'Enable security' })).toBeVisible()
})

test('leaves the button out for an admin who has no password', async ({ page }) => {
  await page.route('**/skServer/security/users', (route) =>
    route.fulfill({ json: [{ userId: 'admin', type: 'admin', isOIDC: true }] })
  )
  await page.goto('#/settings/security')
  await expect(page.getByRole('switch', { name: 'Allow anyone to view data' })).toBeVisible()
  await expect(turnOff(page)).toHaveCount(0)
})

test('starts with a first admin on a boat that never had security', async ({ page }) => {
  // Starting over leaves one behind on this worker's server.
  await page.route('**/skServer/security/hasBackup', (route) => route.fulfill({ json: { hasBackup: false } }))
  await page.route('**/skServer/loginStatus', (route) =>
    route.fulfill({ json: { status: 'notLoggedIn', authenticationRequired: false } })
  )
  await page.goto('#/settings/security')
  await expect(page.getByText('You’ll be the first admin.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start over with a new admin' })).toHaveCount(0)
})

test('asks for the setup code when Signal K does, and keeps its refusal on the form', async ({ page }) => {
  const asks = 'Enter the setup code the server printed to its console output when it started'
  const sent: unknown[] = []
  // As for someone who leaves the boat's network with the page open.
  let needsCode = false
  await page.route('**/skServer/security/hasBackup', (route) => route.fulfill({ json: { hasBackup: false } }))
  await page.route('**/skServer/loginStatus', (route) =>
    route.fulfill({
      json: {
        status: 'notLoggedIn',
        authenticationRequired: false,
        securityWasEnabled: sent.length > 2,
        ...(needsCode && { securitySetupCodeRequired: true })
      }
    })
  )
  await page.route('**/skServer/enableSecurity', (route) => {
    sent.push(route.request().postDataJSON())
    needsCode = true
    return sent.length > 2 ? route.fulfill({ body: 'Security enabled' }) : route.fulfill({ status: 403, body: asks })
  })
  await page.goto('#/settings/security')
  const enable = page.getByRole('button', { name: 'Enable security' })
  await page.getByLabel('Username').fill('skipper')
  await page.getByLabel('Password').fill('secret')
  await expect(page.getByLabel('Setup code')).toHaveCount(0)
  await enable.click()
  await expect(page.getByRole('alert')).toHaveText(asks)
  await expect(page.getByLabel('Username')).toHaveValue('skipper')
  await expect(page.getByLabel('Setup code')).toBeVisible()
  await enable.click()
  await expect(page.getByLabel('Setup code')).toBeFocused()
  expect(sent).toHaveLength(1)
  await page.getByLabel('Setup code').fill('wrong')
  await enable.click()
  await expect(page.getByRole('alert')).toHaveText(asks)
  await page.getByLabel('Setup code').fill('0123456789ab')
  await enable.click()
  await expect(page.getByText('Security will be enabled when Signal K restarts')).toBeVisible()
  expect(sent[2]).toEqual({ userId: 'skipper', password: 'secret', setupCode: '0123456789ab', allow_readonly: true })
})

test('says once that security is disabled, and refuses a first admin called New', async ({ page }) => {
  await page.route('**/skServer/security/hasBackup', (route) => route.fulfill({ json: { hasBackup: true } }))
  await page.route('**/skServer/loginStatus', (route) =>
    route.fulfill({ json: { status: 'notLoggedIn', authenticationRequired: false } })
  )
  let isSent = false
  await page.route('**/skServer/enableSecurity', (route) => {
    isSent = true
    return route.fulfill({ status: 500, body: 'Not in a test' })
  })
  await page.goto('#/settings/security')
  await expect(heading(page, 'Security is disabled')).toBeVisible()
  await page.getByRole('button', { name: 'Start over with a new admin' }).click()
  await expect(page.getByText('You’ll be the first admin.')).toBeVisible()
  await expect(page.locator('main').getByText('Security is disabled')).toHaveCount(1)

  await page.getByLabel('Username').fill('New')
  await page.getByLabel('Password').fill('secret')
  await page.getByRole('button', { name: 'Enable security' }).click()
  await expect(page.getByText('Use a name other than “new”, without slashes')).toBeVisible()
  expect(isSent).toBe(false)
  await page.getByRole('button', { name: 'Use an earlier admin' }).click()
  await expect(heading(page, 'Security is disabled')).toBeVisible()
})

test('is turning off as soon as the server says so, before the users are read again', async ({ page }) => {
  let isOff = false
  await page.route('**/skServer/disableSecurity', (route) => {
    isOff = true
    return route.fulfill({ body: 'Security disabled, please restart the server' })
  })
  await page.route('**/skServer/security/hasBackup', (route) => route.fulfill({ json: { hasBackup: isOff } }))
  // The list is asked for again, and never comes.
  await page.route('**/skServer/security/users', (route) => (isOff ? undefined : route.continue()))
  await page.goto('#/settings/security')
  await turnOff(page).click()
  await dialog(page).getByLabel('Password').fill('admin')
  await dialog(page).getByRole('button', { name: 'Disable' }).click()
  await expect(page.getByText('Security will be disabled when Signal K restarts')).toBeVisible()
  await expect(page.getByRole('switch')).toHaveCount(0)
})

test('offers no change until it’s known whether security is turning off', async ({ page }) => {
  let answer = () => {}
  const known = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/skServer/security/users', async (route) => {
    await known
    await route.continue()
  })
  await page.route('**/skServer/security/devices', (route) =>
    route.fulfill({ json: [{ clientId: 'helm', description: 'Helm display', permissions: 'readonly' }] })
  )
  const more = page.locator('main').getByRole('button', { name: 'More' })
  const remove = page.getByRole('menuitem', { name: 'Remove device' })
  await page.goto('#/settings/devices/helm')
  await expect(heading(page, 'Helm display')).toBeVisible()
  await more.click()
  await expect(page.getByRole('menuitem', { name: 'Help' })).toBeVisible()
  await expect(remove).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.goto('#/settings/users')
  await expect(heading(page, 'Users')).toBeVisible()
  const add = page.getByRole('link', { name: 'Add user' })
  await expect(add).toHaveCount(0)
  answer()
  await expect(add).toBeVisible()
  await page.goto('#/settings/devices/helm')
  // Users has a More button too, and stays a moment.
  await expect(heading(page, 'Helm display')).toBeVisible()
  await more.click()
  await expect(remove).toBeVisible()
})
