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

test.describe('when a session ends with unsaved changes', () => {
  test.use({ storageState: SIGNED_IN })
  // The page's own copy, so that ending it leaves the other tests signed in.
  const endSession = (context: BrowserContext) => context.clearCookies()
  const again = (page: Page) => page.getByRole('dialog', { name: 'Sign in to save your changes' })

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

  test('signs out for good when they choose to', async ({ page }) => {
    await page.goto('#/settings/priority')
    await page.getByLabel('Delay (seconds)').fill('30')
    await page.getByRole('button', { name: 'Account' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await page
      .getByRole('alertdialog', { name: 'Sign out without saving?' })
      .getByRole('button', { name: 'Sign out' })
      .click()
    await expect(page.getByRole('heading', { name: 'Sign in to Signal K' })).toBeVisible()
    await expect(again(page)).toHaveCount(0)
  })
})
