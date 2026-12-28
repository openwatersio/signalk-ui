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
const edit = async (page: Page) => {
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
}
/** The dashboards there are to add. */
const offer = async (page: Page) => {
  await edit(page)
  await page.locator('main').getByRole('button', { name: 'Add', exact: true }).first().click()
  await page
    .getByRole('dialog', { name: 'Add', exact: true })
    .getByRole('button', { name: 'Dashboard', exact: true })
    .click()
}
const adding = (page: Page) => page.getByRole('dialog', { name: 'Add a dashboard' })
const tiles = (page: Page, widget: string) => page.locator(`[data-widget="${widget}"]`)
/** As 0.1 saved a page made from a template. */
const ELECTRICAL = { id: 'power', name: 'Electrical', icon: 'battery', preset: 'electrical', items: [] }

test('offers the templates that have something to show, and makes an ordinary page from one', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  await report(page)
  await page.goto('./')
  await offer(page)
  const templates = adding(page).getByRole('region', { name: 'Templates' })
  await expect(templates.getByRole('button', { name: /^Electrical/ })).toBeVisible()
  await expect(templates.getByRole('button', { name: /^Empty dashboard/ })).toHaveCount(0)
  await expect(templates.getByRole('button', { name: /^Tanks/ })).toBeVisible()
  await expect(templates.getByRole('button', { name: /^Engines/ })).toBeVisible()
  await expect(templates.getByRole('button', { name: /^Underway/ })).toBeVisible()
  await expect(templates.getByRole('button', { name: /^Sailing/ })).toBeVisible()
  await adding(page)
    .getByRole('button', { name: /^Electrical/ })
    .click()
  await done(page)

  await expect(page.getByRole('heading', { level: 1, name: 'Electrical' })).toBeVisible()
  // A device is known by the name it reports, and one that reports less shows less.
  await expect(page.getByRole('link', { name: /^House bank/ })).toBeVisible()
  await expect(tiles(page, 'battery')).toHaveCount(2)
  await expect(tiles(page, 'solar-charger')).toHaveCount(1)
  await expect(tiles(page, 'charger')).toContainText('Shore charger')

  const { pages } = await stored()
  expect(Object.keys(pages[1]).sort()).toEqual(['icon', 'id', 'items', 'name', 'spacing'])
  expect(pages[1]).toMatchObject({ name: 'Electrical', icon: 'battery' })
  // They fill a tablet, two by two.
  expect(pages[1].items.map((item: { place: number[] }) => item.place)).toEqual([
    [0, 0, 12, 8],
    [12, 0, 12, 8],
    [0, 8, 12, 8],
    [12, 8, 12, 8]
  ])
  // Each is a widget with an id no other widget on Home has.
  expect(pages[1].items.every((item: { id: string }) => /^[0-9a-f]{12}$/.test(item.id))).toBe(true)
  expect(pages[1].items.map((item: { root: string }) => item.root)).toEqual([
    'electrical.batteries.house',
    'electrical.batteries.starter',
    'electrical.solar.1',
    'electrical.chargers.shore'
  ])
  await page.getByRole('link', { name: /^House bank: 82%, 12\.8 V, -4\.2 A/ }).click()
  await expect(page).toHaveURL(/#\/data\/electrical\/batteries\/house\/capacity\/stateOfCharge$/)
})

for (const [screen, width, height] of [
  ['a tablet', 1180, 820],
  ['a phone', 390, 844],
  ['a phone on its side', 844, 390]
] as const)
  test(`draws each template as ${screen} would show it on this boat`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await seed([{ items: [FREEBOARD] }])
    await report(page)
    await page.goto('./')
    await offer(page)
    const row = (name: string) => adding(page).getByRole('button', { name: new RegExp(`^${name}`) })
    // With the boat's own values, and only said in words.
    await expect(row('Tanks')).toContainText('62%')
    await expect(row('Tanks')).toHaveAccessibleName('Tanks How full each tank is, by what it holds.')
    const place = async (name: string, text: string) => {
      const [outer, inner] = [row(name).locator('[inert]').first(), row(name).getByText(text).first()]
      const [all, one] = [(await outer.boundingBox())!, (await inner.boundingBox())!]
      return [(one.x + one.width / 2 - all.x) / all.width, (one.y + one.height / 2 - all.y) / all.height] as const
    }
    const [across, down] = await place('Electrical', '186')
    if (screen === 'a tablet') {
      // The third of four, two by two.
      expect(across).toBeLessThan(0.5)
      expect(down).toBeGreaterThan(0.5)
    } else expect(down).toBeLessThan(screen === 'a phone' ? 0.4 : 0.5)
    // An app is its icon. The real one would start for every picture.
    await expect(row('Underway').locator('img')).toHaveCount(1)
    await expect(row('Home').getByText('KIP')).toBeVisible()
    await expect(row('Home')).toHaveAccessibleName(/^Home Batteries, wind, .* and the boat’s apps\.$/)
    await expect(adding(page).locator('iframe')).toHaveCount(0)
    await row('Tanks').click()
    await expect(page.getByRole('textbox', { name: 'Dashboard name' })).toHaveValue('Tanks')
  })

test('draws a dashboard that scrolls at its real height, cut off where the screen ends', async ({ page }) => {
  await page.route('**/skServer/webapps', async (route) => {
    const response = await route.fetch()
    const more = Array.from({ length: 40 }, (_, at) => ({ name: `app-${at}`, signalk: { displayName: `App ${at}` } }))
    await route.fulfill({ response, json: [...(await response.json()), ...more] })
  })
  await seed([{ items: [FREEBOARD] }])
  await report(page)
  await page.goto('./')
  await offer(page)
  const drawing = adding(page).getByRole('button', { name: /^Home/ }).locator('[inert]')
  await expect(drawing.getByText('App 0', { exact: true })).toBeAttached()
  const [all, tank] = [await drawing.boundingBox(), await drawing.locator('[data-widget="tank"]').first().boundingBox()]
  // Its row is 6 of the 16 there are.
  expect(tank!.height / all!.height).toBeGreaterThan(0.33)
})

test('offers no template when what the boat has couldn’t be read', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  let asked = 0
  await page.route('**/signalk/v1/api/vessels/self?*', (route) => {
    asked++
    return route.fulfill({ status: 500, body: 'Broken' })
  })
  await page.goto('./')
  await expect.poll(() => asked).toBe(3)
  await offer(page)
  await expect(adding(page).getByRole('button', { name: /^Empty dashboard/ })).toBeVisible()
  await expect(adding(page).getByRole('heading', { name: 'Templates' })).toHaveCount(0)
})

test('Home can be added again, with the boat’s apps on it', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  await report(page)
  await page.goto('./')
  await offer(page)
  await adding(page).getByRole('button', { name: /^Home/ }).click()
  await done(page)
  await expect(page.getByRole('link', { name: 'KIP' })).toBeVisible()
  await expect(tiles(page, 'battery')).toHaveCount(2)
  await expect(tiles(page, 'tank')).toHaveCount(3)
  const { pages } = await stored()
  const icons = pages[1].items.filter(({ type }: { type: string }) => type === 'app')
  // Each is known by its app, on both dashboards.
  expect(icons.map(({ id }: { id: string }) => id)).toContain(FREEBOARD.id)
  expect(pages[0].items).toEqual([FREEBOARD])
})

test('the settings of a widget a template made have the size it is drawn at', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  await report(page)
  await page.goto('./')
  await offer(page)
  await adding(page)
    .getByRole('button', { name: /^Electrical/ })
    .click()
  await expect(adding(page)).toHaveCount(0)
  const battery = tiles(page, 'battery').first()
  const box = await battery.boundingBox()
  const settings = async () => {
    await page
      .getByRole('button', { name: /^Arrange House/ })
      .first()
      .click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
  }
  const sizes = page.getByRole('group', { name: 'Size' })
  await settings()
  await expect(sizes.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(sizes).toHaveCount(0)
  expect(await battery.boundingBox()).toEqual(box)
  await settings()
  await sizes.getByRole('button', { name: 'Wide' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await battery.boundingBox())!.width).toBeLessThan(box!.width * 0.8)
})

for (const [width, height] of [
  [390, 844],
  [844, 390]
] as const)
  test(`draws a chart alone when it is all there is, on a screen ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await seed([{ items: [FREEBOARD] }])
    await page.route('**/signalk/v1/api/vessels/self?*', (route) => route.fulfill({ json: {} }))
    await page.routeWebSocket('**/signalk/v1/stream**', () => {})
    await page.goto('./')
    await offer(page)
    const row = adding(page).getByRole('button', { name: /^Underway/ })
    await expect(row.locator('img')).toHaveCount(1)
    await expect(row).not.toContainText('Nothing')
    await expect(row.locator('li')).toHaveCount(0)
  })

test('adds a second dashboard for what one doesn’t hold', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  const volts = { voltage: { value: 12.6, meta: { units: 'V' } } }
  await report(page, {
    electrical: { batteries: Object.fromEntries(Array.from({ length: 43 }, (_, index) => [String(index + 1), volts])) }
  })
  await page.goto('./')
  await offer(page)
  await adding(page)
    .getByRole('button', { name: /^Electrical/ })
    .click()
  await expect(page.getByRole('textbox', { name: 'Dashboard name' })).toHaveValue('Electrical')
  await done(page)
  await expect(tiles(page, 'battery')).toHaveCount(40)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dashboard 3' }).click()
  await expect(tiles(page, 'battery')).toHaveCount(3)
})

test('has no templates on a boat with nothing for them', async ({ page }) => {
  await page.route('**/webapps', (route) => route.fulfill({ json: [] }))
  await page.route('**/signalk/v1/api/vessels/self?*', (route) => route.fulfill({ json: {} }))
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  await page.goto('./')
  await offer(page)
  await expect(adding(page).getByRole('button', { name: /^Empty dashboard/ })).toBeVisible()
  await expect(adding(page).getByRole('heading', { name: 'Templates' })).toHaveCount(0)
  await expect(adding(page).getByRole('button')).toHaveText([/Widgets/, /^Empty dashboard/])
})

test('renames a page made from a template that was just added', async ({ page }) => {
  await page.goto('./')
  await offer(page)
  await adding(page)
    .getByRole('button', { name: /Sailing/ })
    .click()
  const naming = page.getByRole('textbox', { name: 'Dashboard name' })
  await expect(naming).toHaveValue('Sailing')
  // A space is kept as it is typed, though a saved name has none at its ends.
  await naming.fill('')
  await naming.pressSequentially('Under way')
  await done(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Under way' })).toBeVisible()
  expect((await stored()).pages.at(-1)).toMatchObject({ name: 'Under way' })
  // And again once it is saved, from a fresh load.
  await page.reload()
  await edit(page)
  await naming.fill('Sail')
  await done(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Sail', exact: true })).toBeVisible()
  expect((await stored()).pages.at(-1)).toMatchObject({ name: 'Sail' })
})

test('doesn’t offer a page with nothing to show, and offers one again that was added before', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { ...ELECTRICAL }])
  await report(page, {
    tanks: { fuel: { 0: { currentLevel: { value: 0.5, meta: { units: 'ratio' } } } } },
    electrical: { batteries: { house: { voltage: { value: 12.8, meta: { units: 'V' } } } } }
  })
  await page.goto('./')
  await offer(page)
  await expect(adding(page).getByRole('button', { name: /^Tanks/ })).toBeVisible()
  await expect(adding(page).getByRole('button', { name: /^Empty dashboard/ })).toBeVisible()
  await expect(adding(page).getByRole('button', { name: /^Engines/ })).toHaveCount(0)
  await expect(adding(page).getByRole('button', { name: /^Electrical/ })).toBeVisible()
})

test('shows a page saved by the name of its template, and saves it as an ordinary one once Home is changed', async ({
  page
}) => {
  const kip = { type: 'app', id: '@mxtommy/kip' }
  await seed([
    { items: [FREEBOARD] },
    {
      ...ELECTRICAL,
      items: [kip],
      hidden: ['electrical.chargers.shore'],
      order: ['electrical.batteries.starter', 'electrical.batteries.house'],
      sizes: { 'electrical.batteries.starter': '1x1' }
    }
  ])
  await report(page)
  await page.goto('./#/?page=power')
  await expect(page.locator('[data-widget]')).toHaveCount(3)
  await expect(tiles(page, 'battery').first()).toContainText('Starter battery')
  await expect(page.getByRole('link', { name: 'KIP' })).toBeVisible()
  // Only looking at it saves nothing.
  expect((await stored()).pages[1]).toHaveProperty('preset')
  await edit(page)
  await page.getByRole('button', { name: 'Remove Solar' }).click()
  await done(page)
  await expect(page.locator('[data-widget]')).toHaveCount(2)

  const { pages } = await stored()
  expect(Object.keys(pages[1]).sort()).toEqual(['icon', 'id', 'items', 'name'])
  expect(pages[1]).toMatchObject({ id: 'power', name: 'Electrical' })
  expect(pages[1].items).toEqual([
    expect.objectContaining({ root: 'electrical.batteries.starter', size: '1x1' }),
    expect.objectContaining({ root: 'electrical.batteries.house', size: '2x1' }),
    expect.objectContaining(kip)
  ])
})

test('keeps a page saved by the name of its template as it was while others change', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }, { ...ELECTRICAL }])
  await report(page, { electrical: { batteries: { house: { voltage: { value: 12.8, meta: { units: 'V' } } } } } })
  await page.goto('./')
  await edit(page)
  await page.getByRole('button', { name: 'Remove Freeboard-SK' }).click()
  await done(page)
  expect((await stored()).pages[1]).toEqual(ELECTRICAL)
})

test('starts with a page for each kind of equipment, which can be changed and removed', async ({ page }) => {
  await report(page)
  await page.goto('./')
  const menu = page.getByRole('navigation', { name: 'Main' })
  await expect(menu.getByRole('link', { name: 'Underway' })).toBeVisible()
  for (const name of ['Electrical', 'Tanks', 'Engines']) await expect(menu.getByRole('link', { name })).toBeVisible()
  // Looking at them saves nothing.
  expect((await stored()).pages).toBeUndefined()
  await menu.getByRole('link', { name: 'Tanks' }).click()
  await expect(tiles(page, 'tank')).toHaveCount(3)
  await edit(page)
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Remove dashboard' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove dashboard' }).click()
  await done(page)
  await expect(menu.getByRole('link', { name: 'Tanks' })).toHaveCount(0)
  const { pages } = await stored()
  expect(pages.map(({ name }: { name?: string }) => name)).toEqual([undefined, 'Underway', 'Electrical', 'Engines'])
  expect(pages.every((each: object) => !('preset' in each))).toBe(true)
})

test('the menu has the same dashboards on a page that isn’t Home', async ({ page }) => {
  await report(page)
  await page.goto('./#/settings')
  const menu = page.getByRole('navigation', { name: 'Main' })
  await expect(menu.getByRole('link')).toHaveText([
    'Home',
    'Underway',
    'Electrical',
    'Tanks',
    'Engines',
    'Data',
    'Plugins',
    'Notifications',
    'Settings'
  ])
  await menu.getByRole('link', { name: 'Tanks' }).click()
  await expect(tiles(page, 'tank')).toHaveCount(3)
})

test('the menu finds the dashboards once the boat can be read again', async ({ page }) => {
  let isBroken = true
  let asked = 0
  await report(page)
  await page.route('**/signalk/v1/api/vessels/self?*', (route) => {
    if (!isBroken) return route.fallback()
    asked++
    return route.fulfill({ status: 500, body: 'Broken' })
  })
  await page.goto('./#/settings')
  const menu = page.getByRole('navigation', { name: 'Main' })
  await expect.poll(() => asked).toBe(3)
  await page.waitForTimeout(500)
  await expect(menu.getByRole('link', { name: 'Tanks' })).toHaveCount(0)
  isBroken = false
  await menu.getByRole('link', { name: 'Data', exact: true }).click()
  await expect(menu.getByRole('link', { name: 'Tanks' })).toBeVisible()
})

test('can’t be changed while what the boat has couldn’t be read', async ({ page }) => {
  let asked = 0
  await page.route('**/signalk/v1/api/vessels/self?*', (route) => {
    asked++
    return route.fulfill({ status: 500, body: 'Broken' })
  })
  await page.goto('./')
  // Until the last try has failed it waits for the answer anyway.
  await expect.poll(() => asked).toBe(3)
  await expect(page.getByRole('link', { name: 'Freeboard-SK' })).toBeVisible()
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.waitForTimeout(500)
  await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeDisabled()
})

test('can’t be changed with what the boat had on the last visit, until it has been read again', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('link', { name: 'Freeboard-SK' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plugins' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Plugins' })).toBeVisible()
  let answer = () => {}
  const answered = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/signalk/v1/api/vessels/self?*', async (route) => {
    await answered
    await route.continue()
  })
  const asked = page.waitForRequest('**/signalk/v1/api/vessels/self?*')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
  await asked
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  const change = page.getByRole('menuitem', { name: 'Edit', exact: true })
  await expect(change).toBeDisabled()
  answer()
  await expect(change).toBeEnabled()
})

for (const isAnswering of [false, true])
  test(`${isAnswering ? 'can' : 'can’t'} be changed on a later visit without live updates when the boat ${isAnswering ? 'still answers' : 'is out of reach'}`, async ({
    page
  }) => {
    let isAway = false
    let hangUp = () => {}
    await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
      if (isAway) return void socket.close()
      socket.connectToServer()
      hangUp = () => void socket.close()
    })
    await page.route('**/signalk/v1/api/vessels/self?*', (route) =>
      isAway && !isAnswering ? route.abort() : route.fallback()
    )
    await page.goto('./')
    const change = page.getByRole('menuitem', { name: 'Edit', exact: true })
    await page.locator('main').getByRole('button', { name: 'More' }).click()
    await expect(change).toBeEnabled()
    await page.keyboard.press('Escape')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plugins' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Plugins' })).toBeVisible()
    isAway = true
    hangUp()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
    // Plugins has a More button too, and stays a moment.
    await expect(page.getByRole('heading', { level: 1, name: 'Plugins' })).toHaveCount(0)
    await page.locator('main').getByRole('button', { name: 'More' }).click()
    if (isAnswering) return expect(change).toBeEnabled()
    // Longer than it takes to try the connection again, and to give up on reading.
    for (let checks = 0; checks < 10; checks++) {
      await expect(change).toBeDisabled()
      await page.waitForTimeout(500)
    }
    isAway = false
    await expect(change).toBeEnabled({ timeout: 30_000 })
  })

test('adds a widget about one device, chosen from the ones the boat has', async ({ page }) => {
  await seed([{ items: [FREEBOARD] }])
  await report(page)
  await page.goto('./')
  await edit(page)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const gallery = page.getByRole('dialog', { name: 'Add', exact: true })
  await gallery.getByRole('list', { name: 'Widgets' }).getByRole('button', { name: /^Tank/ }).click()
  const settings = page.getByRole('dialog', { name: 'Widget settings' })
  const add = settings.getByRole('button', { name: 'Add', exact: true })
  await expect(add).toBeDisabled()
  await settings.getByRole('button', { name: /^Tank/ }).click()
  await expect(settings.getByRole('list', { name: 'Tank' }).getByRole('button')).toHaveCount(3)
  await settings.getByRole('button', { name: /^Fresh water tank 2/ }).click()
  await add.click()
  const tank = page.locator('[data-widget="tank"]')
  await expect(tank).toContainText('Fresh water tank 2')
  await expect(page.getByRole('button', { name: 'Arrange Fresh water tank 2' })).toBeVisible()
  await expect(tank).toContainText('12%')
  // The zone the level is in colors the whole tile's state.
  await expect(tank).toHaveAttribute('data-state', 'warn')
  await done(page)
  const { pages } = await stored()
  expect(pages[0].items[1]).toMatchObject({ widget: 'tank', root: 'tanks.freshWater.1' })
  expect(pages[0].items[1]).not.toHaveProperty('paths')
})
