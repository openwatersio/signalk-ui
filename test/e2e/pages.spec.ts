import { expect, test, type APIRequestContext, type Page } from '../fixtures'

const APP_DATA = '/signalk/v1/applicationData'
const HOME = 'signalk-ui/1.0.0/home'
const app = (id: string) => ({ type: 'app', id })
const FREEBOARD = app('@signalk/freeboard-sk')
const PANEL = app('@signalk/instrumentpanel')
const KIP = app('@mxtommy/kip')

// Owned by the hooks, so the server is put back even when a test times out.
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(`${APP_DATA}/${scope}/${HOME}`, { data: {} })
}
/** Saves pages as though someone had arranged them. */
const seed = async (pages: object[]) => {
  const saved = await admin.post(`${APP_DATA}/user/${HOME}/pages`, { data: pages })
  expect(saved.ok()).toBe(true)
}
const stored = async () => (await admin.get(`${APP_DATA}/user/${HOME}`)).json()

test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: 'test-results/signed-in.json' })
  await forget()
})
test.afterEach(async () => {
  await forget()
  await admin.dispose()
})

// Tiles wiggle while editing, and a click waits for its target to hold still.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

const TWO = [{ items: [FREEBOARD, PANEL] }, { id: 'sail', name: 'Sailing', icon: 'wind', items: [KIP] }]

const edit = async (page: Page) => {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit Home' }).click()
}
const done = async (page: Page) => {
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes(`${HOME}/pages`)
  )
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  expect((await saved).ok()).toBe(true)
}
const thisPage = async (page: Page, action: string) => {
  await page.getByRole('button', { name: 'This page' }).click()
  await page.getByRole('menuitem', { name: action }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
}
const dots = (page: Page) => page.getByRole('navigation', { name: 'Pages' })
const tile = (page: Page, name: string) => page.locator('main ul > li').filter({ hasText: name })
/** A finger dragged across Home, which Playwright has no gesture for. */
const swipe = (page: Page, from: number, to: number, down = 0) =>
  page.locator('main').evaluate(
    (main, [x0, x1, dy]) => {
      const target = main.firstElementChild!
      const touch = (x: number, y: number) => new Touch({ identifier: 1, target, clientX: x, clientY: y })
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(x0!, 300)] }))
      target.dispatchEvent(
        new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(x1!, 300 + dy!)] })
      )
    },
    [from, to, down]
  )

test('one page has no dots, and its address is Home’s', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  await page.goto('./')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(dots(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Next page' })).toHaveCount(0)
})

test('turns pages by dot, arrow, key and swipe, and the address follows', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(dots(page).getByRole('button')).toHaveText(['', ''])
  await expect(dots(page).getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page')

  await dots(page).getByRole('button', { name: 'Sailing' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect(tile(page, 'Freeboard-SK')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/\?page=sail$/)
  // The page is in the address, so it is where a reload or a bookmark opens.
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()

  await page.getByRole('button', { name: 'Previous page' }).click()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(page).toHaveURL(/#\/$/)
  await expect(page.getByRole('button', { name: 'Previous page' })).toHaveCount(0)

  await page.keyboard.press('ArrowRight')
  await expect(tile(page, 'KIP')).toBeVisible()
  // There is no page after the last.
  await page.keyboard.press('ArrowRight')
  await expect(tile(page, 'KIP')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()

  await swipe(page, 700, 400)
  await expect(tile(page, 'KIP')).toBeVisible()
  // From the screen's edge a swipe is the browser's own, mostly up and down it is a scroll, and a short one is a
  // slip of the finger.
  await swipe(page, 5, 400)
  await swipe(page, 400, 700, 300)
  await swipe(page, 400, 430)
  await expect(tile(page, 'KIP')).toBeVisible()
  await swipe(page, 400, 700)
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
})

test('a swipe turns nothing while editing', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await edit(page)
  await swipe(page, 700, 400)
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(dots(page).getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
})

test('a sideways scroll turns one page, and scrolling up and down turns none', async ({ page }) => {
  await seed([...TWO, { id: 'third', name: 'Third', items: [] }])
  await page.goto('./')
  await expect(dots(page)).toBeVisible()
  const showing = (name: string) =>
    expect(dots(page).getByRole('button', { name })).toHaveAttribute('aria-current', 'page')
  await page.mouse.move(600, 400)
  await page.mouse.wheel(0, 300)
  await showing('Home')
  // One push across a trackpad arrives as many small scrolls, and coasts on after the fingers lift. It is one turn.
  for (let step = 0; step < 12; step++) await page.mouse.wheel(30, 2)
  await showing('Sailing')
  // Once it has come to rest, another turns the next.
  await page.waitForTimeout(300)
  for (let step = 0; step < 4; step++) await page.mouse.wheel(30, 0)
  await showing('Third')
  await page.waitForTimeout(300)
  for (let step = 0; step < 4; step++) await page.mouse.wheel(-30, 0)
  await showing('Sailing')
  // A page's own name is what is touched to change it while editing.
  await edit(page)
  await page.getByRole('heading', { name: 'Sailing' }).getByRole('button').click()
  await expect(page.getByRole('dialog', { name: 'Page settings' })).toBeVisible()
})

test('turning a page keeps the rest of the address and starts at the top', async ({ page }) => {
  await seed([{ items: [] }, { id: 'sail', name: 'Sailing', items: [KIP] }])
  await page.goto('./#/?sky=storm')
  await expect(dots(page)).toBeVisible()
  await page.setViewportSize({ width: 1180, height: 300 })
  await page.locator('main').evaluate((main) => main.scrollTo({ top: 200 }))
  expect(await page.locator('main').evaluate((main) => main.scrollTop)).toBeGreaterThan(0)
  await page.keyboard.press('ArrowRight')
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect(page).toHaveURL(/#\/\?sky=storm&page=sail$/)
  expect(await page.locator('main').evaluate((main) => main.scrollTop)).toBe(0)
  await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL(/#\/\?sky=storm$/)
})

test('coming back from an app returns to where a turned page was scrolled', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await expect(dots(page)).toBeVisible()
  await page.setViewportSize({ width: 1180, height: 220 })
  // Turning replaces the address, and the page is then known by a new one.
  await page.keyboard.press('ArrowRight')
  await expect(tile(page, 'KIP')).toBeVisible()
  const main = page.locator('main')
  await main.evaluate((element) => element.scrollTo({ top: 30 }))
  // A click scrolls its target clear of the bar first, so where the page stands is read once the tile is in place.
  const link = tile(page, 'KIP').getByRole('link')
  await link.scrollIntoViewIfNeeded()
  const at = await main.evaluate((element) => element.scrollTop)
  expect(at).toBeGreaterThan(0)
  await link.click()
  await expect(page).toHaveURL(/#\/apps\//)
  await page.goBack()
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBe(at)
})

test('an address for a page that is gone shows the first', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=nope')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
})

test('typing in the launcher doesn’t turn the page', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await page.getByRole('button', { name: 'Find an app' }).click()
  await page.getByRole('textbox', { name: 'Search apps' }).fill('kip')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
})

test('adds a page, carries an app to it, and names it', async ({ page }) => {
  await seed([{ items: [FREEBOARD, PANEL] }])
  await page.goto('./')
  await edit(page)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Page' }).click()
  await page
    .getByRole('dialog', { name: 'Add a page' })
    .getByRole('button', { name: /^Empty page/ })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Page 2' })).toBeVisible()
  await expect(page.getByText('Nothing on this page')).toBeVisible()

  await dots(page).getByRole('button', { name: 'Home' }).click()
  await tile(page, 'Instrument Panel')
    .getByRole('button', { name: /^Arrange / })
    .click()
  await page.getByRole('menuitem', { name: 'Move to Page 2' }).click()
  await expect(tile(page, 'Instrument Panel')).toHaveCount(0)

  await dots(page).getByRole('button', { name: 'Page 2' }).click()
  await expect(tile(page, 'Instrument Panel')).toBeVisible()
  await thisPage(page, 'Name and icon')
  const naming = page.getByRole('dialog', { name: 'Page settings' })
  await naming.getByRole('textbox', { name: 'Name' }).fill('Engine room')
  await naming.getByRole('button', { name: 'Engine' }).click()
  await naming.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Engine room' })).toBeVisible()

  await done(page)
  const { pages } = await stored()
  expect(pages).toHaveLength(2)
  expect(pages[0]).toMatchObject({ id: 'home', items: [FREEBOARD] })
  expect(pages[1]).toMatchObject({ name: 'Engine room', icon: 'engine', items: [PANEL] })
  // Still on the page that was being arranged, and it is still there after a reload.
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Engine room' })).toBeVisible()
  await expect(tile(page, 'Instrument Panel')).toBeVisible()
})

test('the plus beside the dots adds a page while editing', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  await page.goto('./')
  await edit(page)
  await dots(page).getByRole('button', { name: 'Add page' }).click()
  await page
    .getByRole('dialog', { name: 'Add a page' })
    .getByRole('button', { name: /^Empty page/ })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Page 2' })).toBeVisible()
  await expect(dots(page).getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page')
})

test('moves a page earlier, and it keeps its address', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await edit(page)
  await thisPage(page, 'Move page earlier')
  await expect(dots(page).getByRole('button').first()).toHaveAttribute('aria-label', 'Sailing')
  await expect(tile(page, 'KIP')).toBeVisible()
  await done(page)
  const { pages } = await stored()
  expect(pages.map((each: { id: string }) => each.id)).toEqual(['sail', 'home'])
})

test('asks before removing a page with something on it', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await edit(page)
  await thisPage(page, 'Remove page')
  const asking = page.getByRole('alertdialog', { name: 'Remove Sailing?' })
  await asking.getByRole('button', { name: 'Cancel' }).click()
  await expect(tile(page, 'KIP')).toBeVisible()

  await thisPage(page, 'Remove page')
  await asking.getByRole('button', { name: 'Remove page' }).click()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(dots(page).getByRole('button', { name: 'Sailing' })).toHaveCount(0)
  // Home keeps its last page.
  await page.getByRole('button', { name: 'This page' }).click()
  await expect(page.getByRole('menuitem', { name: 'Remove page' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await done(page)
  expect((await stored()).pages).toHaveLength(1)
})

test('an app added from the launcher goes on the page that is showing', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { id: 'two', name: 'Second', items: [] }])
  await page.goto('./#/?page=two')
  await page.getByRole('button', { name: 'Add apps' }).click()
  await page.getByRole('button', { name: 'KIP on Home' }).click()
  await page.keyboard.press('Escape')
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect.poll(async () => (await stored()).pages?.[1]?.items).toEqual([KIP])
})
