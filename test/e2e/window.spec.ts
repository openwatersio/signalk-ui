import { expect, test } from '../fixtures'
import { report } from '../report'

test.use({ colorScheme: 'light' })

// A photo of one color, so the color along its top is known: #4080c0.
const PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#4080c0"/></svg>'
// That color under the black the backdrop lays over the top of a photo.
const UNDER_PHOTO = '#23466a'
const PAGE = '#f2f4f7'

test('the status bar takes the color of Home’s photo, and the page’s color elsewhere', async ({ page }) => {
  await page.route('**/signalk-ui/backgrounds/*.jpg', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: PHOTO })
  )
  const nothing = { 'environment.displayMode': null, 'environment.mode': null, 'navigation.state': null }
  const html = page.locator('html')
  // Chrome colors the status bar and an installed window's title bar from this.
  const bar = page.locator('meta[name="theme-color"]')
  // Safari colors its bars from the document's background and from a strip fixed along the top.
  const strip = page.locator('#tint')
  await page.goto('./')
  try {
    await report(page, nothing)
    await expect(html).toHaveAttribute('data-photo', '')
    await expect(bar).toHaveAttribute('content', UNDER_PHOTO)
    await expect(html).toHaveCSS('background-color', 'rgb(35, 70, 106)')
    await expect(strip).toHaveCSS('background-color', 'rgb(35, 70, 106)')
    // The strip is there to be measured, not seen, and covers no more than the page's own padding.
    await expect(strip).toHaveCSS('background-clip', 'text')
    expect((await strip.boundingBox())!.height).toBeLessThanOrEqual(12)

    // Another page has no photo behind it.
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Data' }).click()
    await expect(html).not.toHaveAttribute('data-photo')
    await expect(bar).toHaveAttribute('content', PAGE)
    await expect(html).toHaveCSS('background-color', 'rgb(242, 244, 247)')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
    await expect(bar).toHaveAttribute('content', UNDER_PHOTO)

    // After dark the photo is dimmed, and the bar with it.
    await report(page, { 'environment.mode': 'night', 'navigation.state': 'anchored' })
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await expect(html).toHaveAttribute('data-photo', '')
    await expect(bar).not.toHaveAttribute('content', UNDER_PHOTO)
    await expect(bar).not.toHaveAttribute('content', '#0e1216')
    const [red, green, blue] = await bar.evaluate((meta: HTMLMetaElement) =>
      [1, 3, 5].map((at) => Number.parseInt(meta.content.slice(at, at + 2), 16))
    )
    expect(red! + green! + blue!).toBeLessThan(0x23 + 0x46 + 0x6a)
    // The Night look shows no photo.
    await report(page, { 'navigation.state': 'sailing' })
    await expect(html).toHaveAttribute('data-theme', 'night')
    await expect(bar).toHaveAttribute('content', '#090000')
  } finally {
    await report(page, nothing)
  }
})

test('pages keep clear of a status bar they run under', async ({ page }) => {
  await page.goto('./')
  // On an iPhone's home screen the page starts at the top of the screen, under the status bar.
  expect(await page.locator('meta[name="apple-mobile-web-app-status-bar-style"]').getAttribute('content')).toBe(
    'black-translucent'
  )
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const top = () => page.getByRole('button', { name: 'More' }).evaluate((button) => button.getBoundingClientRect().top)
  const before = await top()
  // Chromium has no status bar to run under, so the inset the device would report is set by hand.
  await page.addStyleTag({ content: '.pt-\\[env\\(safe-area-inset-top\\)\\] { padding-top: 50px }' })
  expect(await top()).toBe(before + 50)
})
