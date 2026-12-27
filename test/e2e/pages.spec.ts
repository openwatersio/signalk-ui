import { expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../fixtures'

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
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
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
const removePage = (page: Page) => page.getByRole('button', { name: 'Remove page', exact: true }).first()
/** The pages to choose from: tabs in the bar where there is room, and dots under the page where there isn't. */
const dots = (page: Page) => page.getByRole('navigation', { name: 'Pages' })
/** While editing, touching the tab of the page that is showing makes it the field that names the page. */
const naming = async (page: Page) => {
  await dots(page).locator('button[aria-current]').click()
  return page.getByRole('textbox', { name: 'Page name' })
}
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

test('shows no pages until it knows which ones were saved', async ({ page }) => {
  await seed(TWO)
  let answer = () => {}
  const answered = new Promise<void>((resolve) => (answer = resolve))
  await page.route(`**${APP_DATA}/user/signalk-ui/**`, async (route) => {
    await answered
    await route.continue()
  })
  const boat = page.waitForResponse(/\/api\/vessels\/self\?/)
  const apps = page.waitForResponse('**/skServer/webapps')
  await page.goto('./', { waitUntil: 'commit' })
  await (await boat).finished()
  await (await apps).finished()
  // Long enough for what has come to be drawn. The pages of a new Home would show by now.
  await page.waitForTimeout(500)
  await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
  await expect(dots(page)).toHaveCount(0)
  answer()
  await expect(dots(page).getByRole('button')).toHaveText(['Home', 'Sailing'])
})

test('turns pages by tab, key and swipe, and the address follows', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(dots(page).getByRole('button')).toHaveText(['Home', 'Sailing'])
  // The first page has a house until it is given another icon.
  await expect(dots(page).getByRole('button', { name: 'Home' }).locator('svg')).toHaveCount(1)
  await expect(dots(page).getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page')

  await dots(page).getByRole('button', { name: 'Sailing' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()
  // The tab and history go by the same name.
  await expect(page).toHaveTitle('Sailing · Signal K')
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect(tile(page, 'Freeboard-SK')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/\?page=sail$/)
  // The page is in the address, so it is where a reload or a bookmark opens.
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()

  await dots(page).getByRole('button', { name: 'Home' }).click()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(page).toHaveURL(/#\/$/)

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

test('a key or swipe right as a page appears turns from that page', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  for (const by of ['key', 'swipe']) {
    await expect(tile(page, 'Freeboard-SK')).toBeVisible()
    await page.evaluate(
      (by) =>
        new Promise<void>((resolve) => {
          const main = document.querySelector('main')!
          const send = (event: Event) => main.firstElementChild!.dispatchEvent(event)
          const press = (key: string) => send(new KeyboardEvent('keydown', { key, bubbles: true }))
          const touch = (clientX: number) =>
            new Touch({ identifier: 1, target: main.firstElementChild!, clientX, clientY: 300 })
          // Runs as soon as the page is in the document, before it is painted.
          new MutationObserver((_, observer) => {
            if (main.querySelector('h1')?.textContent !== 'Sailing') return
            observer.disconnect()
            if (by === 'key') press('ArrowLeft')
            else {
              send(new TouchEvent('touchstart', { bubbles: true, touches: [touch(400)] }))
              send(new TouchEvent('touchend', { bubbles: true, changedTouches: [touch(700)] }))
            }
            resolve()
          }).observe(main, { childList: true, subtree: true, characterData: true })
          press('ArrowRight')
        }),
      by
    )
    await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  }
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
  // Sent from inside the page, all at once, as a trackpad sends them. Sent one at a time from here, a slow machine
  // leaves gaps long enough to count as the scroll coming to rest.
  const push = (across: number, down: number, steps: number) =>
    page.evaluate(
      ([across, down, steps]) => {
        const under = document.elementFromPoint(600, 400)!
        for (let step = 0; step < steps!; step++) {
          under.dispatchEvent(
            new WheelEvent('wheel', { deltaX: across, deltaY: down, bubbles: true, cancelable: true })
          )
        }
      },
      [across, down, steps]
    )
  await page.mouse.move(600, 400)
  await page.mouse.wheel(0, 300)
  await showing('Home')
  // One push across a trackpad arrives as many small scrolls, and coasts on after the fingers lift. It is one turn.
  await push(30, 2, 12)
  await showing('Sailing')
  // Once it has come to rest, another turns the next.
  await page.waitForTimeout(300)
  await push(30, 0, 4)
  await showing('Third')
  await page.waitForTimeout(300)
  await push(-30, 0, 4)
  await showing('Sailing')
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
  await dots(page).getByRole('button', { name: 'Add page' }).click()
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
  // While editing, the tab of the page that is showing names it, and its icon opens the icons to choose from.
  await (await naming(page)).fill('Engine room')
  await page.getByRole('button', { name: 'Choose an icon' }).click()
  await page.getByRole('dialog', { name: 'Icon' }).getByRole('button', { name: 'Engine' }).click()
  await expect(page.getByRole('button', { name: 'Icon: Engine' })).toBeVisible()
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

test('going to another page ends naming, and coming back shows the tab', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await edit(page)
  await naming(page)
  await dots(page).getByRole('button', { name: 'Home' }).click()
  await dots(page).getByRole('button', { name: 'Sailing' }).click()
  await expect(dots(page).locator('button[aria-current]')).toHaveText('Sailing')
  await expect(page.getByRole('textbox', { name: 'Page name' })).toHaveCount(0)
})

test('the arrows beside the tabs move the page that is showing without a drag', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await edit(page)
  await expect(dots(page).getByRole('button', { name: 'Move page later' })).toBeDisabled()
  await dots(page).getByRole('button', { name: 'Move page earlier' }).click()
  await expect(
    dots(page)
      .getByRole('button', { name: /Sailing|Home/ })
      .first()
  ).toHaveText('Sailing')
  await expect(dots(page).getByRole('button', { name: 'Move page earlier' })).toBeDisabled()
  await expect(tile(page, 'KIP')).toBeVisible()
})

test('moves a page earlier, and it keeps its address', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await edit(page)
  // A tab is dragged to where its page should go.
  const from = (await dots(page).getByRole('button', { name: 'Sailing' }).boundingBox())!
  const to = (await dots(page).getByRole('button', { name: 'Home' }).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 4, to.y + to.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect(
    dots(page)
      .getByRole('button', { name: /Sailing|Home/ })
      .first()
  ).toHaveText('Sailing')
  // Letting go of a tab isn't a touch on it, which would start naming the page.
  await expect(page.getByRole('textbox', { name: 'Page name' })).toHaveCount(0)
  await expect(tile(page, 'KIP')).toBeVisible()
  await done(page)
  const { pages } = await stored()
  expect(pages.map((each: { id: string }) => each.id)).toEqual(['sail', 'home'])
})

test('a narrow screen has dots for the pages, with arrows that move one', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 820 })
  await seed(TWO)
  await page.goto('./#/?page=sail')
  // No room for names, so the page is headed by its own.
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()
  await expect(dots(page).getByRole('button')).toHaveText(['', ''])
  await edit(page)
  await expect(page.getByRole('textbox', { name: 'Page name' })).toHaveValue('Sailing')
  await expect(dots(page).getByRole('button', { name: 'Move page later' })).toBeDisabled()
  await dots(page).getByRole('button', { name: 'Move page earlier' }).click()
  await expect(dots(page).getByRole('button', { name: 'Move page earlier' })).toBeDisabled()
  await done(page)
  const { pages } = await stored()
  expect(pages.map((each: { id: string }) => each.id)).toEqual(['sail', 'home'])
})

test('asks before removing a page with something on it', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await edit(page)
  await removePage(page).click()
  const asking = page.getByRole('alertdialog', { name: 'Remove Sailing?' })
  await asking.getByRole('button', { name: 'Cancel' }).click()
  await expect(tile(page, 'KIP')).toBeVisible()

  await removePage(page).click()
  await asking.getByRole('button', { name: 'Remove page' }).click()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(dots(page).getByRole('button', { name: 'Sailing' })).toHaveCount(0)
  // Home keeps its last page, which has nothing to remove it.
  await expect(page.getByRole('button', { name: 'Remove page' })).toHaveCount(0)
  await done(page)
  expect((await stored()).pages).toHaveLength(1)
})

test('an app added from the launcher goes on the page that is showing', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { id: 'two', name: 'Second', items: [] }])
  await page.goto('./#/?page=two')
  await page.getByRole('button', { name: 'Find an app' }).click()
  await page.getByRole('button', { name: 'KIP on this page' }).click()
  await page.keyboard.press('Escape')
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect.poll(async () => (await stored()).pages?.[1]?.items).toMatchObject([KIP])
  // Another page has its own icon of it, and taking that off leaves this one.
  await dots(page).getByRole('button', { name: 'Home' }).click()
  const onPage = page.getByRole('button', { name: 'KIP on this page' })
  await page.getByRole('button', { name: 'Find an app' }).click()
  await onPage.click()
  await expect.poll(async () => (await stored()).pages?.[0]?.items).toMatchObject([FREEBOARD, KIP])
  await onPage.click()
  await expect.poll(async () => (await stored()).pages?.[0]?.items).toMatchObject([FREEBOARD])
  expect((await stored()).pages[1].items).toMatchObject([KIP])
})
