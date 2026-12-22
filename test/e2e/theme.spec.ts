import { expect, test } from '@playwright/test'
import { report } from '../report'

test.use({ colorScheme: 'light' })

test('the boat chooses the colors, until someone turns that off', async ({ page }) => {
  await page.goto('./')
  const html = page.locator('html')
  const nothing = { 'environment.displayMode': null, 'environment.mode': null, 'navigation.state': null }
  try {
    // A boat that says nothing leaves it to the device.
    await report(page, nothing)
    await expect(html).toHaveAttribute('data-theme', 'light')

    await report(page, { 'environment.mode': 'night', 'navigation.state': 'anchored' })
    await expect(html).toHaveAttribute('data-theme', 'dark')
    // Underway at night, red keeps night vision.
    await report(page, { 'navigation.state': 'sailing' })
    await expect(html).toHaveAttribute('data-theme', 'night')
    // It opens that way too, before the page has loaded enough to ask the boat.
    await page.route('**/assets/*.js', (route) => route.abort())
    await page.reload()
    await expect(html).toHaveAttribute('data-theme', 'night')
    await page.unroute('**/assets/*.js')
    await page.reload()
    await expect(html).toHaveAttribute('data-theme', 'night')
    // The display's own mode comes before day or night outside.
    await report(page, { 'environment.displayMode': 'day' })
    await expect(html).toHaveAttribute('data-theme', 'light')

    // Turning Automatic off keeps the colors as they are.
    await page.getByRole('button', { name: 'Account and appearance' }).click()
    const automatic = page.getByRole('menuitemcheckbox', { name: 'Automatic' })
    await expect(automatic).toBeChecked()
    await expect(page.getByRole('menuitemradio', { name: 'Light' })).toBeChecked()
    await automatic.click()
    await report(page, { 'environment.displayMode': 'night' })
    await page.waitForTimeout(1000)
    await expect(html).toHaveAttribute('data-theme', 'light')
    await page.getByRole('menuitemradio', { name: 'Dark' }).click()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await expect(automatic).not.toBeChecked()

    await automatic.click()
    await expect(html).toHaveAttribute('data-theme', 'night')
    // Picking the colors Automatic already chose turns it off too.
    await page.getByRole('menuitemradio', { name: 'Night' }).click()
    await expect(automatic).not.toBeChecked()
    await automatic.click()

    // Leaving the data pages ends their updates, and the colors still follow the boat.
    await page.keyboard.press('Escape')
    await page.goto('#/data')
    await expect(page.getByRole('link', { name: /^Navigation/ })).toBeVisible()
    await page.goto('#/')
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
    await page.waitForTimeout(500)
    await report(page, { 'navigation.state': 'moored' })
    await expect(html).toHaveAttribute('data-theme', 'dark')
  } finally {
    await report(page, nothing)
  }
})
