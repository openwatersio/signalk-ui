import { expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../fixtures'

const HOME = '/signalk/v1/applicationData/user/signalk-ui/1.0.0/home'
const FULL = 240
const ICONS = 96
type Point = [number, number]

let admin: APIRequestContext
const seed = async (...names: string[]) => {
  const pages = names.map((name, at) => ({ id: `d${at}`, name, items: [{ type: 'app', id: '@mxtommy/kip' }] }))
  expect((await admin.post(`${HOME}/pages`, { data: pages })).ok()).toBe(true)
}
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await seed('Home', 'Sailing', 'Tanks')
})
test.afterEach(async () => {
  await admin.post(HOME, { data: {} })
  await admin.dispose()
})

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const place = (page: Page, name: string) => menu(page).getByRole('link', { name, exact: true })
const button = (page: Page) => page.getByRole('button', { name: 'Main menu' })
/** How far the places above Notifications are scrolled. */
const scrolled = (page: Page) => place(page, 'Data').evaluate((link) => link.parentElement!.scrollTop)
const isWide = (page: Page, width: number) =>
  expect.poll(async () => Math.round((await menu(page).boundingBox())!.width)).toBe(width)

test('the button folds the menu to icons, and the screen remembers it', async ({ page }) => {
  await page.goto('./')
  await expect(place(page, 'Tanks')).toBeVisible()
  await isWide(page, FULL)
  await expect(button(page)).toHaveAttribute('aria-expanded', 'true')
  await button(page).click()
  await isWide(page, ICONS)
  await expect(button(page)).toHaveAttribute('aria-expanded', 'false')
  // It is the same button, so a keyboard can open it again at once.
  await expect(button(page)).toBeFocused()

  await place(page, 'Settings').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await isWide(page, ICONS)
  await page.reload()
  await isWide(page, ICONS)

  // Another window on this screen follows.
  const other = await page.context().newPage()
  await other.goto('./')
  await isWide(other, ICONS)
  await button(page).press('Enter')
  await isWide(page, FULL)
  await isWide(other, FULL)
})

test('beside an open app and on an upright tablet it is always icons, and the choice is kept', async ({ page }) => {
  await page.goto('./#/apps/%40mxtommy%2Fkip')
  await expect(place(page, 'Tanks')).toBeVisible()
  await isWide(page, ICONS)
  await expect(button(page)).toHaveCount(0)
  await place(page, 'Tanks').click()
  await isWide(page, FULL)
  await page.setViewportSize({ width: 820, height: 1180 })
  await isWide(page, ICONS)
  await expect(button(page)).toBeHidden()
  await page.setViewportSize({ width: 1180, height: 820 })
  await isWide(page, FULL)
})

test('Notifications stays in sight under more places than there is room for', async ({ page }) => {
  await seed(...Array.from({ length: 8 }, (_, at) => `Dash ${at}`))
  await page.setViewportSize({ width: 1180, height: 600 })
  await page.goto('./')
  await button(page).click()
  await isWide(page, ICONS)
  await expect(place(page, 'Data')).not.toBeInViewport()
  for (const name of ['Notifications', 'Settings']) await expect(place(page, name)).toBeInViewport({ ratio: 1 })
  await place(page, 'Data').click()
  await expect(page).toHaveURL(/#\/data/)
})

test.describe('by touch', () => {
  test.use({ hasTouch: true })

  /** A finger moved in steps. */
  const swipe = async (page: Page, from: Point, to: Point) => {
    const client = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: Point[]) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) })
    await send('touchStart', from)
    for (let step = 1; step <= 10; step++)
      await send('touchMove', [from[0] + ((to[0] - from[0]) * step) / 10, from[1] + ((to[1] - from[1]) * step) / 10])
    await send('touchEnd')
    await client.detach()
  }
  const middle = async (page: Page, name: string) => {
    const { y, height } = (await place(page, name).boundingBox())!
    return y + height / 2
  }

  test('a finger folds the menu and opens it, and leaves the edge to the browser', async ({ page }) => {
    await page.goto('./')
    await isWide(page, FULL)
    // It starts on a link, which it doesn't open.
    const y = await middle(page, 'Tanks')
    await swipe(page, [180, y], [80, y + 5])
    await isWide(page, ICONS)
    await expect(place(page, 'Home')).toHaveAttribute('aria-current', 'page')

    // The next one would open it, and shows that the one at the edge didn't.
    await swipe(page, [10, 400], [90, 400])
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false')
    await swipe(page, [40, 400], [92, 402])
    await isWide(page, FULL)
    await page.reload()
    await isWide(page, FULL)
  })

  test('a finger does nothing beside an open app or on an upright tablet', async ({ page }) => {
    await page.goto('./#/apps/%40mxtommy%2Fkip')
    await expect(place(page, 'Tanks')).toBeVisible()
    await swipe(page, [80, 500], [28, 500])
    await place(page, 'Tanks').click()
    await isWide(page, FULL)
    await page.setViewportSize({ width: 820, height: 1180 })
    await isWide(page, ICONS)
    await swipe(page, [80, 500], [28, 500])
    await page.setViewportSize({ width: 1180, height: 820 })
    await isWide(page, FULL)
  })

  test('two fingers don’t fold it, wherever the second lands', async ({ page }) => {
    await page.goto('./')
    await isWide(page, FULL)
    const client = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: Point[]) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) })
    await send('touchStart', [180, 500])
    await send('touchStart', [180, 500], [600, 500])
    for (let step = 1; step <= 10; step++) await send('touchMove', [180 - step * 10, 500], [600 + step * 10, 500])
    await send('touchEnd')
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true')
  })

  test('a long menu scrolls without folding', async ({ page }) => {
    await seed(...Array.from({ length: 16 }, (_, at) => `Dash ${at}`))
    await page.setViewportSize({ width: 1180, height: 600 })
    await page.goto('./')
    await expect(place(page, 'Dash 3')).toBeVisible()
    await swipe(page, [120, 450], [160, 250])
    await expect.poll(() => scrolled(page)).toBeGreaterThan(100)
    await isWide(page, FULL)
  })

  test('while dashboards are arranged, a finger on one drags it and the rest still folds', async ({ page }) => {
    await page.goto('./')
    await page.locator('main').getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
    await expect(menu(page).locator('[data-handle]')).toHaveCount(3)
    const [from, to] = [await middle(page, 'Sailing'), await middle(page, 'Tanks')]
    await swipe(page, [180, from], [80, from + 4])
    await isWide(page, FULL)
    await swipe(page, [120, from], [122, to + 10])
    await expect
      .poll(async () => (await menu(page).getByRole('link').allInnerTexts()).slice(0, 3))
      .toEqual(['Home', 'Tanks', 'Sailing'])
    await swipe(page, [180, 500], [80, 500])
    await isWide(page, ICONS)
  })
})
