import type { BrowserContext, Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { SIGNED_IN } from '../signalk'

test.use({ storageState: { cookies: [], origins: [] } })

test('signs in, after a wrong password', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('wrong')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Password').fill('admin')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
})

test('opens an address from an earlier release after signing in', async ({ page }) => {
  await page.goto('./#/addons?q=udp')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('admin')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/#\/plugins\?q=udp$/)
  await expect(page.getByLabel('Search installed plugins')).toHaveValue('udp')
})

test.describe('a boat with security on and no users', () => {
  const ASKS = 'Enter the setup code the server printed to its console output when it started'
  const sent: unknown[] = []
  /** Takes the name this server's admin has, so that signing in after it is real. */
  async function startWithoutUsers(page: Page, { code, isPublic = false }: { code?: string; isPublic?: boolean } = {}) {
    sent.length = 0
    let isMade = false
    await page.route('**/skServer/loginStatus', (route) =>
      isMade
        ? route.continue()
        : route.fulfill({
            json: {
              status: 'notLoggedIn',
              readOnlyAccess: isPublic,
              authenticationRequired: true,
              allowNewUserRegistration: true,
              oidcEnabled: true,
              oidcLoginUrl: '/signalk/v1/auth/oidc/login',
              noUsers: true,
              ...(code && { securitySetupCodeRequired: true })
            }
          })
    )
    await page.route('**/skServer/enableSecurity', (route) => {
      const body = route.request().postDataJSON() as { setupCode?: string }
      sent.push(body)
      if (code && body.setupCode !== code) return route.fulfill({ status: 403, body: ASKS })
      isMade = true
      return route.fulfill({ body: 'Security enabled' })
    })
  }
  const create = (page: Page) => page.getByRole('button', { name: 'Create an admin account' })

  test('makes the first admin, and goes on to the page that was opened', async ({ page }) => {
    await startWithoutUsers(page)
    await page.goto('./#/settings/users')
    await expect(page.getByRole('heading', { name: 'Create an admin account' })).toBeVisible()
    // Nobody is there to answer one.
    await expect(page.getByRole('button', { name: 'Request an account' })).toHaveCount(0)
    // It could take the place of the first admin.
    await expect(page.getByRole('link', { name: 'Sign in with' })).toHaveCount(0)
    await expect(page.getByLabel('Setup code')).toHaveCount(0)
    await page.getByLabel('Username').fill('New')
    await page.getByLabel('Password').fill('admin')
    await create(page).click()
    await expect(page.getByRole('alert')).toHaveText('Use a name other than “new”, without slashes')
    expect(sent).toEqual([])
    await page.getByLabel('Username').fill('admin ')
    await create(page).click()
    await expect(page.getByRole('link', { name: /^admin \(you\)/ })).toBeVisible()
    await expect(page).toHaveURL(/#\/settings\/users$/)
    expect(sent).toEqual([{ userId: 'admin', password: 'admin' }])
  })

  // Signal K would take the same request, and enable security for everyone.
  test('sends nothing when security is disabled by now', async ({ page }) => {
    await startWithoutUsers(page)
    await page.goto('./')
    await page.getByLabel('Username').fill('admin')
    await page.getByLabel('Password').fill('admin')
    await page.route('**/skServer/loginStatus', (route) =>
      route.fulfill({ json: { status: 'notLoggedIn', authenticationRequired: false } })
    )
    await create(page).click()
    await expect(page.getByText('Security is disabled', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Create an admin account' })).toHaveCount(0)
    expect(sent).toEqual([])
  })

  test('lets someone go on without an account where anyone can look', async ({ page }) => {
    await startWithoutUsers(page, { isPublic: true })
    await page.goto('./#/sign-in')
    await expect(page.getByRole('heading', { name: 'Create an admin account' })).toBeVisible()
    await page.getByRole('link', { name: 'Continue without signing in' }).click()
    await expect(page).toHaveURL(/#\/$/)
    await expect(page.getByRole('heading', { name: 'Create an admin account' })).toHaveCount(0)
  })

  // The last is made in another tab.
  for (const [what, status, why] of [
    ['couldn’t be saved', 500, 'Unable to save security configuration change'],
    ['was made in the meantime', 403, 'Security already enabled']
  ] as const)
    test(`says on the sign-in page what went wrong when an admin ${what}`, async ({ page }) => {
      await startWithoutUsers(page)
      await page.goto('./')
      await expect(page.getByRole('heading', { name: 'Create an admin account' })).toBeVisible()
      await page.route('**/skServer/enableSecurity', async (route) => {
        await page.unroute('**/skServer/loginStatus')
        await route.fulfill({ status, body: why })
      })
      await page.getByLabel('Username').fill('admin')
      await page.getByLabel('Password').fill('admin')
      await create(page).click()
      await expect(page.getByRole('heading', { name: 'Sign in to Signal K' })).toBeVisible()
      await expect(page.getByRole('alert')).toHaveText(why)
    })

  test('leaves it to the admin to sign in when that fails after the account is made', async ({ page }) => {
    await startWithoutUsers(page)
    await page.goto('./#/settings/users')
    await page.route('**/signalk/v1/auth/login', (route) => route.fulfill({ status: 429, body: 'Too many attempts' }))
    await page.getByLabel('Username').fill('admin')
    await page.getByLabel('Password').fill('admin')
    await create(page).click()
    await expect(page.getByRole('heading', { name: 'Sign in to Signal K' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveText('Too many attempts')
    await page.unroute('**/signalk/v1/auth/login')
    await page.getByLabel('Username').fill('admin')
    await page.getByLabel('Password').fill('admin')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('link', { name: /^admin \(you\)/ })).toBeVisible()
    await expect(page).toHaveURL(/#\/settings\/users$/)
  })

  test('asks for the setup code when Signal K does, and keeps its refusal on the form', async ({ page }) => {
    await startWithoutUsers(page, { code: '0123456789ab' })
    await page.goto('./')
    await page.getByLabel('Username').fill('admin')
    await page.getByLabel('Password').fill('admin')
    await page.getByLabel('Setup code').fill('wrong')
    await create(page).click()
    await expect(page.getByRole('alert')).toHaveText(ASKS)
    await expect(page.getByLabel('Password')).toHaveValue('admin')
    await page.getByLabel('Setup code').fill('0123456789ab')
    await create(page).click()
    await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
  })
})

test.describe('someone without an account', () => {
  const SECURITY = '/skServer/security'
  let admin: BrowserContext
  let config: object
  test.beforeEach(async ({ browser }) => {
    admin = await browser.newContext({ storageState: SIGNED_IN })
    config = (await (await admin.request.get(`${SECURITY}/config`)).json()) as object
    await allow(true)
  })
  test.afterEach(async () => {
    await admin.request.put(`${SECURITY}/config`, { data: config })
    for (const _ of await requests()) await answer('denied')
    await admin.request.delete(`${SECURITY}/users/sam`)
    await admin.close()
  })
  const allow = async (allowNewUserRegistration: boolean) => {
    const saved = await admin.request.put(`${SECURITY}/config`, { data: { ...config, allowNewUserRegistration } })
    expect(saved.ok()).toBe(true)
  }
  const requests = async () =>
    ((await (await admin.request.get(`${SECURITY}/access/requests`)).json()) as { accessIdentifier: string }[]).filter(
      (r) => r.accessIdentifier === 'sam'
    )
  const answer = async (how: 'approved' | 'denied') => {
    const answered = await admin.request.put(`${SECURITY}/access/requests/sam/${how}`, {
      data: { permissions: 'readonly' }
    })
    expect(answered.ok()).toBe(true)
  }
  const waiting = (page: Page) => page.getByRole('heading', { name: 'Waiting for approval' })
  async function ask(page: Page, username = 'sam') {
    await page.goto('./')
    await page.getByRole('button', { name: 'Request an account' }).click()
    await page.getByLabel('Username').fill(username)
    await page.getByLabel('Password').fill('a-password')
    await page.getByRole('button', { name: 'Request account' }).click()
  }

  test('asks for one, and is signed in once an admin approves', async ({ page }) => {
    // As a phone's keyboard leaves it.
    await ask(page, 'sam ')
    await expect(waiting(page)).toBeVisible()
    // Someone who goes back and asks for the same doesn't leave the admin with two.
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByLabel('Username')).toHaveValue('sam')
    await page.getByLabel('Password').fill('another-password')
    await page.getByRole('button', { name: 'Request account' }).click()
    await expect(page.getByRole('alert')).toHaveText('You already asked for that username with another password.')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Request an account' }).click()
    await page.getByRole('button', { name: 'Request account' }).click()
    await expect(waiting(page)).toBeVisible()
    expect(await requests()).toHaveLength(1)

    const theirs = await admin.newPage()
    await theirs.goto('./#/notifications')
    const card = theirs.getByRole('group', { name: 'sam wants an account' })
    await card.getByRole('button', { name: 'Approve' }).click()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    const login = await (await page.request.get('/skServer/loginStatus')).json()
    expect(login).toMatchObject({ status: 'loggedIn', username: 'sam', userLevel: 'readonly' })
  })

  test('is told when an admin denies it, and can ask again', async ({ page }) => {
    await ask(page)
    await expect(waiting(page)).toBeVisible()
    await answer('denied')
    await expect(page.getByRole('heading', { name: 'Your request was denied' })).toBeVisible()
    // Nothing is waiting any more, so the same username with another password is a new request.
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Request an account' }).click()
    await page.getByLabel('Password').fill('another-password')
    await page.getByRole('button', { name: 'Request account' }).click()
    await expect(waiting(page)).toBeVisible()
    await answer('denied')
    await page.getByRole('button', { name: 'Ask again' }).click()
    await expect(page.getByLabel('Username')).toHaveValue('')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Sign in to Signal K' })).toBeVisible()
  })

  test('is told when the server has forgotten the request, and not when it is out of reach', async ({ page }) => {
    await ask(page)
    await expect(waiting(page)).toBeVisible()
    const asked = () => page.waitForRequest('**/signalk/v1/requests/*')
    await page.route('**/signalk/v1/requests/*', (route) => route.abort())
    await asked()
    await asked()
    await expect(waiting(page)).toBeVisible()
    await page.unroute('**/signalk/v1/requests/*')
    await page.route('**/signalk/v1/requests/*', (route) =>
      route.continue({
        url: route
          .request()
          .url()
          .replace(/[^/]+$/, 'forgotten')
      })
    )
    await expect(page.getByRole('heading', { name: 'Your request expired' })).toBeVisible()
    await answer('denied')
  })

  test('is told why a request is refused', async ({ page }) => {
    await ask(page, 'admin')
    await expect(page.getByRole('alert')).toHaveText('Someone already has that username.')
    await page.getByLabel('Username').fill('a/b')
    await page.getByRole('button', { name: 'Request account' }).click()
    await expect(page.getByRole('alert')).toHaveText('Choose another username, without / or \\.')
    await page.getByLabel('Username').fill('New')
    await page.getByRole('button', { name: 'Request account' }).click()
    await expect(page.getByRole('alert')).toHaveText('Choose another username.')
    await allow(false)
    await page.getByLabel('Username').fill('sam')
    await page.getByRole('button', { name: 'Request account' }).click()
    await expect(page.getByRole('alert')).toHaveText('This boat isn’t taking requests for accounts.')
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Sign in to Signal K' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Request an account' })).toHaveCount(0)
  })
})

test('doesn’t keep asking who is signed in when something in between refuses the question', async ({ page }) => {
  let asked = 0
  await page.route('**/skServer/loginStatus', (route) => {
    asked++
    return route.fulfill({ status: 403, body: 'Forbidden' })
  })
  await page.goto('#/')
  await expect(page.getByText('Can’t reach Signal K')).toBeVisible()
  const before = asked
  await page.waitForTimeout(1500)
  expect(asked - before).toBeLessThan(3)
})

test.describe('when a session ends with unsaved changes', () => {
  test.use({ storageState: SIGNED_IN })
  // The page's own copy, so that ending it leaves the other tests signed in.
  const endSession = (context: BrowserContext) => context.clearCookies()
  const again = (page: Page) => page.getByRole('dialog', { name: 'Sign in to save your changes' })

  test('asks for a sign-in when a boat that lets anyone look refuses the save', async ({ page, context }) => {
    await page.goto('#/settings/antennas')
    await page.getByRole('combobox', { name: 'Reported position' }).click()
    await page.getByRole('option', { name: 'Both, as separate sources' }).click()
    await endSession(context)
    // What Signal K's newer APIs answer someone who isn't signed in, where anyone may look.
    await page.route('**/sensors/gnss', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 403, json: { state: 'FAILED', statusCode: 403, message: 'Unauthorised' } })
        : route.fallback()
    )
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(again(page)).toBeVisible()
    await expect(page.getByText('You don’t have permission.')).toBeVisible()
  })

  test('keeps them until the same person signs in', async ({ page, context }) => {
    await page.goto('#/settings/priority')
    const delay = page.getByLabel('Delay (seconds)')
    await delay.fill('30')
    await endSession(context)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(again(page)).toBeVisible()
    await expect(page.getByText('You’re signed out.')).toBeVisible()
    await expect(again(page).getByLabel('Username')).toHaveValue('admin')
    const reopened = page.waitForEvent('websocket')
    await again(page).getByLabel('Password').fill('admin')
    await again(page).getByRole('button', { name: 'Sign in' }).click()
    await expect(again(page)).toHaveCount(0)
    await expect(delay).toHaveValue('30')
    // The server treats a connection as whoever opened it.
    await reopened
    let sent: unknown
    await page.route('**/skServer/priorities', (route) => {
      if (route.request().method() !== 'PUT') return route.fallback()
      sent = route.request().postDataJSON()
      return route.fulfill({ json: { result: 'ok' } })
    })
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)
    expect(sent).toMatchObject({ defaults: { fallbackMs: 30_000 } })
  })

  test('keeps a change to a value in Data', async ({ page, context }) => {
    await page.goto('#/data/environment/depth/belowTransducer?edit')
    await page.getByLabel('Short name').fill('DBT')
    await endSession(context)
    await page.getByRole('button', { name: 'Save' }).click()
    await again(page).getByLabel('Password').fill('admin')
    await again(page).getByRole('button', { name: 'Sign in' }).click()
    await expect(again(page)).toHaveCount(0)
    await expect(page.getByLabel('Short name')).toHaveValue('DBT')
  })

  test('can be left where the boat shows itself to anyone', async ({ page, context }) => {
    await page.goto('#/settings/priority')
    await page.getByLabel('Delay (seconds)').fill('30')
    await endSession(context)
    await page.route('**/skServer/loginStatus', async (route) => {
      const response = await route.fetch()
      return route.fulfill({ response, json: { ...(await response.json()), readOnlyAccess: true } })
    })
    await page.getByRole('button', { name: 'Save' }).click()
    await again(page).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(again(page)).toHaveCount(0)
    await expect(page).toHaveURL(/#\/$/)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  })

  test('is only for the person whose changes they are', async ({ page, context }) => {
    await page.goto('#/settings/priority')
    await page.getByLabel('Delay (seconds)').fill('30')
    await endSession(context)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(again(page).getByLabel('Username')).toHaveAttribute('readonly')
    await again(page).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page.getByRole('heading', { name: 'Sign in to Signal K' })).toBeVisible()
    await expect(page.getByLabel('Username')).toHaveValue('')
  })

  for (const event of ['focus', 'visibilitychange'])
    test(`takes a sign-in made elsewhere on ${event}`, async ({ page, context }) => {
      await page.goto('#/settings/priority')
      await page.getByLabel('Delay (seconds)').fill('30')
      await endSession(context)
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(again(page)).toBeVisible()
      await context.request.post('/signalk/v1/auth/login', { data: { username: 'admin', password: 'admin' } })
      await page.evaluate((type) => window.dispatchEvent(new Event(type)), event)
      await expect(again(page)).toHaveCount(0)
      await expect(page.getByLabel('Delay (seconds)')).toHaveValue('30')
    })

  test('asks nothing again of someone who signs out', async ({ page }) => {
    await page.goto('#/settings/server')
    await expect(page.getByText('Signed in as admin')).toBeVisible()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { name: 'Sign in to Signal K' })).toBeVisible()
    await expect(again(page)).toHaveCount(0)
  })
})
