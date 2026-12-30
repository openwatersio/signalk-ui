import { expect, test } from '../fixtures'
import { report } from '../report'

test.use({ colorScheme: 'light' })

// A photo of one color, so the color along its top is known: #4080c0.
const PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#4080c0"/></svg>'
// That color under the black the backdrop lays over the top of a photo.
const UNDER_PHOTO = '#23466a'
// And with the black a page that isn't a dashboard adds.
const UNDER_SOFT_PHOTO = '#152a3f'
// And under the black that brings a photo this bright down to what a cabin can take after dark.
const UNDER_DIMMED_PHOTO = '#09121a'
// The one photo the boat has to choose from, so its brightness is known too.
const PHOTOS = [
  {
    id: 1,
    sky: 'clear',
    light: 'day',
    sea: 'calm',
    activity: 'none',
    setting: 'ocean',
    moon: 'none',
    brightness: 0.8,
    color: '#4080c0',
    by: 'Someone',
    url: 'https://www.pexels.com/photo/1/'
  }
]

test('the status bar takes the color of the photo, which is darker behind a page that isn’t a dashboard', async ({
  page
}) => {
  await page.route('**/signalk-ui/backgrounds', (route) => route.fulfill({ json: { photos: PHOTOS } }))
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

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Data' }).click()
    await expect(html).toHaveAttribute('data-photo', 'soft')
    await expect(bar).toHaveAttribute('content', UNDER_SOFT_PHOTO)
    await expect(html).toHaveCSS('background-color', 'rgb(21, 42, 63)')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
    await expect(bar).toHaveAttribute('content', UNDER_PHOTO)

    // After dark the photo is dimmed, and the bar with it.
    await report(page, { 'environment.mode': 'night', 'navigation.state': 'anchored' })
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await expect(html).toHaveAttribute('data-photo', '')
    await expect(bar).toHaveAttribute('content', UNDER_DIMMED_PHOTO)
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
  const top = () =>
    page
      .locator('main')
      .getByRole('button', { name: 'More' })
      .evaluate((button) => button.getBoundingClientRect().top)
  const before = await top()
  // Chromium has no status bar to run under, so the inset the device would report is set by hand.
  await page.addStyleTag({ content: '.pt-\\[env\\(safe-area-inset-top\\)\\] { padding-top: 50px }' })
  expect(await top()).toBe(before + 50)
})

test('a bright patch along the top of a dark photo is darkened for the status bar’s words', async ({ page }) => {
  // Dark on the whole, with one white stripe where a clock could sit.
  const striped =
    '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#101010"/><rect x="3" width="1" height="8" fill="#fff"/></svg>'
  await page.route('**/signalk-ui/backgrounds', (route) => route.fulfill({ json: { photos: PHOTOS } }))
  await page.route('**/signalk-ui/backgrounds/*.jpg', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: striped })
  )
  await page.goto('./')
  await expect(page.locator('html')).toHaveAttribute('data-photo', '')
  // The bar's own color comes from the whole of the top, which is dark at any width the photo is cropped to.
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', /^#([0-3][0-9a-f]){3}$/)
  const scrim = page.locator('div[class*="safe-area-inset-top"][class*="from-black"]')
  await expect.poll(() => scrim.evaluate((layer) => Number(getComputedStyle(layer).opacity))).toBeGreaterThan(0.1)
})
