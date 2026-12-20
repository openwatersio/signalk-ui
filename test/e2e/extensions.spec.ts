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
  await expect(page.getByText('Installed. Restart Signal K to start using it.')).toBeVisible({ timeout: 90_000 })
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
  await expect(page.getByText('Removed. Restart Signal K to finish.')).toBeVisible({ timeout: 90_000 })
  const waiting = page.getByRole('button', { name: 'Notifications, 1 waiting' })
  await waiting.click()
  await restart(page, page.getByRole('dialog', { name: 'Notifications' }))
  await expect(waiting).toBeHidden()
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
