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
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: /^Edit (?!dashboards)/ }).click()
}
const done = async (page: Page) => {
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes(`${HOME}/pages`)
  )
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  expect((await saved).ok()).toBe(true)
}
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' })
/** A dashboard's place in the menu, which is the one way to it. */
const place = (page: Page, name: string) => menu(page).getByRole('link', { name, exact: true })
/** The same while the list is open, which keeps the menu in sight and out of reach. */
const placeBehind = (page: Page, name: string) =>
  page.locator('nav[aria-label="Main"] a:visible').filter({ hasText: new RegExp(`^${name}$`) })
/** Every place in the menu that shows, in order. */
const places = (page: Page) => menu(page).locator('a:visible, button:visible')
const list = (page: Page) => page.getByRole('dialog', { name: 'Edit dashboards' })
const names = (page: Page) =>
  list(page)
    .getByRole('textbox', { name: 'Dashboard name' })
    .evaluateAll((all) => all.map((each) => (each as HTMLInputElement).value || (each as HTMLInputElement).placeholder))
const openList = async (page: Page) => {
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit dashboards' }).click()
  await expect(list(page)).toBeVisible()
}
const moveUp = async (page: Page, name: string) => {
  await list(page)
    .getByRole('button', { name: `Move ${name}`, exact: true })
    .click()
  await page.getByRole('menuitem', { name: 'Move up' }).click()
  await expect(page.locator('[role=menu]')).toHaveCount(0)
}
const addEmpty = async (page: Page) => {
  await list(page).getByRole('button', { name: 'Add a dashboard' }).click()
  await page
    .getByRole('dialog', { name: 'Add a dashboard' })
    .getByRole('button', { name: /^Empty dashboard/ })
    .click()
}
const tile = (page: Page, name: string) => page.locator('main ul > li').filter({ hasText: name })

test('a phone shows five places, and keeps Notifications in its bar when there are more', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  const extra = (name: string) => ({ id: name.toLowerCase(), name, items: [] })
  await seed([{ items: [FREEBOARD] }])
  await page.goto('./')
  await expect(places(page)).toHaveText(['Home', 'Data', 'Plugins', 'Notifications', 'Settings'])
  await seed(TWO)
  await page.reload()
  await expect(places(page)).toHaveText(['Home', 'Sailing', 'Data', 'Notifications', 'More'])
  await seed([...TWO, extra('Electrical'), extra('Tanks'), extra('Anchor')])
  await page.reload()
  await expect(places(page)).toHaveText(['Home', 'Sailing', 'Electrical', 'Notifications', 'More'])

  const more = menu(page).getByRole('button', { name: 'More' })
  await more.click()
  await expect(page.getByRole('menuitem')).toHaveText(['Settings', 'Plugins', 'Data', 'Anchor', 'Tanks'])
  // The next dashboard is nearest to the button, and a line parts the dashboards from the rest.
  await expect(page.getByRole('menu').locator('> *').nth(3)).toHaveRole('separator')
  await page.getByRole('menuitem', { name: 'Tanks' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Tanks' })).toBeVisible()
  await expect(more).toHaveAttribute('aria-current', 'page')
  await expect(place(page, 'Home')).not.toHaveAttribute('aria-current')
  // The narrowest phones have the same five, and nothing runs off the side.
  await page.setViewportSize({ width: 320, height: 600 })
  await expect(places(page)).toHaveCount(5)
  expect(await menu(page).evaluate((nav) => nav.scrollWidth - nav.clientWidth)).toBe(0)
})

test('a menu down the side scrolls when it has more than fits', async ({ page }) => {
  const many = Array.from({ length: 14 }, (_, index) => ({ id: `d${index}`, name: `Deck ${index}`, items: [] }))
  await seed([...TWO, ...many])
  await page.goto('./#/data')
  await place(page, 'Deck 13').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Deck 13' })).toBeVisible()
  await place(page, 'Settings').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
})

test('shows only Home until it knows which dashboards were saved', async ({ page }) => {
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
  // Long enough for what has come to be drawn. The dashboards of a new Home would show by now.
  await page.waitForTimeout(500)
  await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
  await expect(places(page)).toHaveText(['Home', 'Data', 'Plugins', 'Notifications', 'Settings'])
  answer()
  await expect(places(page)).toHaveText(['Home', 'Sailing', 'Data', 'Plugins', 'Notifications', 'Settings'])
})

test('each dashboard has an address to save, and Back returns to the one before', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(place(page, 'Home')).toHaveAttribute('aria-current', 'page')

  await place(page, 'Sailing').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()
  // The tab and history go by the same name.
  await expect(page).toHaveTitle('Sailing · Signal K')
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect(tile(page, 'Freeboard-SK')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/\?page=sail$/)
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
  await expect(place(page, 'Home')).not.toHaveAttribute('aria-current')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()

  await place(page, 'Data').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Data' })).toBeVisible()
  await expect(menu(page).locator('[aria-current]')).toHaveText('Data')
  await place(page, 'Home').click()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(page).toHaveURL(/#\/$/)
  await place(page, 'Sailing').click()
  await expect(tile(page, 'KIP')).toBeVisible()
  await page.goBack()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await page.goForward()
  await expect(tile(page, 'KIP')).toBeVisible()
})

test('an app opened from a dashboard leaves that dashboard marked in the menu', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await tile(page, 'KIP').getByRole('link').click()
  await expect(page).toHaveURL(/#\/apps\//)
  await expect(menu(page).locator('[aria-current]')).toHaveText('Sailing')
})

test('the menu is there though what was saved has no dashboards', async ({ page }) => {
  for (const pages of [[], [null as unknown as object]]) {
    await seed(pages)
    await page.goto('./')
    await page.reload()
    await expect(place(page, 'Home')).toHaveAttribute('aria-current', 'page')
    await openList(page)
    await expect.poll(() => names(page)).toEqual(['Home'])
    await expect(list(page).getByRole('button', { name: 'Remove Home' })).toBeDisabled()
  }
})

test('going to a dashboard and arranging them keep the rest of the address', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?sky=storm')
  await place(page, 'Sailing').click()
  await expect(page).toHaveURL(/#\/\?sky=storm&page=sail$/)
  await openList(page)
  await list(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(page).toHaveURL(/#\/\?sky=storm&page=sail$/)
  await place(page, 'Home').click()
  await expect(page).toHaveURL(/#\/\?sky=storm$/)
})

test('Back closes settings that were open for the dashboard it leaves', async ({ page }) => {
  await seed([{ items: [KIP] }, TWO[1]!])
  await page.goto('./')
  await place(page, 'Sailing').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()
  await edit(page)
  await tile(page, 'KIP')
    .getByRole('button', { name: /^Arrange / })
    .click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await expect(page.getByRole('dialog', { name: 'Widget settings' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Widget settings' })).toHaveCount(0)
  await expect(page).not.toHaveURL(/page=/)
})

test('what is changed while saving for everyone is still answering stays', async ({ page }) => {
  await seed(TWO)
  let answer = () => {}
  const answered = new Promise<void>((resolve) => (answer = resolve))
  await page.route(`**${APP_DATA}/global/**`, async (route) => {
    if (route.request().method() === 'POST') await answered
    await route.continue()
  })
  await page.goto('./')
  await openList(page)
  const last = list(page).getByRole('textbox', { name: 'Dashboard name' }).last()
  await last.fill('Passage')
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes('/global/')
  )
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for everyone' }).click()
  await last.fill('Offshore')
  answer()
  await saved
  await page.waitForTimeout(500)
  await expect(last).toHaveValue('Offshore')
})

test('arranging the dashboards leaves the one behind them where it was scrolled', async ({ page }) => {
  await seed(TWO)
  await page.setViewportSize({ width: 1180, height: 300 })
  await page.goto('./')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  const main = page.locator('main')
  const top = () => main.evaluate((element) => element.scrollTop)
  await main.getByRole('button', { name: 'More' }).click()
  const choice = page.getByRole('menuitem', { name: 'Edit dashboards' })
  await expect(choice).toBeEnabled()
  // The test's own click on More scrolls the page to reach it.
  await main.evaluate((element) => element.scrollTo({ top: 30 }))
  const at = await top()
  expect(at).toBeGreaterThan(0)
  await choice.click()
  await expect(list(page)).toBeVisible()
  expect(await top()).toBe(at)
  await list(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(list(page)).toHaveCount(0)
  expect(await top()).toBe(at)
})

test('Back isn’t undone by a save for everyone that is answered after it', async ({ page }) => {
  await seed(TWO)
  let answer = () => {}
  const answered = new Promise<void>((resolve) => (answer = resolve))
  await page.route(`**${APP_DATA}/global/**`, async (route) => {
    if (route.request().method() === 'POST') await answered
    await route.continue()
  })
  await page.goto('./')
  await place(page, 'Sailing').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()
  await openList(page)
  await addEmpty(page)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for everyone' }).click()
  await page.goBack()
  await expect(page).not.toHaveURL(/page=/)
  answer()
  await expect(list(page)).toHaveCount(0)
  await page.waitForTimeout(300)
  await expect(page).not.toHaveURL(/page=/)
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
})

test('only the one everybody starts with has a house of its own accord', async ({ page }) => {
  await seed([
    { id: 'home', name: 'Deck', items: [] },
    { id: 'x', name: 'Engine room', items: [] }
  ])
  await page.goto('./')
  await openList(page)
  await moveUp(page, 'Engine room')
  await expect(list(page).getByRole('listitem').first().getByRole('button', { name: 'Choose an icon' })).toBeVisible()
  await expect(list(page).getByRole('listitem').last().getByRole('button', { name: 'Icon: House' })).toBeVisible()
})

test('neither a swipe nor an arrow key leaves a dashboard', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.mouse.move(600, 400)
  await page.mouse.wheel(400, 0)
  await page.waitForTimeout(300)
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await expect(page).not.toHaveURL(/page=/)
})

test('a dashboard starts at its top, and coming back returns to where it was scrolled', async ({ page }) => {
  await seed(TWO)
  await page.setViewportSize({ width: 1180, height: 220 })
  await page.goto('./#/?page=sail')
  await expect(tile(page, 'KIP')).toBeVisible()
  const main = page.locator('main')
  const top = () => main.evaluate((element) => element.scrollTop)
  await main.evaluate((element) => element.scrollTo({ top: 30 }))
  // A click scrolls its target clear of the bar first, so where the page stands is read once the tile is in place.
  const link = tile(page, 'KIP').getByRole('link')
  await link.scrollIntoViewIfNeeded()
  const at = await top()
  expect(at).toBeGreaterThan(0)
  await link.click()
  await expect(page).toHaveURL(/#\/apps\//)
  await page.goBack()
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect.poll(top).toBe(at)
  await place(page, 'Home').click()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  expect(await top()).toBe(0)
  await page.goBack()
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect.poll(top).toBe(at)
})

test('an address for a dashboard that is gone shows the first', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=nope')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
})

test('adds a dashboard, names it, and shows it once the list is done', async ({ page }) => {
  await seed([{ items: [FREEBOARD, PANEL] }])
  await page.goto('./')
  await openList(page)
  await addEmpty(page)
  // The menu follows each change, and nothing is saved until Done.
  await expect(placeBehind(page, 'Dashboard 2')).toBeVisible()
  await list(page).getByRole('textbox', { name: 'Dashboard name' }).last().fill('Engine room')
  await list(page).getByRole('button', { name: 'Choose an icon' }).click()
  await page.getByRole('dialog', { name: 'Icon' }).getByRole('button', { name: 'Engine' }).click()
  await expect(list(page).getByRole('button', { name: 'Icon: Engine' })).toBeVisible()
  await expect(placeBehind(page, 'Engine room')).toBeVisible()
  expect((await stored()).pages).toHaveLength(1)
  await done(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Engine room' })).toBeVisible()
  await expect(page.getByText('Nothing on this dashboard')).toBeVisible()
  const { pages } = await stored()
  expect(pages[0]).toMatchObject({ id: 'home', items: [FREEBOARD, PANEL] })
  expect(pages[1]).toMatchObject({ name: 'Engine room', icon: 'engine', items: [] })
  await expect(page).toHaveURL(new RegExp(`page=${pages[1].id}$`))

  // Something is carried to it, and the menu still leads to it while Home is being edited.
  await place(page, 'Home').click()
  await edit(page)
  await tile(page, 'Instrument Panel')
    .getByRole('button', { name: /^Arrange / })
    .click()
  await page.getByRole('menuitem', { name: 'Move to Engine room' }).click()
  await expect(tile(page, 'Instrument Panel')).toHaveCount(0)
  await place(page, 'Engine room').click()
  await expect(tile(page, 'Instrument Panel')).toBeVisible()
  await done(page)
  expect((await stored()).pages.map(({ items }: { items: object[] }) => items)).toMatchObject([[FREEBOARD], [PANEL]])
})

test('Home is renamed, moved and removed like any other, and saved links still lead to it', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await openList(page)
  await expect.poll(() => names(page)).toEqual(['Home', 'Sailing'])
  await moveUp(page, 'Sailing')
  await expect.poll(() => names(page)).toEqual(['Sailing', 'Home'])
  await expect(page.locator('nav[aria-label="Main"] a').first()).toHaveText('Sailing')
  // The one that was showing still is.
  await expect(placeBehind(page, 'Home')).toHaveAttribute('aria-current', 'page')
  await done(page)
  await expect(page).toHaveURL(/#\/\?page=home$/)
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  expect((await stored()).pages).toMatchObject([
    { id: 'sail', name: 'Sailing' },
    { id: 'home', name: 'Home', icon: 'home' }
  ])

  await openList(page)
  await list(page).getByRole('textbox', { name: 'Dashboard name' }).last().fill('Saloon')
  await done(page)
  await expect(place(page, 'Saloon')).toHaveAttribute('aria-current', 'page')
  // A link that was saved goes by neither its name nor where it is.
  for (const [id, app] of [
    ['home', 'Freeboard-SK'],
    ['sail', 'KIP']
  ] as const) {
    await page.goto(`./#/?page=${id}`)
    await expect(tile(page, app)).toBeVisible()
  }

  await openList(page)
  await list(page).getByRole('button', { name: 'Remove Saloon' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove dashboard' }).click()
  await expect.poll(() => names(page)).toEqual(['Sailing'])
  // One is always left.
  await expect(list(page).getByRole('button', { name: 'Remove Sailing' })).toBeDisabled()
  await done(page)
  expect((await stored()).pages).toHaveLength(1)
})

test('a name saved for the first dashboard shows in the menu, and clearing it gives Home back', async ({ page }) => {
  await seed([{ id: 'home', name: 'Saloon', icon: 'fish', items: [FREEBOARD] }, TWO[1]!])
  await page.goto('./#/data')
  await place(page, 'Saloon').click()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await openList(page)
  await list(page).getByRole('textbox', { name: 'Dashboard name' }).first().fill('')
  await expect(placeBehind(page, 'Home')).toBeVisible()
  await done(page)
  expect((await stored()).pages[0]).not.toHaveProperty('name')
})

test('a dashboard is dragged by its handle', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await openList(page)
  const at = async (name: string) =>
    (await list(page)
      .getByRole('button', { name: `Move ${name}`, exact: true })
      .boundingBox())!
  const [from, to] = [await at('Sailing'), await at('Home')]
  await page.mouse.move(from.x + 20, from.y + 20)
  await page.mouse.down()
  await page.mouse.move(to.x + 20, to.y + 10, { steps: 12 })
  await page.mouse.up()
  await expect.poll(() => names(page)).toEqual(['Sailing', 'Home'])
  // Letting go of a handle isn't a touch on it, which would open its menu.
  await expect(page.locator('[role=menu]')).toHaveCount(0)
})

test('Cancel leaves the dashboards as they were, and Escape loses nothing that was changed', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await openList(page)
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  await openList(page)
  await list(page).getByRole('button', { name: 'Remove Sailing' }).click()
  const asking = page.getByRole('alertdialog', { name: 'Remove Sailing?' })
  await asking.getByRole('button', { name: 'Cancel' }).click()
  await expect.poll(() => names(page)).toEqual(['Home', 'Sailing'])
  await list(page).getByRole('button', { name: 'Remove Sailing' }).click()
  await asking.getByRole('button', { name: 'Remove dashboard' }).click()
  await expect(placeBehind(page, 'Sailing')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => names(page)).toEqual(['Home'])
  await list(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
  await expect(tile(page, 'KIP')).toBeVisible()
  expect((await stored()).pages).toEqual(TWO)
})

test('closing the dashboards to add leaves the list open', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await openList(page)
  await list(page).getByRole('button', { name: 'Add a dashboard' }).click()
  await expect(page.getByRole('dialog', { name: 'Add a dashboard' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Add a dashboard' })).toHaveCount(0)
  await expect(list(page)).toBeVisible()
})

test('a dashboard that is added opens behind the list, ready to be named', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?page=sail')
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
  await openList(page)
  await addEmpty(page)
  const naming = list(page).getByRole('textbox', { name: 'Dashboard name' }).last()
  await expect(naming).toBeFocused()
  await expect(placeBehind(page, 'Dashboard 3')).toHaveAttribute('aria-current', 'page')
  await page.keyboard.type('Anchor')
  await expect(placeBehind(page, 'Anchor')).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('main h1')).toHaveText('Anchor')

  // One that is removed again, or not kept, leads back to where it started.
  await list(page).getByRole('button', { name: 'Remove Anchor' }).click()
  await expect(placeBehind(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
  await addEmpty(page)
  await expect(placeBehind(page, 'Dashboard 3')).toHaveAttribute('aria-current', 'page')
  await list(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
  expect((await stored()).pages).toEqual(TWO)

  await openList(page)
  await addEmpty(page)
  await expect(naming).toBeFocused()
  await page.keyboard.type('Anchor')
  await done(page)
  await expect(place(page, 'Anchor')).toHaveAttribute('aria-current', 'page')
  await page.goBack()
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
})

test('the dashboards to add are where the list is', async ({ page }) => {
  await seed(TWO)
  for (const [width, height] of [
    [390, 760],
    [820, 1180],
    [1280, 800]
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('./')
    await openList(page)
    await list(page).getByRole('button', { name: 'Add a dashboard' }).click()
    const adding = page.getByRole('dialog', { name: 'Add a dashboard' })
    await expect(adding).toBeVisible()
    const under = (await page.locator('[role=dialog][aria-label="Edit dashboards"]').boundingBox())!
    const over = (await adding.boundingBox())!
    expect([over.x, over.width]).toEqual([under.x, under.width])
    // On a phone both stand on the bar.
    if (width < 768) expect(over.y + over.height).toBeCloseTo(under.y + under.height, 0)
    else expect(over.y).toBeCloseTo(under.y, 0)
  }
})

test('the list stands on a phone’s bar and leaves the menu clear', async ({ page }) => {
  await seed(TWO)
  for (const [width, height] of [
    [390, 760],
    [820, 1180],
    [1280, 800]
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('./')
    await openList(page)
    const [box, nav] = [
      (await list(page).boundingBox())!,
      (await page.locator('nav[aria-label="Main"]').boundingBox())!
    ]
    if (width < 768) expect(Math.abs(box.y + box.height - nav.y)).toBeLessThanOrEqual(1)
    else expect(box.x).toBeGreaterThan(nav.x + nav.width)
    await list(page).getByRole('button', { name: 'Cancel' }).click()
  }
})

test('an app added from the launcher goes on the dashboard that is showing', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { id: 'two', name: 'Second', items: [] }])
  await page.goto('./#/?page=two')
  await page.getByRole('button', { name: 'Find an app' }).click()
  await page.getByRole('button', { name: 'KIP on this dashboard' }).click()
  await page.keyboard.press('Escape')
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect.poll(async () => (await stored()).pages?.[1]?.items).toMatchObject([KIP])
  // Another page has its own icon of it, and taking that off leaves this one.
  await place(page, 'Home').click()
  const onPage = page.getByRole('button', { name: 'KIP on this dashboard' })
  await page.getByRole('button', { name: 'Find an app' }).click()
  await onPage.click()
  await expect.poll(async () => (await stored()).pages?.[0]?.items).toMatchObject([FREEBOARD, KIP])
  await onPage.click()
  await expect.poll(async () => (await stored()).pages?.[0]?.items).toMatchObject([FREEBOARD])
  expect((await stored()).pages[1].items).toMatchObject([KIP])
})
