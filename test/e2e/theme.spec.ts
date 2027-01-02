import { expect, test } from '../fixtures'
import { report } from '../report'
import { openSettings } from '../account'

test.use({ colorScheme: 'light' })

test('the boat chooses the colors, until someone picks others', async ({ page }) => {
  // With no photo, which would color the status bar itself. window.spec.ts covers that.
  await page.route('**/signalk-ui/backgrounds', (route) => route.fulfill({ json: { photos: [] } }))
  await page.goto('#/data')
  const html = page.locator('html')
  // The device's status bar takes the page's color.
  const bar = page.locator('meta[name="theme-color"]')
  const response = await page.request.get('./manifest.webmanifest')
  const manifest = await response.json()
  // The installed window holds this UI alone: a page outside it that took the window over would have no way back.
  expect(new URL(manifest.scope, response.url()).pathname).toBe('/ui/')
  const nothing = { 'environment.displayMode': null, 'environment.mode': null, 'navigation.state': null }
  try {
    // A boat that says nothing leaves it to the device.
    await report(page, nothing)
    await expect(html).toHaveAttribute('data-theme', 'light')
    await expect(bar).toHaveAttribute('content', '#f2f4f7')

    await report(page, { 'environment.mode': 'night', 'navigation.state': 'anchored' })
    await expect(html).toHaveAttribute('data-theme', 'dark')
    // The home screen's launch screen is dark too, whatever the colors turn out to be.
    await expect(bar).toHaveAttribute('content', manifest.theme_color)
    expect(manifest.background_color).toBe(manifest.theme_color)
    // Underway at night, red keeps night vision.
    await report(page, { 'navigation.state': 'sailing' })
    await expect(html).toHaveAttribute('data-theme', 'night')
    await expect(bar).toHaveAttribute('content', '#090000')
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

    await openSettings(page)
    const colors = page.getByRole('combobox', { name: 'Colors' })
    const choose = async (name: RegExp) => {
      await colors.click()
      await page.getByRole('option', { name }).click()
    }
    await expect(colors).toContainText('Automatic')
    await colors.click()
    await expect(page.getByRole('option', { name: /^Automatic/ })).toContainText('Light now')
    await page.keyboard.press('Escape')
    // Picking the colors Automatic already chose keeps them, whatever the boat says next.
    await choose(/^Light/)
    await expect(colors).toContainText('Light')
    await report(page, { 'environment.displayMode': 'night' })
    await page.waitForTimeout(1000)
    await expect(html).toHaveAttribute('data-theme', 'light')
    await choose(/^Dark/)
    await expect(html).toHaveAttribute('data-theme', 'dark')

    await choose(/^Automatic/)
    await expect(html).toHaveAttribute('data-theme', 'night')
    await colors.click()
    await expect(page.getByRole('option', { name: /^Automatic/ })).toContainText('Night now')
    await page.keyboard.press('Escape')

    // Leaving the data pages ends their updates, and the colors still follow the boat.
    await page.goto('#/data')
    await expect(page.getByRole('link', { name: /^Navigation/ })).toBeVisible()
    await page.goto('#/')
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
    await page.waitForTimeout(500)
    await report(page, { 'navigation.state': 'moored' })
    await expect(html).toHaveAttribute('data-theme', 'dark')
  } finally {
    await report(page, nothing)
  }
})
