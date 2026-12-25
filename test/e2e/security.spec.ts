import fs from 'node:fs'
import path from 'node:path'
import { expect, request, test, type Page } from '../fixtures'
import { SETTINGS } from '../signalk'
import { SERVER_URL } from '../ports'

const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 })
const turnOff = (page: Page) => page.getByRole('button', { name: 'Turn off security' })
const dialog = (page: Page) => page.getByRole('alertdialog', { name: 'Turn off security?' })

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
  try {
    // Another admin has the page open, and has yet to hear of it.
    const other = await page.context().newPage()
    await other.goto('./#/settings/security')
    await other.getByLabel('Allowed websites').fill('https://example.com')

    await page.goto('#/settings/security')
    await turnOff(page).click()
    await dialog(page).getByLabel('Password').fill('wrong')
    await dialog(page).getByRole('button', { name: 'Turn off' }).click()
    await expect(dialog(page).getByRole('alert')).toHaveText('That password isn’t right.')
    expect(await isOn()).toBe(true)

    await dialog(page).getByLabel('Password').fill('admin')
    await dialog(page).getByRole('button', { name: 'Turn off' }).click()
    const waiting = page.getByText('Security turns off when Signal K restarts')
    await expect(waiting).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    await other.getByRole('button', { name: 'Save' }).click()
    await expect(other.getByText('Signal K has to restart first.')).toBeVisible()
    await expect(other.getByText('Security turns off when Signal K restarts')).toBeVisible()
    await other.close()
    // From the server, so it's the same after a reload and for another admin.
    await page.reload()
    await expect(waiting).toBeVisible()
    await expect(page.getByRole('switch')).toHaveCount(0)
    for (const where of ['users', 'users/new', 'devices']) {
      await page.goto(`#/settings/${where}`)
      await expect(waiting).toBeVisible()
    }

    await page.goto('#/settings/security')
    const bar = page.getByRole('status').filter({ hasText: /^Restart Signal K to finish/ })
    await expect(bar).toContainText('Security')
    await bar.getByRole('button', { name: 'Restart' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restart' }).click()
    await expect(heading(page, 'Security is off')).toBeVisible({ timeout: 60_000 })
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
      await theirs.getByRole('button', { name: 'Turn on security' }).click()
      await expect(theirs.getByRole('alert')).toHaveText('Invalid username or password')
      expect((await login())?.securityWasEnabled).toBe(false)
    }
    await stranger.close()

    await page.getByRole('button', { name: 'Start over with a new admin' }).click()
    await expect(page.getByRole('switch', { name: 'Allow anyone to view data' })).toBeVisible()
    await page.getByRole('button', { name: 'Use an earlier admin' }).click()
    await page.getByLabel('Username').fill('admin')
    await page.getByLabel('Password').fill('admin')
    await page.getByRole('button', { name: 'Turn on security' }).click()
    await expect(page.getByText('Security turns on when Signal K restarts')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Security turns on when Signal K restarts')).toBeVisible()

    await restartByHand(true)
    // The session from before is good again.
    await expect(turnOff(page)).toBeVisible({ timeout: 45_000 })
    await page.goto('#/settings/users')
    await expect(page.getByRole('link', { name: /^admin \(you\)/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /^crew/ })).toBeVisible()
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
  }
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
  await page.route('**/skServer/loginStatus', (route) =>
    route.fulfill({ json: { status: 'notLoggedIn', authenticationRequired: false } })
  )
  await page.goto('#/settings/security')
  await expect(page.getByText('You’ll be the first admin.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start over with a new admin' })).toHaveCount(0)
})
