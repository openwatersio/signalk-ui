import { expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../fixtures'
import { openSettings } from '../account'

const HOME = '/signalk/v1/applicationData/SCOPE/signalk-ui/1.0.0/home'
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(HOME.replace('SCOPE', scope), { data: {} })
}
const saved = async (scope: string) =>
  ((await (await admin.get(HOME.replace('SCOPE', scope))).json()) as { background?: unknown }).background

test.use({ colorScheme: 'light' })
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await forget()
})
test.afterEach(async () => {
  await forget()
  await admin.dispose()
})

const backdrop = (page: Page) => page.locator('img[src*="/signalk-ui/backgrounds/"]:not([src*="small"])').last()
const more = (page: Page) => page.locator('main').getByRole('button', { name: 'More' }).click()
const openMenu = async (page: Page) => {
  await more(page)
  await page.getByRole('menuitem', { name: 'Background' }).click()
}
const open = async (page: Page) => {
  await openSettings(page)
  return page.getByRole('group', { name: 'Home background' })
}

test('chooses what is behind Home, and keeps it', async ({ page }) => {
  await page.goto('./')
  const html = page.locator('html')
  // Until someone chooses, a photo to suit the conditions, with a way on to the next.
  await expect(html).toHaveAttribute('data-photo', '')
  await expect(page.getByText('Photo by')).toHaveCount(0)
  await openMenu(page)
  await expect(page.getByRole('menuitem', { name: 'Photo by' })).toHaveAttribute('href', /pexels\.com\/photo/)
  // Blurred like the first menu, or the widgets behind it show through its words.
  const blurs = await page
    .getByRole('menu')
    .evaluateAll((menus) => menus.map((each) => getComputedStyle(each).backdropFilter))
  expect(blurs).toEqual([expect.stringContaining('blur'), blurs[0]])
  const first = (await backdrop(page).getAttribute('src'))!
  // The menu stays, to skip past more than one.
  const next = page.getByRole('menuitem', { name: 'Next photo' })
  await next.click()
  await expect(backdrop(page)).not.toHaveAttribute('src', first)
  await expect(next).toBeVisible()

  await page.getByRole('menuitem', { name: 'Settings' }).click()
  const settings = page.getByRole('group', { name: 'Home background' })
  await expect(settings).toBeInViewport()
  await expect(settings.getByRole('radio', { name: /^Automatic/ })).toBeChecked()
  await settings.getByRole('radio', { name: /^None/ }).click()
  await expect.poll(() => saved('user')).toEqual({ kind: 'none' })

  // Narrowing leaves fewer photos, and picking one shows it.
  const photos = settings.getByRole('list', { name: 'Photos' }).getByRole('button')
  await settings.getByRole('button', { name: 'Fog' }).click()
  await expect(settings.getByRole('button', { name: 'Show more' })).toBeVisible()
  await photos.first().click()
  await expect(photos.first()).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => saved('user')).toMatchObject({ kind: 'photo' })
  const { id } = (await saved('user')) as { id: number }
  await page.goto('./')
  await expect(backdrop(page)).toHaveAttribute('src', new RegExp(`/${id}\\.jpg$`))
  // A picked photo stays, so there is no next one.
  await openMenu(page)
  await expect(page.getByRole('menuitem', { name: 'Photo by' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Next photo' })).toHaveCount(0)

  await page.reload()
  await expect(backdrop(page)).toHaveAttribute('src', new RegExp(`/${id}\\.jpg$`))
})

test('an admin chooses for everyone, and a person’s own choice still wins', async ({ page }) => {
  await page.goto('./')
  const html = page.locator('html')
  const settings = await open(page)
  await settings.getByRole('radio', { name: /^None/ }).click()
  await settings.getByRole('button', { name: 'Use for everyone' }).click()
  await expect(settings.getByRole('button', { name: 'Use for everyone' })).toHaveCount(0)
  expect(await saved('global')).toEqual({ kind: 'none' })

  // Their own choice over the boat's.
  await settings.getByRole('radio', { name: /^Automatic/ }).click()
  await expect(settings.getByRole('radio', { name: /^Automatic/ })).toBeChecked()
  await page.goto('./')
  await expect(html).toHaveAttribute('data-photo', '')
  // And back to the boat's, which is offered once it differs from Automatic.
  await open(page)
  await settings.getByRole('radio', { name: /^Same as the boat/ }).click()
  await expect(settings.getByRole('radio', { name: /^Same as the boat/ })).toBeChecked()
  await expect(settings.getByRole('button', { name: 'Use for everyone' })).toHaveCount(0)
  await page.goto('./')
  await expect(html).not.toHaveAttribute('data-photo')
})

const LIST = '**/signalk-ui/backgrounds'
const PHOTO = /signalk-ui\/backgrounds\/(\d+)\.jpg/
const scene = { light: 'day', sea: 'calm', activity: 'none', setting: 'ocean', moon: 'none', brightness: 0.5 }
const credit = { color: '#123', by: 'Someone', url: 'https://www.pexels.com/photo/1/' }

test('a boat that can’t fetch a photo shows none, and Home still works', async ({ page }) => {
  await page.route('**/signalk-ui/backgrounds/*.jpg', (route) => route.fulfill({ status: 503 }))
  const asked = page.waitForResponse((response) => PHOTO.test(response.url()) && response.request().method() === 'HEAD')
  await page.goto('./')
  // The test server has kept no photos, so once one fails there is nothing to fall back on.
  await asked
  await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
  await expect(page.locator('html')).not.toHaveAttribute('data-photo')
  await openMenu(page)
  // There is no photo to name, and still a way to the choice.
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Photo by' })).toHaveCount(0)
})

test('a boat that is offline shows a photo it has kept', async ({ page }) => {
  const photos = [
    { id: 1, sky: 'storm', ...scene, ...credit },
    { id: 2, sky: 'clear', ...scene, ...credit, kept: true }
  ]
  await page.route(LIST, (route) => route.fulfill({ json: { photos } }))
  await page.route('**/signalk-ui/backgrounds/1.jpg', (route) => route.fulfill({ status: 503 }))
  // A storm asks for the photo the boat doesn't have.
  await page.goto('./#/?sky=storm')
  await expect(backdrop(page)).toHaveAttribute('src', /\/2\.jpg$/)
})

test('a photo Pexels no longer has gives way to the next, without the boat counting as offline', async ({ page }) => {
  const photos = [
    { id: 1, sky: 'storm', ...scene, ...credit },
    { id: 2, sky: 'clear', ...scene, ...credit }
  ]
  await page.route(LIST, (route) => route.fulfill({ json: { photos } }))
  await page.route('**/signalk-ui/backgrounds/1.jpg', (route) => route.fulfill({ status: 404 }))
  await page.goto('./#/?sky=storm')
  await expect(backdrop(page)).toHaveAttribute('src', /\/2\.jpg$/)
})

test('credits the photo beside an app on a phone, with all of a long name inside the menu', async ({ page }) => {
  const by = 'Marek Bosaknaturephotography'
  await page.route(LIST, (route) =>
    route.fulfill({ json: { photos: [{ id: 1, sky: 'clear', ...scene, ...credit, by }] } })
  )
  const frame = { type: 'frame', id: 'chart', app: '@signalk/freeboard-sk' }
  await admin.post(HOME.replace('SCOPE', 'user'), {
    data: { pages: [{ items: [frame] }], background: { kind: 'auto' } }
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await expect(page.locator('main iframe')).toBeVisible()
  await openMenu(page)
  const item = page.getByRole('menuitem', { name: `Photo by ${by}` })
  await expect(item).toBeVisible()
  expect(await item.evaluate((each) => each.scrollWidth <= each.clientWidth)).toBe(true)
  await expect(item).toBeInViewport({ ratio: 1 })
})
