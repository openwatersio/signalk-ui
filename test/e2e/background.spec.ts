import { expect, SIGNED_IN, stubPhotos, test, type APIRequestContext, type Locator, type Page } from '../fixtures'
import { openSettings } from '../account'

const HOME = '/signalk/v1/applicationData/SCOPE/signalk-ui/1.0.0/home'
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(`${HOME.replace('SCOPE', scope)}/background`, { data: {} })
  await admin.post(`${HOME.replace('SCOPE', 'user')}/pages`, { data: {} })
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
const open = async (page: Page) => {
  await openSettings(page)
  return page.getByRole('combobox', { name: 'Background' })
}
const choose = async (page: Page, list: Locator, name: RegExp | string) => {
  await list.click()
  await page.getByRole('option', { name }).click()
}

test('chooses what is behind Home, and keeps it', async ({ page }) => {
  await page.goto('./')
  const html = page.locator('html')
  // Until someone chooses, a photo to suit the conditions, with a way on to the next.
  await expect(html).toHaveAttribute('data-photo', '')
  await expect(page.getByText('Photo by').getByRole('link')).toHaveAttribute('href', /pexels\.com\/photo/)
  const first = (await backdrop(page).getAttribute('src'))!
  await page.getByRole('button', { name: 'Next photo' }).click()
  await expect(backdrop(page)).not.toHaveAttribute('src', first)

  const background = await open(page)
  await expect(background).toContainText('Default')
  await choose(page, background, /^None/)
  await expect(background).toContainText('None')
  await expect.poll(() => saved('user')).toEqual({ kind: 'none' })

  // The photos are on their own page. Narrowing leaves fewer of them, and picking one shows it.
  await choose(page, background, 'Select photo…')
  await expect(page).toHaveURL(/#\/settings\/photos$/)
  const photos = page.getByRole('list', { name: 'Photos' }).getByRole('button')
  await page.getByRole('button', { name: 'Fog' }).click()
  await expect(page.getByRole('button', { name: 'Show more' })).toBeVisible()
  const by = (await photos.first().getAttribute('aria-label'))!
  await photos.first().click()
  await expect(photos.first()).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => saved('user')).toMatchObject({ kind: 'photo' })
  const { id } = (await saved('user')) as { id: number }
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(background).toContainText(/^Photo(?! by)/)
  await background.click()
  await expect(page.getByRole('option', { name: by })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await page.goto('./')
  await expect(backdrop(page)).toHaveAttribute('src', new RegExp(`/${id}\\.jpg$`))
  // A picked photo stays, so there is no next one.
  await expect(page.getByText('Photo by')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next photo' })).toHaveCount(0)

  await page.reload()
  await expect(backdrop(page)).toHaveAttribute('src', new RegExp(`/${id}\\.jpg$`))
})

test('one photo is behind every page, blurred where there are words to read', async ({ page }) => {
  await page.goto('./')
  const html = page.locator('html')
  const isBlurred = (blurred: boolean) => expect(backdrop(page)).toHaveCSS('filter', blurred ? 'blur(32px)' : 'none')
  await expect(html).toHaveAttribute('data-photo', '')
  await isBlurred(false)
  // The photo may change once, when the boat has said what it is like outside.
  await page.waitForLoadState('networkidle')
  const src = (await backdrop(page).getAttribute('src'))!
  for (const path of ['data', 'notifications', 'plugins', 'settings', 'settings/server']) {
    await page.goto(`./#/${path}`)
    await expect(html).toHaveAttribute('data-photo', 'soft')
    await expect(backdrop(page)).toHaveAttribute('src', src)
    await isBlurred(true)
    await expect(page.getByText('Photo by')).toHaveCount(0)
  }
  await page.goto('./#/')
  await expect(html).toHaveAttribute('data-photo', '')
  await isBlurred(false)

  await open(page)
  await choose(page, page.getByRole('combobox', { name: 'Colors' }), /^Night/)
  await expect(html).not.toHaveAttribute('data-photo')
  await expect(backdrop(page)).toHaveCount(0)
})

test('widgets keep their size when the photo arrives after them', async ({ page }) => {
  const paths = ['navigation.speedOverGround', 'environment.depth.belowTransducer', 'environment.wind.speedApparent']
  const items = paths.map((path, index) => ({
    type: 'widget',
    id: `w${index}`,
    widget: 'number',
    size: '1x1',
    paths: { value: { path } }
  }))
  await admin.post(`${HOME.replace('SCOPE', 'user')}/pages`, { data: [{ id: 'home', items }] })
  await page.goto('./')
  await expect(page.getByText('Photo by')).toBeVisible()
  const widgets = page.locator('main [data-widget]')
  await expect(widgets).toHaveCount(items.length)
  const boxes = () => widgets.evaluateAll((all) => all.map((each) => each.getBoundingClientRect().toJSON() as DOMRect))
  const settled = await boxes()

  let answer!: () => void
  const asked = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/signalk-ui/backgrounds', async (route) => {
    await asked
    await route.continue()
  })
  await page.reload()
  await expect(widgets).toHaveCount(items.length)
  await expect.poll(boxes).toEqual(settled)
  await expect(page.getByText('Photo by')).toHaveCount(0)
  answer()
  await expect(page.getByText('Photo by')).toBeVisible()
  expect(await boxes()).toEqual(settled)
})

test('nothing around the blurred photo is blurred again', async ({ page }) => {
  await page.goto('./#/settings')
  await expect(backdrop(page)).toHaveCSS('filter', 'blur(32px)')
  // A blur around the box that fades would be worked out for every frame of the fade.
  const around = () =>
    backdrop(page).evaluate((photo) => {
      const filters: string[] = []
      for (let box = photo.parentElement; box; box = box.parentElement) filters.push(getComputedStyle(box).filter)
      return [...new Set(filters)]
    })
  // The photo may change once, and one that has just gone from the page has no styles.
  await expect.poll(around).toEqual(['none'])
  // The one before it would show through where the blur thins out along the edges.
  await expect(backdrop(page).locator('..')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCSS('backdrop-filter', 'none')
  // The page scrolls under the buttons in its bar.
  await page.goto('./#/settings/server')
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCSS('backdrop-filter', /blur/)
})

test('a page that a phone app opens has no photo behind it', async ({ page }) => {
  // The apps mark the page once there is one to mark, and this can run before that.
  await page.addInitScript(() => {
    const mark = () => document.documentElement && (document.documentElement.dataset.inApp = '')
    new MutationObserver((_, watching) => mark() === '' && watching.disconnect()).observe(document, { childList: true })
    mark()
  })
  await page.goto('./#/settings')
  // The setting is there once the photos are known.
  await expect(page.getByRole('combobox', { name: 'Background' })).toBeEnabled()
  await expect(page.locator('html')).not.toHaveAttribute('data-photo')
  await expect(backdrop(page)).toHaveCount(0)
})

test('an admin chooses the default, and a person’s own choice still wins', async ({ page }) => {
  const html = page.locator('html')
  await page.goto('./#/settings/server')
  await page.getByRole('link', { name: /^Background/ }).click()
  const byDefault = page.getByRole('combobox', { name: 'Default' })
  await expect(byDefault).toContainText('Automatic')
  await choose(page, byDefault, /^None/)
  await expect(byDefault).toContainText('None')
  await expect.poll(() => saved('global')).toEqual({ kind: 'none' })
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
  await expect(html).not.toHaveAttribute('data-photo')

  // Their own choice over the boat's.
  const own = await open(page)
  await expect(own).toContainText('Default')
  await choose(page, own, /^Automatic/)
  await expect(own).toContainText('Automatic')
  // The list shows a choice before it is saved, and loading the page again would cut the save off.
  await expect.poll(() => saved('user')).toEqual({ kind: 'auto' })
  await page.goto('./')
  await expect(html).toHaveAttribute('data-photo', '')
  // And back to the default, which the list names.
  await open(page)
  await choose(page, own, /^Default\s*None/)
  await expect(own).toContainText('Default')
  await expect.poll(() => saved('user')).toEqual({})
  await page.goto('./')
  await expect(html).not.toHaveAttribute('data-photo')

  // One photo can be the default too.
  await page.goto('./#/settings/background')
  await page.getByRole('list', { name: 'Photos' }).getByRole('button').first().click()
  await expect(byDefault).toContainText(/^Photo(?! by)/)
  await expect.poll(() => saved('global')).toMatchObject({ kind: 'photo' })
  await page.goto('./')
  await expect(html).toHaveAttribute('data-photo', '')
})

test('a default that can’t be saved stays as it was', async ({ page }) => {
  await page.goto('./#/settings/background')
  const byDefault = page.getByRole('combobox', { name: 'Default' })
  await page.route('**/applicationData/global/**', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ status: 500 }) : route.fallback()
  )
  await choose(page, byDefault, /^None/)
  await expect(page.getByText('Couldn’t change the default')).toBeVisible()
  await expect(byDefault).toContainText('Automatic')
})

test('a photo by someone with a long name fits a narrow phone', async ({ page }) => {
  const photos = (await (await admin.get('/signalk-ui/backgrounds')).json()) as { photos: { id: number; by: string }[] }
  const longest = photos.photos.reduce((a, b) => (b.by.length > a.by.length ? b : a))
  await admin.post(`${HOME.replace('SCOPE', 'user')}/background`, { data: { kind: 'photo', id: longest.id } })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('./#/settings')
  const background = page.getByRole('combobox', { name: 'Background' })
  await expect(background).toContainText(/^Photo/)
  await expect(background).toBeInViewport({ ratio: 1 })
  await background.click()
  const option = page.getByRole('option', { name: longest.by })
  await expect(option).toBeVisible()
  const { right, isCut } = await option.evaluate((e) => ({
    right: e.getBoundingClientRect().right,
    isCut: e.scrollWidth > e.clientWidth
  }))
  expect(right).toBeLessThanOrEqual(320)
  expect(isCut).toBe(false)
})

test('a choice that can’t be read isn’t shown as the default', async ({ page }) => {
  const own = '**/applicationData/user/signalk-ui/**'
  await page.route(own, (route) => route.fulfill({ status: 500 }))
  const failed = page.waitForResponse(own)
  await page.goto('./#/settings')
  await failed
  const background = page.getByRole('combobox', { name: 'Background' })
  await expect(background).toBeVisible()
  await expect(background).toBeDisabled()
  await page.waitForTimeout(500)
  await expect(background).toBeDisabled()
  await expect(background).not.toContainText(/\w/)
  // It may have been to show none.
  await expect(page.locator('html')).not.toHaveAttribute('data-photo')
})

test('a default that can’t be read shows no photo, and a person’s own choice still does', async ({ page }) => {
  await page.route('**/applicationData/global/signalk-ui/**', (route) => route.fulfill({ status: 500 }))
  await page.goto('./#/settings')
  const html = page.locator('html')
  const own = page.getByRole('combobox', { name: 'Background' })
  await expect(own).toBeEnabled()
  await expect(html).not.toHaveAttribute('data-photo')
  await choose(page, own, /^Automatic/)
  await expect(html).toHaveAttribute('data-photo', 'soft')
  await expect.poll(() => saved('user')).toEqual({ kind: 'auto' })
})

test('says why there is no photo in the Night colors', async ({ page }) => {
  await page.goto('./')
  await openSettings(page)
  const why = page.getByText('The Night colors show no photo')
  await expect(page.getByRole('combobox', { name: 'Background' })).toBeVisible()
  await expect(why).toHaveCount(0)
  await choose(page, page.getByRole('combobox', { name: 'Colors' }), /^Night/)
  await expect(why).toBeVisible()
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
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
  await expect(page.locator('html')).not.toHaveAttribute('data-photo')
  await expect(page.getByText('Photo by')).toHaveCount(0)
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

test('only a dashboard’s address tries out a scene', async ({ page }) => {
  // Settings has a `setting` in its addresses, which is also a part of a scene.
  const photos = [
    { id: 1, sky: 'storm', ...scene, ...credit },
    { id: 2, sky: 'clear', ...scene, ...credit }
  ]
  await page.route(LIST, (route) => route.fulfill({ json: { photos } }))
  const shown = async (address: string) => {
    await page.goto('about:blank')
    await page.goto(address)
    await expect(backdrop(page).locator('..')).toHaveCSS('opacity', '1')
    return backdrop(page).getAttribute('src')
  }
  expect(await shown('./#/?sky=storm')).not.toBe(await shown('./#/?sky=clear'))
  expect(await shown('./#/settings?sky=storm')).toBe(await shown('./#/settings?sky=clear'))
})

test('small words straight on a page can be read over a bright photo', async ({ page }) => {
  // The color of the brightest photo in the list, and what no photo is brighter than.
  for (const [photo, words] of [
    ['#daccc9', ['--foreground', '--muted-foreground', '--destructive', '--warning']],
    ['#ffffff', ['--foreground', '--muted-foreground']]
  ] as const) {
    await page.route(LIST, (route) =>
      route.fulfill({ json: { photos: [{ id: 1, sky: 'clear', ...scene, ...credit, color: photo }] } })
    )
    const body = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${photo}"/></svg>`
    await page.route('**/signalk-ui/backgrounds/*.jpg', (route) =>
      route.fulfill({ contentType: 'image/svg+xml', body })
    )
    await page.goto('about:blank')
    await page.goto('./#/settings')
    await expect(page.getByRole('combobox', { name: 'Background' })).toBeEnabled()
    await expect(page.locator('html')).toHaveAttribute('data-photo', 'soft')
    await page.addStyleTag({ content: 'main { visibility: hidden }' })
    // Past the photo's fading in.
    await page.waitForTimeout(1200)
    // Halfway down, where the shade over a photo is lightest.
    const { width, height } = page.viewportSize()!
    const clip = { x: width * 0.6, y: height / 2, width: 4, height: 4 }
    const behind = (await page.screenshot({ clip })).toString('base64')
    const contrasts = await page.evaluate(
      async ([behind, words]) => {
        const image = new Image()
        image.src = `data:image/png;base64,${behind}`
        await image.decode()
        const context = document.createElement('canvas').getContext('2d')!
        const luminance = () => {
          const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((part) =>
            part <= 10 ? part / 3294 : ((part / 255 + 0.055) / 1.055) ** 2.4
          )
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
        }
        return words.map((name) => {
          context.drawImage(image, 0, 0, 1, 1)
          const under = luminance()
          context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name)
          context.fillRect(0, 0, 1, 1)
          return { name, contrast: (luminance() + 0.05) / (under + 0.05) }
        })
      },
      [behind, words] as const
    )
    for (const { name, contrast } of contrasts) expect(contrast, `${name} on ${photo}`).toBeGreaterThanOrEqual(4.5)
  }
})

test.describe('on a boat with public viewing', () => {
  // Owned by the hooks, so the server is put back even when a test times out.
  const allowReadOnly = async (allow_readonly: boolean) => {
    const config = await (await admin.get('/skServer/security/config')).json()
    const saved = await admin.put('/skServer/security/config', { data: { ...config, allow_readonly } })
    expect(saved.ok()).toBe(true)
  }
  test.beforeEach(() => allowReadOnly(true))
  test.afterEach(() => allowReadOnly(false))

  test('someone who isn’t signed in has a photo too', async ({ browser }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    await stubPhotos(context)
    const visitor = await context.newPage()
    await visitor.goto('./#/notifications')
    await expect(visitor.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible()
    await expect(visitor.locator('html')).toHaveAttribute('data-photo', 'soft')
    await context.close()
  })
})
