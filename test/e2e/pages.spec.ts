import { expect, SIGNED_IN, test, type APIRequestContext, type Locator, type Page } from '../fixtures'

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
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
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
/** Every place in the menu that shows, in order. */
const places = (page: Page) => menu(page).locator('a:visible, button:visible')
const naming = (page: Page) => page.locator('main').getByRole('textbox', { name: 'Dashboard name' })
/** The dashboards, in the menu's order. */
const dashboards = (page: Page) =>
  menu(page)
    .locator('a')
    .evaluateAll((all) =>
      all
        .filter((each) => /#\/(dashboard\/|\?|$)/.test((each as HTMLAnchorElement).href))
        .map((each) => each.textContent)
    )
const choose = async (page: Page, name: string) => {
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name }).click()
  await expect(page.locator('[role=menu]')).toHaveCount(0)
}
const addEmpty = async (page: Page, tap = (row: Locator) => row.click()) => {
  await page.locator('main').getByRole('button', { name: 'Add', exact: true }).first().click()
  await page
    .getByRole('dialog', { name: 'Add', exact: true })
    .getByRole('button', { name: 'Dashboard', exact: true })
    .click()
  await tap(page.getByRole('dialog', { name: 'Add a dashboard' }).getByRole('button', { name: /^Empty dashboard/ }))
  await expect(naming(page)).toBeFocused()
}
/** Drags one thing onto another, and leaves it held. */
const carry = async (page: Page, from: Locator, to: Locator) => {
  const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!]
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 })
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
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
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
  await expect(page).toHaveURL(/#\/dashboard\/sailing$/)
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
  await page.goto('./#/dashboard/sailing')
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
    await edit(page)
    await expect(naming(page)).toHaveAttribute('placeholder', 'Home')
    // One is always left.
    await page.locator('main').getByRole('button', { name: 'More' }).click()
    await expect(page.getByRole('menuitem', { name: 'Remove dashboard' })).toHaveAttribute('aria-disabled', 'true')
  }
})

test('going to a dashboard and arranging them keep the rest of the address', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/?sky=storm')
  await place(page, 'Sailing').click()
  await expect(page).toHaveURL(/#\/dashboard\/sailing\?sky=storm$/)
  await edit(page)
  await choose(page, 'Move earlier')
  await expect(page).toHaveURL(/#\/dashboard\/sailing\?sky=storm$/)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page).toHaveURL(/#\/dashboard\/sailing\?sky=storm$/)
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
  await expect(page).not.toHaveURL(/dashboard/)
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
  await edit(page)
  const last = naming(page)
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
  await edit(page)
  await addEmpty(page)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for everyone' }).click()
  await page.goBack()
  await expect(page).not.toHaveURL(/dashboard/)
  answer()
  await expect(naming(page)).toHaveCount(0)
  await page.waitForTimeout(300)
  await expect(page).not.toHaveURL(/dashboard/)
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
})

test('only the one everybody starts with has a house of its own accord', async ({ page }) => {
  await seed([
    { id: 'home', name: 'Deck', items: [] },
    { id: 'x', name: 'Engine room', items: [] }
  ])
  await page.goto('./')
  await edit(page)
  await choose(page, 'Move later')
  await expect.poll(() => dashboards(page)).toEqual(['Engine room', 'Deck'])
  await expect(page.getByRole('button', { name: 'Icon: House' })).toBeVisible()
  await place(page, 'Engine room').click()
  await expect(page.getByRole('button', { name: 'Choose an icon' })).toBeVisible()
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
  await expect(page).not.toHaveURL(/dashboard/)
})

test('a dashboard starts at its top, and coming back returns to where it was scrolled', async ({ page }) => {
  await seed(TWO)
  await page.setViewportSize({ width: 1180, height: 220 })
  await page.goto('./#/dashboard/sailing')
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
  for (const address of ['./#/?page=nope', './#/dashboard/nope']) {
    await page.goto(address)
    await page.reload()
    await expect(tile(page, 'Freeboard-SK')).toBeVisible()
    await expect(place(page, 'Home')).toHaveAttribute('aria-current', 'page')
  }
})

test('an address by an id becomes the one by name, and Back goes past it', async ({ page }) => {
  await seed(TWO)
  for (const [address, now] of [
    // As versions 0.1.0 to 0.3.1 have it.
    ['./#/?page=sail', /#\/dashboard\/sailing$/],
    ['./#/?sky=storm&page=sail', /#\/dashboard\/sailing\?sky=storm$/],
    ['./#/dashboard/sail', /#\/dashboard\/sailing$/]
  ] as const) {
    await page.goto('./#/data')
    await expect(page.getByRole('heading', { level: 1, name: 'Data' })).toBeVisible()
    await page.goto(address)
    await expect(tile(page, 'KIP')).toBeVisible()
    await expect(page).toHaveURL(now)
    await expect(page).toHaveTitle('Sailing · Signal K')
    await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
    await page.goBack()
    await expect(page.getByRole('heading', { level: 1, name: 'Data' })).toBeVisible()
  }
})

test('a new name is in the address once it is done, and Back still finds the dashboard', async ({ page }) => {
  await seed([...TWO, { id: 'other', name: 'Tanks', items: [PANEL] }])
  await page.goto('./')
  await place(page, 'Sailing').click()
  await place(page, 'Tanks').click()
  await expect(page).toHaveURL(/#\/dashboard\/tanks$/)
  await page.goBack()
  await expect(page).toHaveURL(/#\/dashboard\/sailing$/)
  await place(page, 'Tanks').click()
  await place(page, 'Sailing').click()
  await edit(page)
  await naming(page).fill('Météo')
  await expect(place(page, 'Météo')).toHaveAttribute('aria-current', 'page')
  await expect(page).toHaveURL(/#\/dashboard\/sailing$/)
  await done(page)
  await expect(page).toHaveURL(/#\/dashboard\/meteo$/)
  await page.goBack()
  await expect(page).toHaveURL(/#\/dashboard\/tanks$/)
  // This entry has the name it had then.
  await page.goBack()
  await expect(page).toHaveURL(/#\/dashboard\/meteo$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Météo' })).toBeVisible()
})

test('an address with the first dashboard’s name keeps it through editing, and one without stays without', async ({
  page
}) => {
  await seed(TWO)
  await page.goto('./#/dashboard/home')
  await edit(page)
  await naming(page).fill('Saloon')
  await done(page)
  await expect(page).toHaveURL(/#\/dashboard\/saloon$/)
  await place(page, 'Saloon').click()
  await expect(page).toHaveURL(/#\/$/)
  await edit(page)
  await choose(page, 'Move later')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page).toHaveURL(/#\/$/)
})

test('an address by an id stays while other dashboards stand in for the boat’s', async ({ page }) => {
  const saved = await admin.post(`${APP_DATA}/global/${HOME}/pages`, {
    data: [{ items: [FREEBOARD] }, { id: 'mine', name: 'Underway', items: [KIP] }]
  })
  expect(saved.ok()).toBe(true)
  let isFailing = true
  await page.route(`**${APP_DATA}/global/**`, (route) =>
    isFailing ? route.fulfill({ status: 500 }) : route.fallback()
  )
  // The dashboards of a boat nobody has arranged have one with this id.
  await page.goto('./#/?page=underway')
  await expect(place(page, 'Underway')).toHaveAttribute('aria-current', 'page')
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/#\/\?page=underway$/)
  isFailing = false
  await page.reload()
  await expect(place(page, 'Home')).toHaveAttribute('aria-current', 'page')
  await expect(place(page, 'Underway')).toBeVisible()
  await expect(page).toHaveURL(/#\/\?page=underway$/)
})

test('adds a dashboard, names it where its name shows, and keeps it once it is done', async ({ page }) => {
  await seed([{ items: [FREEBOARD, PANEL] }])
  await page.goto('./')
  await edit(page)
  await addEmpty(page)
  // It opens at once and the menu follows each change, but nothing is saved until Done.
  await expect(place(page, 'Dashboard 2')).toHaveAttribute('aria-current', 'page')
  await page.keyboard.type('Engine room')
  await page.getByRole('button', { name: 'Choose an icon' }).click()
  await page.getByRole('dialog', { name: 'Icon' }).getByRole('button', { name: 'Engine' }).click()
  await expect(page.getByRole('button', { name: 'Icon: Engine' })).toBeVisible()
  await expect(place(page, 'Engine room')).toHaveAttribute('aria-current', 'page')
  expect((await stored()).pages).toHaveLength(1)
  await done(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Engine room' })).toBeVisible()
  await expect(page.getByText('Nothing on this dashboard')).toBeVisible()
  const { pages } = await stored()
  expect(pages[0]).toMatchObject({ id: 'home', items: [FREEBOARD, PANEL] })
  expect(pages[1]).toMatchObject({ name: 'Engine room', icon: 'engine', items: [] })
  await expect(page).toHaveURL(/#\/dashboard\/engine-room$/)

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
  await expect.poll(() => dashboards(page)).toEqual(['Home', 'Sailing'])
  await edit(page)
  await choose(page, 'Move later')
  await expect.poll(() => dashboards(page)).toEqual(['Sailing', 'Home'])
  // The one that was showing still is.
  await expect(place(page, 'Home')).toHaveAttribute('aria-current', 'page')
  await done(page)
  await expect(page).toHaveURL(/#\/dashboard\/home$/)
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  expect((await stored()).pages).toMatchObject([
    { id: 'sail', name: 'Sailing' },
    { id: 'home', name: 'Home', icon: 'home' }
  ])

  await edit(page)
  await naming(page).fill('Saloon')
  await done(page)
  await expect(place(page, 'Saloon')).toHaveAttribute('aria-current', 'page')
  // A link that was saved goes by neither its name nor where it is.
  for (const [id, app] of [
    ['sail', 'KIP'],
    ['home', 'Freeboard-SK']
  ] as const) {
    await page.goto(`./#/?page=${id}`)
    await expect(tile(page, app)).toBeVisible()
  }

  await edit(page)
  await choose(page, 'Remove dashboard')
  await page
    .getByRole('alertdialog', { name: 'Remove Saloon?' })
    .getByRole('button', { name: 'Remove dashboard' })
    .click()
  await expect.poll(() => dashboards(page)).toEqual(['Sailing'])
  await expect(tile(page, 'KIP')).toBeVisible()
  await done(page)
  expect((await stored()).pages).toHaveLength(1)
})

test('a name saved for the first dashboard shows in the menu, and clearing it gives Home back', async ({ page }) => {
  await seed([{ id: 'home', name: 'Saloon', icon: 'fish', items: [FREEBOARD] }, TWO[1]!])
  await page.goto('./#/data')
  await place(page, 'Saloon').click()
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await edit(page)
  await naming(page).fill('')
  await expect(place(page, 'Home')).toBeVisible()
  await done(page)
  expect((await stored()).pages[0]).not.toHaveProperty('name')
})

test('a dashboard is dragged to its place in the menu, only while editing', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  await expect(tile(page, 'Freeboard-SK')).toBeVisible()
  await carry(page, place(page, 'Sailing'), place(page, 'Home'))
  await page.mouse.up()
  expect(await dashboards(page)).toEqual(['Home', 'Sailing'])
  await page.goto('./')
  await edit(page)
  await carry(page, place(page, 'Sailing'), place(page, 'Home'))
  await page.mouse.up()
  await expect.poll(() => dashboards(page)).toEqual(['Sailing', 'Home'])
  // Letting go of it isn't a touch on it, which would open it.
  await expect(place(page, 'Home')).toHaveAttribute('aria-current', 'page')
  // Touching one opens it, still being edited.
  await place(page, 'Sailing').click()
  await expect(naming(page)).toHaveValue('Sailing')
  await done(page)
  expect((await stored()).pages.map(({ id }: { id: string }) => id)).toEqual(['sail', 'home'])
})

test('each dashboard shows a handle while editing, when there is more than one', async ({ page }) => {
  await seed(TWO)
  await page.goto('./')
  const handles = page.locator('nav [data-handle]')
  await expect(place(page, 'Sailing')).toBeVisible()
  await expect(handles).toHaveCount(0)
  await edit(page)
  await expect(handles).toHaveCount(2)
  await choose(page, 'Remove dashboard')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove dashboard' }).click()
  await expect(handles).toHaveCount(0)
})

test('dragging past the first on an upright tablet puts it first', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  const extra = (name: string) => ({ id: name.toLowerCase(), name, items: [] })
  await seed([...TWO, extra('Tanks'), extra('Anchor')])
  await page.goto('./')
  await edit(page)
  await carry(page, place(page, 'Sailing'), place(page, 'Home'))
  await page.mouse.move(10, 5, { steps: 6 })
  await page.waitForTimeout(200)
  await page.mouse.up()
  await expect.poll(() => dashboards(page)).toEqual(['Sailing', 'Home', 'Tanks', 'Anchor'])
  await expect(page.locator('[role=menu]')).toHaveCount(0)
})

test('on a phone a dashboard is dragged from More to the bar, and back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  const extra = (name: string) => ({ id: name.toLowerCase(), name, items: [] })
  await seed([...TWO, extra('Electrical'), extra('Tanks'), extra('Anchor')])
  await page.goto('./')
  await edit(page)
  const more = menu(page).getByRole('button', { name: 'More' })
  const inMore = (name: string) => page.getByRole('menuitem', { name, exact: true })
  await more.click()
  await carry(page, inMore('Tanks'), place(page, 'Sailing'))
  await page.mouse.up()
  await expect(places(page)).toHaveText(['Home', 'Tanks', 'Sailing', 'Notifications', 'More'])
  await expect(page.getByRole('menuitem')).toHaveText(['Settings', 'Plugins', 'Data', 'Anchor', 'Electrical'])

  // Held over More, it opens.
  await page.keyboard.press('Escape')
  await expect(page.locator('[role=menu]')).toHaveCount(0)
  await carry(page, place(page, 'Tanks'), more)
  await expect(inMore('Anchor')).toBeVisible()
  // It has finished opening.
  await page.waitForTimeout(300)
  const to = (await inMore('Anchor').boundingBox())!
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
  await page.mouse.up()
  await expect(places(page)).toHaveText(['Home', 'Sailing', 'Electrical', 'Notifications', 'More'])
  await expect(page.getByRole('menuitem')).toHaveText(['Settings', 'Plugins', 'Data', 'Tanks', 'Anchor'])
  await done(page)
  expect((await stored()).pages.map(({ id }: { id: string }) => id)).toEqual([
    'home',
    'sail',
    'electrical',
    'anchor',
    'tanks'
  ])
})

test('Cancel leaves the dashboards as they were, and Escape loses nothing that was changed', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/dashboard/sailing')
  await edit(page)
  await page.keyboard.press('Escape')
  await expect(naming(page)).toHaveCount(0)
  await edit(page)
  const asking = page.getByRole('alertdialog', { name: 'Remove Sailing?' })
  await choose(page, 'Remove dashboard')
  await asking.getByRole('button', { name: 'Cancel' }).click()
  await expect(place(page, 'Sailing')).toBeVisible()
  await choose(page, 'Remove dashboard')
  await asking.getByRole('button', { name: 'Remove dashboard' }).click()
  await expect(asking).toHaveCount(0)
  await expect(place(page, 'Sailing')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(naming(page)).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
  await expect(tile(page, 'KIP')).toBeVisible()
  expect((await stored()).pages).toEqual(TWO)
})

test('one that was added and isn’t kept leads back to where it started', async ({ page }) => {
  await seed(TWO)
  await page.goto('./#/dashboard/sailing')
  await edit(page)
  await addEmpty(page)
  await choose(page, 'Remove dashboard')
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
  await addEmpty(page)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
  expect((await stored()).pages).toEqual(TWO)

  await edit(page)
  await addEmpty(page)
  await page.keyboard.type('Anchor')
  await done(page)
  await expect(place(page, 'Anchor')).toHaveAttribute('aria-current', 'page')
  await page.goBack()
  await expect(place(page, 'Sailing')).toHaveAttribute('aria-current', 'page')
})

test('adding one from an empty dashboard starts editing', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { id: 'e', name: 'Empty', items: [] }])
  await page.goto('./#/dashboard/empty')
  await addEmpty(page)
  await expect(naming(page)).toHaveValue('Dashboard 3')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(place(page, 'Empty')).toHaveAttribute('aria-current', 'page')
  expect((await stored()).pages).toHaveLength(2)
})

test('on a slow device, a dashboard that was added is named and not the one before it', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { id: 'e', name: 'Empty', items: [] }])
  // React shows another dashboard when it has the time, for which it sends itself a message. This makes that wait, and
  // answers taps and keys as fast as ever.
  await page.addInitScript(() => {
    const post = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (...args: unknown[]) {
      const send = () => Reflect.apply(post, this, args)
      if (document.documentElement.dataset.slow) setTimeout(send, 1000)
      else send()
    }
  })
  await page.goto('./#/dashboard/empty')
  const focused = await page.evaluateHandle(() => {
    const names: string[] = []
    addEventListener('focusin', ({ target }) => {
      if (target instanceof HTMLInputElement && target.ariaLabel === 'Dashboard name') names.push(target.value)
    })
    return names
  })
  // It can seem that nothing happened, so someone taps again or closes the sheet.
  await addEmpty(page, async (row) => {
    await page.evaluate(() => (document.documentElement.dataset.slow = 'yes'))
    await row.click({ clickCount: 2 })
    await page.keyboard.press('Escape')
  })
  expect(await focused.jsonValue()).toEqual(['Dashboard 3'])
  await page.keyboard.type('Anchor')
  await expect.poll(() => dashboards(page)).toEqual(['Home', 'Empty', 'Anchor'])
})

test('the bar takes over the name once it scrolls away, while editing too', async ({ page }) => {
  await seed(TWO)
  await page.setViewportSize({ width: 1180, height: 230 })
  await page.goto('./#/dashboard/sailing')
  await expect(tile(page, 'KIP')).toBeVisible()
  const small = page.locator('[data-slot="bar-title"]')
  const main = page.locator('main')
  await expect(small).toHaveCSS('opacity', '0')
  await edit(page)
  await main.evaluate((element) => element.scrollTo({ top: 0 }))
  await expect(small).toHaveCSS('opacity', '0')
  await main.evaluate((element) => element.scrollTo({ top: 200 }))
  await expect(small).toHaveCSS('opacity', '1')
})

test('the name has room at every size, and the page under it doesn’t move', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { id: 'sail', name: 'Sailing', items: [FREEBOARD] }])
  for (const [width, height] of [
    [320, 600],
    [390, 760],
    [820, 1180],
    [1280, 800]
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const address of ['./#/', './#/dashboard/sailing']) {
      await page.goto(address)
      const icon = tile(page, 'Freeboard-SK').locator('img, svg').first()
      // What the boat is doing shows under its name once its data has come.
      if (address === './#/') await expect(page.locator('main h1 + p')).toContainText(' · ')
      else await expect(page.getByRole('heading', { level: 1, name: 'Sailing' })).toBeVisible()
      // A window that was just resized can still be laid out for its old size.
      await expect(page.locator('main [data-board]')).toHaveCount(width >= 820 ? 1 : 0)
      const before = (await icon.boundingBox())!
      await edit(page)
      expect((await naming(page).boundingBox())!.width).toBeGreaterThan(200)
      // A window that was just resized can still be changing how the dashboard is laid out.
      await expect.poll(async () => Math.abs(((await icon.boundingBox())?.y ?? Infinity) - before.y)).toBeLessThan(2)
      expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0)
      await page.keyboard.press('Escape')
    }
  }
})

test('an app added from the launcher goes on the dashboard that is showing', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { id: 'two', name: 'Second', items: [] }])
  await page.goto('./#/?page=two')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByRole('button', { name: 'KIP on this dashboard' }).click()
  await page.keyboard.press('Escape')
  await expect(tile(page, 'KIP')).toBeVisible()
  await expect.poll(async () => (await stored()).pages?.[1]?.items).toMatchObject([KIP])
  // Another page has its own icon of it, and taking that off leaves this one.
  await place(page, 'Home').click()
  const onPage = page.getByRole('button', { name: 'KIP on this dashboard' })
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await onPage.click()
  await expect.poll(async () => (await stored()).pages?.[0]?.items).toMatchObject([FREEBOARD, KIP])
  await onPage.click()
  await expect.poll(async () => (await stored()).pages?.[0]?.items).toMatchObject([FREEBOARD])
  expect((await stored()).pages[1].items).toMatchObject([KIP])
})
