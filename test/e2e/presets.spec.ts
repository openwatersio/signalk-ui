import { expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../fixtures'
import { report } from './boat'

const APP_DATA = '/signalk/v1/applicationData'
const HOME = 'signalk-ui/1.0.0/home'
const FREEBOARD = { type: 'app', id: '@signalk/freeboard-sk' }

// Owned by the hooks, so the server is put back even when a test times out.
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(`${APP_DATA}/${scope}/${HOME}`, { data: {} })
}
const seed = async (pages: object[]) => {
  expect((await admin.post(`${APP_DATA}/user/${HOME}/pages`, { data: pages })).ok()).toBe(true)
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

const edit = async (page: Page) => {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit Home' }).click()
}
const done = async (page: Page) => {
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes(`${HOME}/pages`)
  )
  // A tile's menu that is still closing swallows the press on Done.
  await expect(page.locator('[role=menu]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  expect((await saved).ok()).toBe(true)
}
const adding = (page: Page) => page.getByRole('dialog', { name: 'Add a page' })
const kind = (page: Page, name: string) => page.getByRole('region', { name })
const ELECTRICAL = { id: 'power', name: 'Electrical', icon: 'battery', preset: 'electrical', items: [] }

test('offers the ready-made pages that have something to show, and adds one', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  await report(page)
  await page.goto('./')
  await edit(page)
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Add page' }).click()
  await expect(adding(page).getByRole('button', { name: /^Electrical.*4 found$/ })).toBeVisible()
  await expect(adding(page).getByRole('button', { name: /^Tanks.*3 found$/ })).toBeVisible()
  await expect(adding(page).getByRole('button', { name: /^Engines.*1 found$/ })).toBeVisible()
  await adding(page)
    .getByRole('button', { name: /^Electrical/ })
    .click()

  await expect(page.getByRole('heading', { level: 1, name: 'Electrical' })).toBeVisible()
  // A device is known by the name it reports, and one that reports less shows less.
  await expect(kind(page, 'Batteries').getByRole('button', { name: 'Arrange House bank' })).toBeVisible()
  await expect(kind(page, 'Batteries').locator('[data-widget="battery"]')).toHaveCount(2)
  await expect(kind(page, 'Solar').locator('[data-widget="solar-charger"]')).toHaveCount(1)
  await expect(kind(page, 'Chargers').getByText('Shore charger')).toBeVisible()
  await done(page)

  // What it found isn't saved: the page finds it again each time.
  const { pages } = await stored()
  expect(pages[1]).toMatchObject({ preset: 'electrical', name: 'Electrical', icon: 'battery', items: [] })
  const house = kind(page, 'Batteries').getByRole('link', { name: /^House bank: 82%, 12\.8 V, -4\.2 A/ })
  await house.click()
  await expect(page).toHaveURL(/#\/data\/electrical\/batteries\/house\/capacity\/stateOfCharge$/)
})

test('renames a ready-made page that was just added', async ({ page }) => {
  await page.goto('./')
  await edit(page)
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Add page' }).click()
  await adding(page)
    .getByRole('button', { name: /Sailing/ })
    .click()
  // The tab of the page that is showing becomes the field that names it.
  const tab = page.getByRole('navigation', { name: 'Pages' }).locator('button[aria-current]')
  const naming = page.getByRole('textbox', { name: 'Page name' })
  await expect(tab).toHaveText('Sailing')
  await tab.click()
  await expect(naming).toHaveValue('Sailing')
  // A space is kept as it is typed, though a saved name has none at its ends.
  await naming.fill('')
  await naming.pressSequentially('Under way')
  await expect(page.getByRole('heading', { name: 'Under way' })).toBeVisible()
  await done(page)
  expect((await stored()).pages.at(-1)).toMatchObject({ name: 'Under way', preset: 'sailing' })
  // And again once it is saved, from a fresh load.
  await page.reload()
  await edit(page)
  await tab.click()
  await naming.fill('Sail')
  await expect(page.getByRole('heading', { name: 'Sail', exact: true })).toBeVisible()
  await done(page)
  expect((await stored()).pages.at(-1)).toMatchObject({ name: 'Sail', preset: 'sailing' })
})

test('doesn’t offer a page with nothing to show, or one already on Home', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { ...ELECTRICAL }])
  await report(page, { tanks: { fuel: { 0: { currentLevel: { value: 0.5, meta: { units: 'ratio' } } } } } })
  await page.goto('./')
  await edit(page)
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Add page' }).click()
  await expect(adding(page).getByRole('button', { name: /^Tanks.*1 found$/ })).toBeVisible()
  await expect(adding(page).getByRole('button', { name: /^Empty page/ })).toBeVisible()
  await expect(adding(page).getByRole('button', { name: /^Engines/ })).toHaveCount(0)
  await expect(adding(page).getByRole('button', { name: /^Electrical/ })).toHaveCount(0)
})

test('says so when a ready-made page finds nothing', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { ...ELECTRICAL }])
  await page.goto('./#/?page=power')
  await expect(page.getByText('Nothing to show yet')).toBeVisible()
})

test('hides, resizes and moves what a page found, and shows it again', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { ...ELECTRICAL }])
  await report(page)
  await page.goto('./#/?page=power')
  const batteries = kind(page, 'Batteries').locator('[data-widget="battery"]')
  await expect(batteries).toHaveCount(2)
  await edit(page)
  await page.getByRole('button', { name: 'Hide Solar' }).click()
  await expect(kind(page, 'Solar')).toHaveCount(0)

  await page.getByRole('button', { name: 'Arrange Starter battery' }).click()
  await page.getByRole('menuitem', { name: 'Move earlier' }).click()
  await page.getByRole('button', { name: 'Arrange Starter battery' }).click()
  await page.getByRole('menuitem', { name: 'Small' }).click()
  await done(page)
  await expect(batteries.first()).toContainText('Starter battery')

  const { pages } = await stored()
  expect(pages[1]).toMatchObject({
    preset: 'electrical',
    hidden: ['electrical.solar.1'],
    sizes: { 'electrical.batteries.starter': '1x1' },
    items: []
  })
  expect(pages[1].order.slice(0, 2)).toEqual(['electrical.batteries.starter', 'electrical.batteries.house'])

  await edit(page)
  await page.getByRole('button', { name: 'Show 1 hidden' }).click()
  await expect(kind(page, 'Solar')).toBeVisible()
})

test('makes a ready-made page my own', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { ...ELECTRICAL, hidden: ['electrical.chargers.shore'] }])
  await report(page)
  await page.goto('./#/?page=power')
  await expect(page.locator('[data-widget]')).toHaveCount(3)
  await edit(page)
  await page.getByRole('button', { name: 'Make this my own page' }).click()
  // An ordinary page has no headings, and its widgets have settings.
  await expect(kind(page, 'Batteries')).toHaveCount(0)
  await expect(page.locator('[data-widget]')).toHaveCount(3)
  await page.getByRole('button', { name: 'Arrange House bank' }).click()
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeEnabled()
  // And can be carried to another page, as any widget on an ordinary page can.
  await expect(page.getByRole('menuitem', { name: 'Move to Home' })).toBeVisible()
  await page.keyboard.press('Escape')
  await done(page)

  const { pages } = await stored()
  expect(pages[1]).not.toHaveProperty('preset')
  expect(pages[1]).not.toHaveProperty('hidden')
  expect(pages[1]).toMatchObject({ id: 'power', name: 'Electrical' })
  // Each is a widget of its own now, with an id no other widget on Home has.
  expect(pages[1].items.every((item: { id: string }) => /^[0-9a-f]{12}$/.test(item.id))).toBe(true)
  expect(pages[1].items.map((item: { root: string }) => item.root)).toEqual([
    'electrical.batteries.house',
    'electrical.batteries.starter',
    'electrical.solar.1'
  ])
})

test('takes apps and widgets added to it, after what it found', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { ...ELECTRICAL }])
  await report(page)
  await page.goto('./#/?page=power')
  await expect(page.locator('[data-widget]').first()).toBeVisible()
  await edit(page)
  // An app is carried here from another page, as to any page.
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'KIP on Home' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'KIP' })).toBeVisible()
  await done(page)
  const { pages } = await stored()
  expect(pages[1]).toMatchObject({ preset: 'electrical', items: [{ type: 'app', id: '@mxtommy/kip' }] })
  // What the page found is still there, ahead of it.
  await expect(kind(page, 'Batteries')).toBeVisible()
})

test('adds a widget about one device, chosen from the ones the boat has', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  await report(page)
  await page.goto('./')
  await edit(page)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const gallery = page.getByRole('dialog', { name: 'Apps and widgets' })
  await gallery.getByRole('button', { name: 'Widgets', exact: true }).click()
  await gallery.getByRole('list', { name: 'Widgets' }).getByRole('button', { name: /^Tank/ }).click()
  const settings = page.getByRole('dialog', { name: 'Widget settings' })
  const add = settings.getByRole('button', { name: 'Add', exact: true })
  await expect(add).toBeDisabled()
  await settings.getByRole('button', { name: /^Tank/ }).click()
  await expect(settings.getByRole('list', { name: 'Tank' }).getByRole('button')).toHaveCount(3)
  await settings.getByRole('button', { name: /^Fresh water tank 2/ }).click()
  await add.click()
  const tank = page.locator('[data-widget="tank"]')
  // A tall tile is one column wide, and leaves out that it is a tank. Said aloud, it has its whole name.
  await expect(tank).toContainText('Fresh water 2')
  await expect(page.getByRole('button', { name: 'Arrange Fresh water tank 2' })).toBeVisible()
  await expect(tank).toContainText('12%')
  // The zone the level is in colors the whole tile's state.
  await expect(tank).toHaveAttribute('data-state', 'warn')
  await done(page)
  const { pages } = await stored()
  expect(pages[0].items[1]).toMatchObject({ widget: 'tank', root: 'tanks.freshWater.1' })
  expect(pages[0].items[1]).not.toHaveProperty('paths')
})
