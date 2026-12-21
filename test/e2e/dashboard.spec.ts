import { expect, test, type APIRequestContext, type Browser } from '@playwright/test'

const MENU = ['Dashboard', 'Data', 'Extensions', 'Settings']

/** A visitor with no session, as on a tablet that has never signed in. */
const stranger = (browser: Browser) => browser.newContext({ storageState: { cookies: [], origins: [] } })

test('opens an app beside the menu, and Dashboard leads back', async ({ page }) => {
  await page.goto('./')
  const menu = page.getByRole('navigation', { name: 'Main' })
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(menu.getByRole('link')).toHaveText(MENU)
  // This UI is an app to the server too, and isn't one of its own.
  await expect(page.getByRole('link', { name: 'Signal K UI' })).toHaveCount(0)
  const wide = (await menu.boundingBox())!.width

  await page.getByRole('link', { name: 'Freeboard-SK' }).click()
  const app = page.locator('iframe[title="Freeboard-SK"]')
  await expect(app).toHaveAttribute('src', '/@signalk/freeboard-sk/')
  await expect(page.frameLocator('iframe[title="Freeboard-SK"]').locator('body')).not.toBeEmpty()
  // The menu gives the app its room, and nothing of ours sits above the app.
  expect((await menu.boundingBox())!.width).toBeLessThan(wide)
  expect((await app.boundingBox())!.y).toBe(0)
  await expect(menu.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')

  await menu.getByRole('link', { name: 'Dashboard' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(app).toHaveCount(0)
})

test('says so when an app isn’t there', async ({ page }) => {
  await page.goto('#/apps/not-installed')
  await expect(page.getByText('This app isn’t here')).toBeVisible()
  await page.getByRole('link', { name: 'See the boat’s apps' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
})

test.describe('for people who aren’t admins', () => {
  // Owned by the hooks, so the server is put back even when a test times out.
  let admin: APIRequestContext
  test.beforeEach(async ({ playwright, baseURL }) => {
    admin = await playwright.request.newContext({ baseURL, storageState: 'test-results/signed-in.json' })
    await admin.delete('/skServer/security/users/crew')
  })
  test.afterEach(async () => {
    await admin.delete('/skServer/security/users/crew')
    const config = await (await admin.get('/skServer/security/config')).json()
    await admin.put('/skServer/security/config', { data: { ...config, allow_readonly: false } })
    await admin.dispose()
  })

  test('someone who isn’t an admin gets the Dashboard, and none of the admin pages', async ({ browser }) => {
    const made = await admin.post('/skServer/security/users/crew', {
      data: { type: 'readonly', password: 'crew-password' }
    })
    expect(made.ok()).toBe(true)
    const context = await stranger(browser)
    const crew = await context.newPage()
    await crew.goto('./')
    await crew.getByLabel('User name').fill('crew')
    await crew.getByLabel('Password').fill('crew-password')
    await crew.getByRole('button', { name: 'Sign in' }).click()
    await expect(crew.getByRole('link', { name: 'Freeboard-SK' })).toBeVisible()
    await expect(crew.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(['Dashboard', 'Data'])
    await expect(crew.getByRole('button', { name: /^Notifications/ })).toHaveCount(0)
    await crew.getByRole('button', { name: 'More' }).click()
    await expect(crew.getByRole('menuitem', { name: 'Edit the Dashboard' })).toBeVisible()
    await expect(crew.getByRole('menuitem', { name: 'Restart Signal K' })).toHaveCount(0)
    await crew.keyboard.press('Escape')

    await crew.goto('#/settings/users')
    await expect(crew.getByText('This part is for admins')).toBeVisible()
    const refused: string[] = []
    crew.on('response', (response) => response.status() === 401 && refused.push(response.url()))
    await crew.goto('#/data/environment/wind/speedApparent')
    await expect(crew.getByText('Raw data')).toBeVisible()
    await expect(
      crew.getByRole('main').getByRole('link', { name: /Settings|Source priority|Add a limit/ })
    ).toHaveCount(0)
    expect(refused).toEqual([])
    await context.close()
  })

  test('a boat with public viewing shows the Dashboard without signing in', async ({ browser }) => {
    const config = await (await admin.get('/skServer/security/config')).json()
    const saved = await admin.put('/skServer/security/config', { data: { ...config, allow_readonly: true } })
    expect(saved.ok()).toBe(true)
    const context = await stranger(browser)
    const visitor = await context.newPage()
    await visitor.goto('./')
    await expect(visitor.getByRole('link', { name: 'Freeboard-SK' })).toBeVisible()
    await expect(visitor.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(['Dashboard', 'Data'])

    await visitor.getByRole('button', { name: 'Account and appearance' }).click()
    await visitor.getByRole('menuitem', { name: 'Sign in' }).click()
    await visitor.getByRole('link', { name: 'Not now' }).click()
    await expect(visitor.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

    // A page that needs an admin asks, then carries on to where they were going.
    await visitor.goto('#/settings/users')
    await visitor.getByLabel('User name').fill('admin')
    await visitor.getByLabel('Password').fill('admin')
    await visitor.getByRole('button', { name: 'Sign in' }).click()
    await expect(visitor.getByRole('heading', { name: 'Users' })).toBeVisible()
    await expect(visitor.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(MENU)
    await context.close()
  })
})
