import type { WebSocketRoute } from '@playwright/test'
import { expect, SIGNED_IN, stubPhotos, test, type APIRequestContext, type Locator, type Page } from '../fixtures'
import { report } from './boat'

const APP_DATA = '/signalk/v1/applicationData'
const HOME = 'signalk-ui/1.0.0/home'
const KNOWN = ['Freeboard-SK', 'Instrument Panel', 'KIP']
const APPS = ['@signalk/freeboard-sk', '@signalk/instrumentpanel', '@mxtommy/kip'].map((id) => ({ type: 'app', id }))
const DEPTH = 'environment.depth.belowTransducer'
const SPEED = 'navigation.speedOverGround'

// Owned by the hooks, so the server is put back even when a test times out.
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(`${APP_DATA}/${scope}/${HOME}`, { data: {} })
}
/** Saves a layout as though someone had arranged it. */
const seed = async (scope: 'user' | 'global', items: object[]) => {
  const saved = await admin.post(`${APP_DATA}/${scope}/${HOME}/pages`, { data: [{ spacing: 'tight', items }] })
  expect(saved.ok()).toBe(true)
}
const stored = async (scope: 'user' | 'global') => (await admin.get(`${APP_DATA}/${scope}/${HOME}`)).json()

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
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
}

/** Done asks an admin who the change is for. */
const done = async (page: Page) => {
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0)
}

/** Done, then a reload once the server has what was saved. */
const doneAndReload = async (page: Page) => {
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes(`${HOME}/pages`)
  )
  await done(page)
  expect((await saved).ok()).toBe(true)
  await page.reload()
}

const tileOf = (page: Page, type: string) =>
  page.locator('main ul > li').filter({ has: page.locator(`[data-widget="${type}"]`) })

const settings = (page: Page) => page.getByRole('dialog', { name: 'Widget settings' })

/** The sheet that lists the kinds of widget. */
const gallery = (page: Page) => page.getByRole('dialog', { name: 'Add', exact: true })

/** From edit mode to the settings of a new widget. */
const startWidget = async (page: Page, type: 'Number' | 'Level' | 'Gauge') => {
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await gallery(page)
    .getByRole('list', { name: 'Widgets' })
    .getByRole('button', { name: new RegExp(`^${type}`) })
    .click()
  await expect(settings(page)).toBeVisible()
}

const chooseValue = async (page: Page, search: string, path: string) => {
  await settings(page)
    .getByRole('button', { name: /^Value/ })
    .click()
  await settings(page).getByRole('textbox', { name: 'Search for a value' }).fill(search)
  await settings(page).getByRole('list', { name: 'Values' }).getByRole('button').filter({ hasText: path }).click()
}

/** Opens a tile's menu while editing, and picks from it. */
const pick = async (page: Page, tile: Locator, action: string) => {
  await tile.getByRole('button', { name: /^Arrange / }).click()
  await page
    .getByRole('menu', { name: /^Arrange / })
    .getByRole('menuitem', { name: action })
    .click()
  // A person can't touch the next thing before the menu has gone.
  // A sheet hides the closing menu from `getByRole`, so this looks for the element.
  await expect(page.locator('[role=menu]')).toHaveCount(0)
}

/** What is on Home, in the order it shows: the known apps by name, and widgets. */
const order = (page: Page) =>
  page.locator('main ul > li').evaluateAll(
    (tiles, known) =>
      tiles.flatMap((tile) => {
        if (tile.querySelector('[data-widget]')) return ['widget']
        const name = (tile as HTMLElement).innerText.trim()
        return known.includes(name) ? [name] : []
      }),
    KNOWN
  )

test('a Home nobody has arranged starts with a few widgets for what the boat reports', async ({ page }) => {
  await page.goto('./')
  // Ahead of the apps, and changed as any widget is.
  await expect.poll(() => order(page)).toEqual(['widget', 'widget', 'widget', 'widget', ...KNOWN])
  await expect(tileOf(page, 'number').first()).toContainText('Speed over ground')
  await edit(page)
  await tileOf(page, 'number')
    .first()
    .getByRole('button', { name: /^Remove / })
    .click()
  await expect(tileOf(page, 'number')).toHaveCount(3)
})

test('adds a widget and keeps it', async ({ page }) => {
  // Any wider and the whole name fits.
  await page.setViewportSize({ width: 936, height: 820 })
  await seed('user', APPS)
  await page.goto('./')
  await edit(page)
  await startWidget(page, 'Number')
  const add = settings(page).getByRole('button', { name: 'Add', exact: true })
  await expect(add).toBeDisabled()
  await chooseValue(page, 'depth', DEPTH)
  await expect(add).toBeEnabled()
  await add.click()
  await expect(settings(page)).toHaveCount(0)
  await expect(tileOf(page, 'number')).toHaveCount(1)
  // A tile one column wide names its value the way an instrument does.
  await expect(tileOf(page, 'number').getByText('DBT', { exact: true })).toBeVisible()
  await doneAndReload(page)

  const link = tileOf(page, 'number').getByRole('link')
  // Said aloud, it has its whole name.
  await expect(link).toHaveAccessibleName(/^Depth below transducer: /)
  await link.click()
  await expect(page).toHaveURL(/#\/data\/environment\/depth\/belowTransducer$/)
  await expect(page.getByText('Raw data')).toBeVisible()
})

test('going back from a new widget’s settings adds nothing', async ({ page }) => {
  await seed('user', APPS)
  await page.goto('./')
  await edit(page)
  await startWidget(page, 'Number')
  await chooseValue(page, 'depth', DEPTH)
  // Back is the gallery, where another kind can be chosen, and closing that leaves Home as it was.
  await settings(page).getByRole('button', { name: 'Widgets' }).click()
  await expect(settings(page)).toHaveCount(0)
  await expect(
    gallery(page).getByRole('list', { name: 'Widgets' }).getByRole('button', { name: /Gauge/ })
  ).toBeVisible()
  await gallery(page).getByRole('button', { name: 'Close' }).click()
  await expect(gallery(page)).toHaveCount(0)
  await expect.poll(() => order(page)).toEqual(KNOWN)
  // Nothing changed, so there is nothing to cancel, and Done asks no one.
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.reload()
  await expect.poll(() => order(page)).toEqual(KNOWN)
})

test('changes a widget’s settings and size', async ({ page }) => {
  await page.goto('./')
  await edit(page)
  await startWidget(page, 'Gauge')
  await chooseValue(page, 'speed over ground', SPEED)
  // Speed over ground has no range of its own, so the place to give it one is already open.
  await expect(settings(page).getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-expanded', 'true')
  await settings(page).getByRole('combobox', { name: 'Name', exact: true }).fill('Boat speed')
  await settings(page).getByRole('textbox', { name: 'Range from' }).fill('0')
  // Typed a key at a time, and still there when the first digit already makes a range.
  await settings(page).getByRole('textbox', { name: 'Range to' }).pressSequentially('12')
  await settings(page).getByRole('button', { name: 'Add', exact: true }).click()

  const tile = tileOf(page, 'gauge')
  await expect(tile.getByText('Boat speed')).toBeVisible()
  await expect(tile.locator('svg text')).toHaveText(['0', '12'])

  await pick(page, tile, 'Settings')
  await expect(settings(page).getByRole('combobox', { name: 'Name', exact: true })).toHaveValue('Boat speed')
  await expect(settings(page).getByRole('textbox', { name: 'Range from' })).toHaveValue('0')
  await expect(settings(page).getByRole('textbox', { name: 'Range to' })).toHaveValue('12')
  // Half a range can't be saved, and so can't take away the one already there.
  const save = settings(page).getByRole('button', { name: 'Save', exact: true })
  await settings(page).getByRole('textbox', { name: 'Range to' }).fill('')
  await expect(save).toBeDisabled()
  // Putting the fields away takes the half-typed range with them.
  await settings(page).getByRole('button', { name: 'Advanced' }).click()
  await expect(save).toBeEnabled()
  await settings(page).getByRole('button', { name: 'Advanced' }).click()
  await expect(settings(page).getByRole('textbox', { name: 'Range to' })).toHaveValue('12')
  await settings(page).getByRole('textbox', { name: 'Range to' }).fill('')
  await expect(save).toBeDisabled()
  await settings(page).getByRole('textbox', { name: 'Range to' }).fill('12,5')
  await expect(save).toBeEnabled()
  await settings(page).getByRole('textbox', { name: 'Range to' }).fill('12')
  await expect(settings(page).getByRole('button', { name: /^Value/ })).toContainText(SPEED)
  await settings(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect(settings(page)).toHaveCount(0)
  await expect(tile).toHaveCount(1)

  const large = (await tile.boundingBox())!
  // The size is chosen by name in the settings, and a cell at a time in the menu.
  await pick(page, tile, 'Settings')
  await settings(page).getByRole('group', { name: 'Size' }).getByRole('button', { name: 'Small' }).click()
  await settings(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await tile.boundingBox())!.width).toBeLessThan(large.width * 0.75)
  expect((await tile.boundingBox())!.height).toBeLessThan(large.height * 0.75)
  await doneAndReload(page)
  await expect(tile.getByText('Boat speed')).toBeVisible()
  expect((await tile.boundingBox())!.width).toBeLessThan(large.width * 0.75)
})

test('names a widget from the list or by typing, and saves only what was chosen', async ({ page }) => {
  await seed('user', [
    { type: 'widget', id: 'w1', widget: 'number', paths: { value: { path: DEPTH } }, options: { label: 'Under us' } }
  ])
  await page.goto('./')
  await edit(page)
  const tile = tileOf(page, 'number')
  const name = settings(page).getByRole('combobox', { name: 'Name', exact: true })
  const list = page.getByRole('listbox')
  const saveAs = async (options: object) => {
    await settings(page).getByRole('button', { name: 'Save', exact: true }).click()
    await doneAndReload(page)
    const [home] = (await stored('user')).pages
    expect(home.items[0].options ?? {}).toEqual(options)
    await edit(page)
    await pick(page, tile, 'Settings')
  }
  await pick(page, tile, 'Settings')
  await expect(name).toHaveValue('Under us')

  // The arrow keys open the list, and Escape closes that and nothing else.
  await name.press('ArrowDown')
  await expect(list).toBeVisible()
  await name.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(name).toHaveValue('Under us')
  await name.press('ArrowDown')
  await expect(list.getByRole('option')).toHaveText(['Automatic', 'Short', 'Full'])
  await expect(list.getByRole('option', { selected: true })).toHaveCount(0)
  // It opened on the first of them.
  await name.press('ArrowDown')
  await name.press('Enter')
  await expect(list).toHaveCount(0)
  await expect(settings(page)).toBeVisible()
  await expect(name).toHaveValue('')
  await expect(name).toHaveAttribute('placeholder', 'Short')
  await saveAs({ name: 'short' })

  await name.click()
  await expect(list.getByRole('option', { name: 'Short' })).toHaveAttribute('aria-selected', 'true')
  // Typing puts the list away, and the words take the place of the choice.
  await name.pressSequentially('Keel')
  await expect(list).toHaveCount(0)
  // A space alone is no name, and a hyphen can begin one.
  await name.fill('')
  await name.pressSequentially(' -2 deck')
  await saveAs({ label: '-2 deck' })

  await expect(name).toHaveValue('-2 deck')
  // With nothing written, it names itself again.
  await name.fill('')
  await expect(name).toHaveAttribute('placeholder', 'Automatic')
  await saveAs({})

  // With the list closed, Escape is the sheet's.
  await settings(page).getByRole('button', { name: 'Advanced' }).click()
  await name.focus()
  await name.press('Escape')
  await expect(settings(page)).toHaveCount(0)
})

test('moves and removes a widget with its menu', async ({ page }) => {
  await seed('user', APPS)
  await page.goto('./')
  await edit(page)
  await startWidget(page, 'Number')
  await chooseValue(page, 'depth', DEPTH)
  await settings(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect.poll(() => order(page)).toEqual([...KNOWN, 'widget'])

  // Added in the largest space there is, under the apps.
  const tile = tileOf(page, 'number')
  const before = (await tile.boundingBox())!
  await tile.getByRole('button', { name: /^Arrange / }).click()
  await expect(page.getByRole('menuitem', { name: 'Move left' })).toBeDisabled()
  for (const name of ['Move right', 'Move right', 'Wider', 'Move up'])
    await page.getByRole('menuitem', { name }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('[role=menu]')).toHaveCount(0)
  const after = (await tile.boundingBox())!
  expect(after.x).toBeGreaterThan(before.x)
  expect(after.y).toBeLessThan(before.y)
  expect(after.width).toBeGreaterThan(before.width)
  await doneAndReload(page)
  await expect.poll(async () => (await tile.boundingBox())!.x).toBeCloseTo(after.x, 0)
  expect((await tile.boundingBox())!.width).toBeCloseTo(after.width, 0)

  await edit(page)
  await pick(page, tile, 'Remove from this dashboard')
  // The apps that made way for it are still there.
  const left = async () => (await order(page)).sort()
  await expect.poll(left).toEqual(KNOWN)
  await doneAndReload(page)
  await expect.poll(left).toEqual(KNOWN)
})

test('shows a dash for a path the boat doesn’t report', async ({ page }) => {
  await seed('user', [
    ...APPS,
    { type: 'widget', id: 'w1', widget: 'number', paths: { value: { path: 'tanks.fuel.0.currentLevel' } } }
  ])
  await page.goto('./')
  await expect.poll(() => order(page)).toEqual([...KNOWN, 'widget'])
  const tile = tileOf(page, 'number')
  await expect(tile.getByText('—', { exact: true })).toBeVisible()
  await expect(tile.getByRole('link')).toHaveAccessibleName(/: No value$/)
})

test('shows a widget of a kind it doesn’t know, and keeps it', async ({ page }) => {
  // A newer version's widget, with a size and a slot this one doesn't have.
  const unknown = {
    type: 'widget',
    id: 'w1',
    widget: 'ext:somewhere/thing',
    size: '4x2',
    paths: { tanks: { paths: ['tanks.fuel.0.currentLevel'] } }
  }
  await seed('user', [...APPS, unknown])
  const errors: Error[] = []
  page.on('pageerror', (error) => errors.push(error))
  await page.goto('./')
  await expect.poll(() => order(page)).toEqual([...KNOWN, 'widget'])
  const tile = tileOf(page, 'ext:somewhere/thing')
  await expect(tile.getByText('“ext:somewhere/thing” isn’t available here.')).toBeVisible()

  // Arranging around it saves it as it was.
  await edit(page)
  await page.getByRole('button', { name: 'Remove KIP' }).click()
  await doneAndReload(page)
  await expect(tile.getByText('“ext:somewhere/thing” isn’t available here.')).toBeVisible()
  expect((await stored('user')).pages[0].items).toContainEqual({ ...unknown, places: expect.any(Object) })
  expect(errors).toEqual([])
})

test.describe('someone who isn’t signed in', () => {
  const allowReadOnly = async (allow: boolean) => {
    const config = await (await admin.get('/skServer/security/config')).json()
    const saved = await admin.put('/skServer/security/config', { data: { ...config, allow_readonly: allow } })
    expect(saved.ok()).toBe(true)
  }
  test.afterEach(() => allowReadOnly(false))

  test('sees the boat’s widget, which opens its data and not its settings', async ({ browser }) => {
    const widget = { type: 'widget', id: 'w1', widget: 'number', paths: { value: { path: DEPTH } } }
    await seed('global', [...APPS, widget])
    await allowReadOnly(true)
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      reducedMotion: 'reduce'
    })
    await stubPhotos(context)
    const visitor = await context.newPage()
    await visitor.goto('./')
    await expect.poll(() => order(visitor)).toEqual([...KNOWN, 'widget'])
    await expect(visitor.getByRole('button', { name: 'Settings' })).toHaveCount(0)
    await tileOf(visitor, 'number').getByRole('link').click()
    await expect(visitor).toHaveURL(/#\/data\/environment\/depth\/belowTransducer$/)
    await expect(settings(visitor)).toHaveCount(0)

    // What a visitor arranges stays in their browser, so the boat's widget is as it was.
    await visitor.goto('./')
    await edit(visitor)
    await tileOf(visitor, 'number')
      .getByRole('button', { name: /^Remove / })
      .click()
    await visitor.getByRole('button', { name: 'Done' }).click()
    await expect.poll(() => order(visitor)).toEqual(KNOWN)
    expect((await stored('global')).pages[0].items).toContainEqual(widget)
    await context.close()
  })
})

test('shows the side of an angle from the bow, on Home and in Data', async ({ page }) => {
  const angle = (value: number, description: string, more = {}) => ({
    value,
    $source: 'test',
    timestamp: new Date().toISOString(),
    meta: {
      units: 'rad',
      description,
      displayUnits: { formula: 'value * 57.2958', symbol: '°', displayFormat: '0.0', override: {} },
      ...more
    }
  })
  const boat = (keel: number) => ({
    design: { keel: { angle: angle(keel, 'Angle of a canting keel; negative to port.') } },
    steering: {
      rudderAngle: angle(0.1745, 'Current rudder angle, positive to starboard.', {
        zones: [{ upper: -0.5236, state: 'warn', message: 'Hard over' }]
      })
    }
  })
  await report(page, boat(-0.0873))
  const RUDDER = 'steering.rudderAngle'
  const widget = (id: string, type: string, path: string, size: string) => ({
    type: 'widget',
    id,
    widget: type,
    size,
    paths: { value: { path } }
  })
  await seed('user', [
    widget('w1', 'number', 'design.keel.angle', '1x1'),
    widget('w2', 'gauge', RUDDER, '1x1'),
    widget('w3', 'bar', RUDDER, '2x1')
  ])
  await page.goto('./')
  const keel = tileOf(page, 'number')
  await expect(keel.getByText('5°', { exact: true })).toBeVisible()
  await expect(keel.locator('[data-side]')).toHaveAttribute('data-side', 'port')
  await expect(keel.getByRole('link')).toHaveAccessibleName(/: 5° port$/)
  const gauge = tileOf(page, 'gauge')
  await expect(gauge.locator('[data-side]')).toHaveAttribute('data-side', 'starboard')
  await expect(gauge.getByRole('link')).toHaveAccessibleName(/: 10° starboard$/)
  // Starboard is on the right, and the rudder's zero is at the bottom.
  const [dot, dial] = [
    (await gauge.locator('circle').boundingBox())!,
    (await gauge.locator('svg:has(path)').first().boundingBox())!
  ]
  expect(dot.x + dot.width / 2).toBeGreaterThan(dial.x + dial.width / 2)
  expect(dot.y + dot.height / 2).toBeGreaterThan(dial.y + dial.height * 0.8)
  await expect(tileOf(page, 'bar').locator('[data-side]')).toHaveAttribute('data-side', 'starboard')

  // Dead astern is the longest it reads, and has no side.
  const size = () =>
    keel.getByText(/^\d+°$/).evaluate(async (number) => {
      // Its box is as tall as its font's letters, and it is drawn in another font until its own has loaded.
      await document.fonts.ready
      return [getComputedStyle(number).fontSize, number.getBoundingClientRect().y]
    })
  const before = await size()
  await report(page, boat(Math.PI))
  await page.reload()
  await expect(keel.getByRole('link')).toHaveAccessibleName(/: 180°$/)
  await expect(keel.locator('[data-side]')).toHaveCount(0)
  expect(await size()).toEqual(before)

  await page.goto(`./#/data/${RUDDER}`)
  const main = page.getByRole('main')
  await expect(main.locator('[data-side=starboard]').first()).toBeVisible()
  // A limit reads as it is typed.
  await expect(main.getByText('At or below -30.0°')).toBeVisible()
})

test.describe('a tile’s menu that is still fading out', () => {
  /** Edits Home with menus that fade slowly, so what comes next always happens before one is gone. */
  const editSlowly = async (page: Page) => {
    await page.goto('./')
    await edit(page)
    await expect(page.locator('[role=menu]')).toHaveCount(0)
    await page.addStyleTag({ content: '[role=menu][data-closed] { animation-duration: 5s !important }' })
  }
  const fading = (page: Page) => page.locator('[role=menu][data-closed]')

  test('leaves a list opened in the settings alone', async ({ page }) => {
    await seed('user', [{ type: 'widget', id: 'w1', widget: 'gauge', size: '2x2' }])
    await editSlowly(page)
    const tile = page.getByRole('button', { name: /^Arrange/ })
    await tile.click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    await settings(page).getByRole('button', { name: 'Advanced' }).click()
    const name = settings(page).getByRole('combobox', { name: 'Name', exact: true })
    await name.click()
    const list = page.getByRole('listbox')
    await expect(list).toBeVisible()
    await expect(name).toBeFocused()
    await expect(fading(page)).toHaveCount(1)
    await expect(fading(page)).toHaveCount(0)
    await expect(list).toBeVisible()
    await expect(name).toBeFocused()
    await page.getByRole('option', { name: 'Short' }).click()
    await expect(name).toHaveAttribute('placeholder', 'Short')
    await settings(page).getByRole('button', { name: 'Cancel' }).click()
    await expect(tile).toBeFocused()
  })

  test('leaves the next tile’s menu alone', async ({ page }) => {
    await seed('user', [
      { type: 'widget', id: 'w1', widget: 'gauge', size: '2x2' },
      { type: 'widget', id: 'w2', widget: 'number', size: '1x1' }
    ])
    await editSlowly(page)
    const tiles = page.getByRole('button', { name: /^Arrange/ })
    await tiles.first().click()
    await page.keyboard.press('Escape')
    await tiles.last().click()
    const next = page.locator('[role=menu][data-open]')
    await expect(next).toBeVisible()
    await expect(fading(page)).toHaveCount(1)
    await expect(fading(page)).toHaveCount(0)
    expect(await next.evaluate((menu) => menu.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(fading(page)).toHaveCount(1)
    await expect(fading(page)).toHaveCount(0)
    await expect(tiles.last()).toBeFocused()
  })

  test('gives focus to the tile whose menu closed last', async ({ page }) => {
    await seed('user', [
      { type: 'widget', id: 'w1', widget: 'gauge', size: '2x2' },
      { type: 'widget', id: 'w2', widget: 'number', size: '1x1' }
    ])
    await editSlowly(page)
    const tiles = page.getByRole('button', { name: /^Arrange/ })
    await tiles.first().click()
    await page.keyboard.press('Escape')
    await tiles.last().click()
    const next = page.locator('[role=menu][data-open]')
    await expect.poll(() => next.evaluate((menu) => menu.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(fading(page)).toHaveCount(2)
    await expect(fading(page)).toHaveCount(0)
    await expect(tiles.last()).toBeFocused()
  })
})

test('marks a value in an alarm zone, and its number stays as it was', async ({ page }) => {
  // One name after another gets too long for its line, so one of them fits only without a mark beside it.
  const NAMES = Array.from({ length: 12 }, (_, index) => `Bilge ${'level '.repeat(6).slice(0, 2 * index + 1)}m`)
  const boat = (state: string) => ({
    bilge: Object.fromEntries(
      NAMES.map((displayName, index) => [
        `at${index}`,
        {
          value: 12.5,
          $source: 'test',
          timestamp: new Date().toISOString(),
          meta: { units: 'm', displayName, zones: [{ lower: 10, state, message: 'High' }] }
        }
      ])
    )
  })
  await page.routeWebSocket('**/signalk/v1/stream**', () => {})
  await seed('user', [
    ...NAMES.map((_, index) => ({
      type: 'widget',
      id: `full${index}`,
      widget: 'number',
      size: '1x1',
      options: { name: 'full' },
      paths: { value: { path: `bilge.at${index}` } }
    })),
    ...['number', 'bar', 'gauge'].map((widget) => ({
      type: 'widget',
      id: widget,
      widget,
      size: '1x1',
      options: { range: { lower: 0, upper: 20 } },
      paths: { value: { path: 'bilge.at11' } }
    }))
  ])
  const numbers = () =>
    page.locator('[data-widget] .tabular-nums').evaluateAll((all) =>
      all.map((number) => {
        const { x, y, width, height } = number.getBoundingClientRect()
        return [x, y, width, height]
      })
    )
  await report(page, boat('normal'))
  await page.goto('./')
  await expect(page.locator('[data-widget] .tabular-nums')).toHaveCount(15)
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('[data-mark]')).toHaveCount(0)
  const before = await numbers()

  for (const state of ['warn', 'alarm']) {
    await report(page, boat(state))
    await page.reload()
    await expect(page.locator(`[data-mark=${state}]`)).toHaveCount(15)
    await page.evaluate(() => document.fonts.ready)
    expect(await numbers()).toEqual(before)
  }
  // The mark is all inside its tile.
  const inside = await page.locator('[data-mark]').evaluateAll((marks) =>
    marks.map((mark) => {
      const [own, tile] = [mark.getBoundingClientRect(), mark.closest('[data-widget]')!.getBoundingClientRect()]
      return own.width >= 14 && own.top >= tile.top && own.right <= tile.right
    })
  )
  expect(inside).not.toContain(false)
})

test('shows an angle with its sign when someone turns port and starboard off', async ({ page }) => {
  await report(page, {
    steering: {
      rudderAngle: {
        value: -0.1745,
        $source: 'test',
        timestamp: new Date().toISOString(),
        meta: { units: 'rad', displayUnits: { formula: 'value * 57.2958', symbol: '°', displayFormat: '0' } }
      }
    }
  })
  await seed('user', [
    { type: 'widget', id: 'w1', widget: 'gauge', size: '2x2', paths: { value: { path: 'steering.rudderAngle' } } }
  ])
  await page.goto('./')
  const gauge = tileOf(page, 'gauge')
  await expect(gauge.getByRole('link')).toHaveAccessibleName(/: 10° port$/)
  await edit(page)
  await pick(page, gauge, 'Settings')
  await page.getByRole('button', { name: 'Advanced' }).click()
  await page.getByLabel('Port and starboard').click()
  await page.getByRole('option', { name: 'Off' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  await expect(gauge.getByRole('link')).toHaveAccessibleName(/: -10°$/)
  await expect
    .poll(async () => JSON.stringify(await stored('user')))
    .toContain('"value":{"path":"steering.rudderAngle","sides":false}')
})

const plain = (value: number, symbol: string, displayFormat = '0') => ({
  value,
  $source: 'test',
  timestamp: new Date().toISOString(),
  meta: { units: 'x', displayUnits: { formula: 'value', symbol, displayFormat } }
})

test('draws an engine’s other readings in one size, stacked beside the dial and in a row under it', async ({
  page
}) => {
  await report(page, {
    propulsion: {
      port: {
        revolutions: plain(1800, 'rpm'),
        coolantTemperature: plain(82, '°C'),
        oilPressure: plain(4.1, 'bar', '0.0'),
        temperature: plain(88, '°C'),
        alternatorVoltage: plain(14.1, 'V', '0.0')
      }
    }
  })
  const engine = { type: 'widget', widget: 'engine', root: 'propulsion.port' }
  await seed('user', [
    { ...engine, id: 'large', size: '2x2' },
    { ...engine, id: 'wide', size: '2x1' }
  ])
  await page.goto('/')
  // Each is twice the cells it is named for on a tablet, where even the wide one has room for all four.
  for (const index of [0, 1]) {
    const tile = tileOf(page, 'engine').nth(index)
    await expect(tile.getByText('Oil', { exact: true })).toBeVisible()
    const drawn = await tile.locator('[data-figure]:has([data-label])').evaluateAll((all) =>
      all.map((figure) => {
        const number = figure.querySelector('[data-number]')!
        const [digits, label, unit] = [
          number,
          ...['label', 'unit'].map((of) => figure.querySelector(`[data-${of}]`)!)
        ].map((each) => each.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect]
        return {
          label: figure.querySelector('[data-label]')!.textContent,
          size: parseFloat(getComputedStyle(number).fontSize),
          ends: digits.right,
          unit: unit.left,
          starts: label.left,
          top: digits.top,
          isLabelBefore: label.right <= digits.left,
          isLabelUnder: label.top > digits.top + digits.height / 2
        }
      })
    )
    expect(drawn.map(({ label }) => label)).toEqual(['Coolant', 'Oil', 'Temp', 'Alt'])
    const [first] = drawn
    for (const each of drawn) {
      const alike = index === 1 ? (['size', 'ends', 'unit', 'starts'] as const) : (['size', 'top'] as const)
      for (const of of alike) expect(each[of], of).toBeCloseTo(first![of], 0)
      expect([each.isLabelBefore, each.isLabelUnder]).toEqual(index === 1 ? [true, false] : [false, true])
    }
  }
})

test('leaves a dial’s range out where it is too small to read, and keeps a long number inside the ring', async ({
  page
}) => {
  await page.setViewportSize({ width: 412, height: 900 })
  const revolutions = plain(12345.6, 'rpm')
  await report(page, {
    propulsion: {
      port: {
        revolutions: { ...revolutions, meta: { ...revolutions.meta, displayScale: { lower: 0, upper: 36000 } } },
        coolantTemperature: plain(82, '°C')
      }
    }
  })
  await seed(
    'user',
    ['2x2', '2x1'].map((size) => ({ type: 'widget', widget: 'engine', root: 'propulsion.port', id: size, size }))
  )
  await page.goto('/')
  const [large, wide] = [0, 1].map((n) => page.locator('[data-widget="engine"]').nth(n))
  await expect(large!.getByText('36000')).toBeVisible()
  await expect(wide!.getByText('12346')).toBeVisible()
  await expect(wide!.getByText('36000')).toBeHidden()
  for (const tile of [large!, wide!]) {
    const dial = (await tile.locator('svg').boundingBox())!
    const number = (await tile.getByText('12346').boundingBox())!
    // The ring's inner edge is 36.5 of the 100 across, on each side.
    expect(number.width).toBeLessThan(Math.min(dial.width, dial.height) * 0.73)
  }
})

for (const width of [320, 360, 390, 412, 430])
  test(`keeps every number readable and inside its tile on a phone ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await report(page, {
      propulsion: {
        port: {
          revolutions: plain(1800, 'rpm'),
          coolantTemperature: plain(82, '°C'),
          oilPressure: plain(4.1, 'bar', '0.0'),
          temperature: plain(88, '°C'),
          alternatorVoltage: plain(14.1, 'V', '0.0')
        }
      },
      electrical: {
        solar: { 9: { panelPower: plain(186, 'W'), voltage: plain(13.6, 'V', '0.0') } },
        chargers: { 9: { voltage: plain(14.4, 'V', '0.0'), current: plain(-112.4, 'A', '0.0') } },
        alternators: { 9: { voltage: plain(14.4, 'V', '0.0'), current: plain(100, 'A', '0.0') } }
      },
      navigation: { log: plain(12345.6, 'nm', '0.0') }
    })
    const engine = { type: 'widget', widget: 'engine', root: 'propulsion.port' }
    const solar = { type: 'widget', widget: 'solar-charger', root: 'electrical.solar.9' }
    await seed('user', [
      { ...engine, id: 'large', size: '2x2' },
      { ...engine, id: 'wide', size: '2x1' },
      { ...solar, id: 'small', size: '1x1' },
      { ...solar, id: 'wide-solar', size: '2x1' },
      ...['charger', 'alternator'].flatMap((widget) =>
        ['1x1', '2x1'].map((size) => ({
          type: 'widget',
          widget,
          root: `electrical.${widget}s.9`,
          id: `${widget}-${size}`,
          size
        }))
      ),
      ...['number', 'gauge'].map((widget) => ({
        type: 'widget',
        widget,
        paths: { value: { path: 'navigation.log' } },
        id: widget,
        size: '1x1'
      }))
    ])
    await page.goto('/')
    await expect(page.getByText('14.1')).toBeVisible()
    const drawn = { engine: 2, 'solar-charger': 2, charger: 2, alternator: 2, number: 1, gauge: 1 }
    for (const [widget, count] of Object.entries(drawn))
      await expect(
        page.locator(`[data-widget="${widget}"]`).filter({ has: page.locator('.tabular-nums') })
      ).toHaveCount(count)
    const numbers = await page.locator('[data-widget] .tabular-nums').evaluateAll((all) =>
      all.map((number) => {
        const inside = number.getBoundingClientRect()
        const tile = number.closest('[data-widget]')!.getBoundingClientRect()
        const words = [...number.parentElement!.querySelectorAll('[data-label], [data-unit]')].map((each) =>
          each.getBoundingClientRect()
        )
        return {
          text: number.textContent,
          size: parseFloat(getComputedStyle(number).fontSize),
          fits:
            inside.top >= tile.top &&
            inside.left >= tile.left &&
            inside.right <= tile.right &&
            inside.bottom <= tile.bottom,
          isCut: words.some(({ left, right, bottom }) => left < tile.left || right > tile.right || bottom > tile.bottom)
        }
      })
    )
    for (const widget of ['charger', 'alternator'])
      for (const tile of await page.locator(`[data-widget="${widget}"]`).all()) {
        const sizes = await tile
          .locator('.tabular-nums')
          .evaluateAll((all) => all.map((number) => parseFloat(getComputedStyle(number).fontSize)))
        expect(sizes).toHaveLength(2)
        expect(sizes[0]).toBeCloseTo(sizes[1]!, 1)
      }
    // Four columns are the narrowest a tile gets, where a number this long and its unit don't both fit at 12.
    const smallest = width === 360 ? 11 : 12
    for (const { text, size, fits, isCut } of numbers) {
      expect(size, `${text}`).toBeGreaterThanOrEqual(smallest)
      expect(fits, `${text}`).toBe(true)
      expect(isCut, `${text}`).toBe(false)
    }
  })

for (const width of [320, 360, 390, 412, 430])
  test(`says how full a tank is and how much is left in it on a phone ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const tank = (volume: number) => ({
      currentLevel: { ...plain(0.62, ''), meta: { units: 'ratio' } },
      currentVolume: plain(volume, 'L'),
      capacity: plain(20000, 'L')
    })
    await report(page, { tanks: { fuel: { 7: tank(4), 8: tank(12400) } } })
    await seed(
      'user',
      (['1x2', '1x1', '2x1'] as const).flatMap((size) =>
        [7, 8].map((id) => ({ type: 'widget', widget: 'tank', root: `tanks.fuel.${id}`, id: `${id}-${size}`, size }))
      )
    )
    await page.goto('/')
    const tanks = page.locator('[data-widget="tank"]')
    await expect(tanks).toHaveCount(6)
    await expect(tanks.getByText('4', { exact: true })).toHaveCount(3)
    await expect(tanks.getByText('12400', { exact: true })).toHaveCount(3)
    await expect(tanks.getByText('20000')).toHaveCount(0)
    const drawn = await tanks.locator('[data-number], [data-unit]').evaluateAll((all) =>
      all.map((each) => {
        const inside = each.getBoundingClientRect()
        const tile = each.closest('[data-widget]')!.getBoundingClientRect()
        return {
          text: each.textContent,
          size: parseFloat(getComputedStyle(each).fontSize),
          fits: inside.left >= tile.left && inside.right <= tile.right && inside.bottom <= tile.bottom
        }
      })
    )
    for (const { text, size, fits } of drawn) {
      expect(size, `${text}`).toBeGreaterThanOrEqual(12)
      expect(fits, `${text}`).toBe(true)
    }
  })

test('a number that gets longer is smaller at once, stays so when it is short again, and eases back after the hold', async ({
  page
}) => {
  const AMPS = 'electrical.batteries.house.current'
  const amps = (value: number) => ({
    value,
    $source: 'test',
    timestamp: new Date().toISOString(),
    meta: { units: 'A', displayUnits: { targetUnit: 'A', symbol: 'A', displayFormat: '0.0', override: {} } }
  })
  await report(page, { electrical: { batteries: { house: { current: amps(-12.4) } } } })
  // The boat's stream is this test's, so the value changes when the test says.
  let stream: WebSocketRoute | undefined
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    stream = socket
  })
  const send = (value: number) =>
    stream!.send(
      JSON.stringify({
        context: 'vessels.self',
        updates: [{ $source: 'test', timestamp: new Date().toISOString(), values: [{ path: AMPS, value }] }]
      })
    )
  await seed('user', [{ type: 'widget', id: 'w1', widget: 'number', size: '1x1', paths: { value: { path: AMPS } } }])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  // The hold is a minute, which the test passes at once.
  await page.clock.install()
  await page.goto('./')
  const number = tileOf(page, 'number').locator('.tabular-nums')
  await expect(number).toHaveText('−12.4')
  const size = () => number.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
  const short = await size()
  // Every easing of the number's size, kept from the start. The browser reports one however few frames it drew, so
  // this doesn't depend on looking at the right moment.
  await number.evaluate((element) => {
    const eased: number[] = ((window as unknown as { eased: number[] }).eased = [])
    element.addEventListener('transitionend', (given) => {
      const event = given as TransitionEvent
      if (event.propertyName === 'font-size') eased.push(event.elapsedTime)
    })
  })
  const eased = () => page.evaluate(() => (window as unknown as { eased: number[] }).eased)

  /** Every size the number has from when it reads `text` until it has kept one for a while. */
  const sizesUntil = (text: string) =>
    number.evaluate(async (element, text) => {
      const sizes: number[] = []
      let since = 0
      const start = performance.now()
      while (performance.now() - start < 5000) {
        await new Promise(requestAnimationFrame)
        if (element.textContent !== text) continue
        const size = parseFloat(getComputedStyle(element).fontSize)
        if (size !== sizes.at(-1)) since = performance.now()
        sizes.push(size)
        if (performance.now() - since > 600) break
      }
      return sizes
    }, text)

  const shrinking = sizesUntil('−112.4')
  send(-112.4)
  const sizes = await shrinking
  const long = sizes.at(-1)!
  expect(long).toBeLessThan(short - 2)
  // Never at a size in between, where it would be wider than its tile.
  expect(new Set(sizes)).toEqual(new Set([long]))

  const staying = sizesUntil('−12.4')
  send(-12.4)
  expect(new Set(await staying)).toEqual(new Set([long]))
  expect(await eased()).toEqual([])

  await page.clock.fastForward(60_000)
  await expect.poll(size).toBe(short)
  // It got there by easing, not at once.
  await expect.poll(eased).toEqual([0.3])
})

for (const width of [360, 390, 430])
  test(`tells two tanks apart by the end of their names, on one line, on a phone ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const alarm = [{ lower: 0, upper: 1, state: 'alarm' }]
    const tank = (level: number, zones?: object[]) => ({
      currentLevel: { ...plain(level, ''), meta: { units: 'ratio', zones } }
    })
    await report(page, { tanks: { fuel: { 0: tank(0.68) }, freshWater: { 0: tank(0.07), 1: tank(0.82, alarm) } } })
    const roots = ['tanks.fuel.0', 'tanks.freshWater.0', 'tanks.freshWater.1']
    await seed(
      'user',
      roots.map((root) => ({ type: 'widget', widget: 'tank', root, id: root, size: '1x2' }))
    )
    await page.goto('/')
    const tanks = page.locator('[data-widget="tank"]')
    await expect(tanks.locator('[data-mark="alarm"]')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    // The narrower the phone, the less of the start. The one with a mark has the least.
    for (const name of [tanks.nth(1).getByText(/^Fresh.*1$/), tanks.nth(2).getByText(/^Fre.*… 2$/)]) {
      await expect(name).toBeVisible()
      // All of what it says is drawn, on one line.
      expect(await name.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true)
      expect((await name.boundingBox())!.height).toBeLessThan(20)
    }
    // A mark takes no room from the number.
    const numbers = await Promise.all(
      ['0.68', '0.82'].map((text) => tanks.getByText(text, { exact: true }).boundingBox())
    )
    expect(Math.abs(numbers[0]!.y - numbers[1]!.y)).toBeLessThan(1)
  })

test('cuts a name at its end where the last word is one that others share', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await report(page, {
    propulsion: { engine1: { revolutions: plain(20, '') } },
    tanks: { fuel: { 0: { name: { value: 'Fuel Starboard Tank' }, currentLevel: plain(0.6, '') } } }
  })
  await seed('user', [
    {
      type: 'widget',
      widget: 'number',
      id: 'n',
      size: '1x1',
      paths: { value: { path: 'propulsion.engine1.revolutions' } }
    },
    { type: 'widget', widget: 'tank', root: 'tanks.fuel.0', id: 't', size: '1x2' }
  ])
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  for (const text of ['Engine1 RPM', 'Fuel Starboard Tank']) {
    const name = page.locator('[data-widget]').getByText(text, { exact: true })
    await expect(name).toBeVisible()
    expect(await name.evaluate((box) => box.scrollWidth > box.clientWidth)).toBe(true)
  }
})

test('keeps a name of two lines inside a short tile', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 500 })
  await page.route('**/skServer/webapps', async (route) => {
    const response = await route.fetch()
    const more = { name: 'app-0', signalk: { displayName: 'Canboat Visual Analyzer' } }
    await route.fulfill({ response, json: [...(await response.json()), more] })
  })
  await seed('user', [{ type: 'app', id: 'app-0', places: { '8x6': [0, 0, 1, 1] } }])
  await page.goto('/')
  const link = page.locator('main').getByRole('link', { name: 'Canboat Visual Analyzer' })
  await expect(link).toBeVisible()
  const [tile, name] = [(await link.boundingBox())!, (await link.getByText('Canboat').boundingBox())!]
  expect(tile.height).toBeLessThan(110)
  expect(name.height).toBeGreaterThan(25)
  expect(name.y + name.height).toBeLessThanOrEqual(tile.y + tile.height + 3)
})

test('lines up the icons of apps whose names take one line and two', async ({ page }) => {
  await page.route('**/skServer/webapps', async (route) => {
    const response = await route.fetch()
    const more = ['Charts', 'Canboat Visual Analyzer With More'].map((displayName, at) => ({
      name: `app-${at}`,
      signalk: { displayName }
    }))
    await route.fulfill({ response, json: [...(await response.json()), ...more] })
  })
  await seed('user', [
    { type: 'app', id: 'app-0' },
    { type: 'app', id: 'app-1' }
  ])
  await page.goto('/')
  const link = (name: string) => page.locator('main').getByRole('link', { name })
  const icon = async (name: string) => (await link(name).locator('img, svg').first().boundingBox())!
  await expect(link('Canboat Visual Analyzer With More')).toBeVisible()
  expect((await icon('Charts')).y).toBeCloseTo((await icon('Canboat Visual Analyzer With More')).y, 0)
  const lines = await link('Canboat Visual Analyzer With More')
    .getByText('Canboat')
    .evaluate((name) => name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight))
  expect(Math.round(lines)).toBe(2)
})

test('keeps a charger’s two large numbers apart', async ({ page }) => {
  await report(page, {
    electrical: { chargers: { 9: { voltage: plain(13.09, 'V', '0.00'), current: plain(-7.8, 'A', '0.00') } } }
  })
  await seed('user', [
    {
      type: 'widget',
      widget: 'charger',
      root: 'electrical.chargers.9',
      id: 'c',
      size: '2x1',
      places: { '8x6': [0, 0, 4, 2] }
    }
  ])
  await page.goto('/')
  const box = async (text: string) => (await page.getByText(text, { exact: true }).boundingBox())!
  await expect(page.getByText('−7.80', { exact: true })).toBeVisible()
  const [voltage, current] = [await box('13.09'), await box('−7.80')]
  // More than half a digit, whatever the size they are drawn at.
  expect(current.x - (voltage.x + voltage.width)).toBeGreaterThan(voltage.height * 0.35)
})

test('draws a unit smaller than its number, and larger with a larger one, and at 12px with a small one', async ({
  page
}) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  await report(page, {
    navigation: { log: plain(12.4, 'nm', '0.0') },
    electrical: {
      batteries: {
        9: {
          capacity: { stateOfCharge: plain(82, '%') },
          voltage: plain(12.8, 'V', '0.0'),
          current: plain(-4.2, 'A', '0.0'),
          power: plain(-1250, 'W')
        }
      }
    }
  })
  const number = { type: 'widget', widget: 'number', paths: { value: { path: 'navigation.log' } }, size: '1x1' }
  const battery = { type: 'widget', widget: 'battery', root: 'electrical.batteries.9', size: '2x1' }
  await seed('user', [
    { ...number, id: 'small', places: { '8x6': [0, 0, 1, 1] } },
    { ...battery, id: 'small-battery', places: { '8x6': [1, 0, 2, 1] } },
    { ...number, id: 'large', places: { '8x6': [0, 1, 4, 5] } },
    { ...battery, id: 'large-battery', size: '2x2', places: { '8x6': [4, 1, 4, 5] } }
  ])
  await page.goto('/')
  await expect(page.getByText('12.8', { exact: true })).toHaveCount(2)
  // Each number that has a unit, with the sizes of both and whether the unit is inside its tile.
  const units = await page.locator('[data-widget] .tabular-nums').evaluateAll((all) =>
    all.flatMap((number) => {
      const unit = number.nextElementSibling
      if (!unit?.textContent) return []
      const [inside, tile] = [unit.getBoundingClientRect(), number.closest('[data-widget]')!.getBoundingClientRect()]
      return {
        number: number.textContent,
        unit: unit.textContent,
        size: parseFloat(getComputedStyle(number).fontSize),
        unitSize: parseFloat(getComputedStyle(unit).fontSize),
        fits: inside.left >= tile.left && inside.right <= tile.right && inside.bottom <= tile.bottom
      }
    })
  )
  const of = (unit: string) => units.filter((each) => each.unit === unit).sort((a, b) => a.size - b.size)
  // A wide letter after a long number is inside the tile too.
  expect(of('W').at(-1)!.unitSize).toBeGreaterThan(16)
  for (const unit of ['nm', 'V', 'A']) {
    const [small, large] = of(unit)
    expect(small!.size, unit).toBeLessThan(large!.size / 2)
    expect(small!.unitSize, unit).toBeGreaterThanOrEqual(12)
    expect(large!.unitSize, unit).toBeGreaterThan(16)
    expect(large!.unitSize, unit).toBeLessThan(large!.size)
  }
  for (const { unit, number, fits } of units) expect(fits, `${number} ${unit}`).toBe(true)
  // A name stays as small as it is in every tile.
  const names = await page
    .locator('[data-widget]')
    .evaluateAll((all) => all.map((tile) => parseFloat(getComputedStyle(tile.querySelector('.truncate')!).fontSize)))
  expect(names).toEqual([12, 12, 12, 12])
})

test("moves a level's fill without laying the page out, and lets it rest before the next reading", async ({ page }) => {
  const LEVEL = 'tanks.fuel.9.currentLevel'
  const level = { value: 0.25, $source: 'test', timestamp: new Date().toISOString(), meta: { units: 'ratio' } }
  await report(page, { tanks: { fuel: { 9: { currentLevel: level } } } })
  // The boat's stream is this test's, so the level changes when the test says.
  let stream: WebSocketRoute | undefined
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    stream = socket
  })
  const tank = { type: 'widget', widget: 'tank', root: 'tanks.fuel.9' }
  await seed('user', [
    { ...tank, id: 'flat', size: '2x1' },
    { ...tank, id: 'tall', size: '1x2' }
  ])
  // Someone who asked for less motion gets none, which says nothing about how it moves for everyone else.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const tracks = tileOf(page, 'tank').getByRole('presentation')
  await expect(tracks).toHaveCount(2)
  /** How much of each track its fill covers from where a level starts, along the track and across it. */
  const filled = () =>
    tracks.evaluateAll((all) =>
      all.map((track) => {
        const [whole, part] = [track.getBoundingClientRect(), track.firstElementChild!.getBoundingClientRect()]
        const [across, up] = [(part.right - whole.left) / whole.width, (whole.bottom - part.top) / whole.height]
        const isTall = whole.height > whole.width
        return {
          isTall,
          along: isTall ? up : across,
          // The fill is as long as its track, so the rest of it is only out of sight while the track cuts it off.
          isCut: getComputedStyle(track).overflow === 'hidden',
          covers: isTall ? across : up
        }
      })
    )
  const before = await filled()
  expect(before.map(({ isTall }) => isTall).sort()).toEqual([false, true])
  for (const { along, covers, isCut } of before) {
    expect(along).toBeCloseTo(0.25, 1)
    expect(covers).toBeCloseTo(1, 1)
    expect(isCut).toBe(true)
  }
  // Every easing of a fill. The browser reports one however few frames it drew. It also reports an end after no time when
  // it moves the start of one that has just begun a little later (active to before, in the CSS Transitions
  // specification), and the same one then goes on.
  await tracks.evaluateAll((all) => {
    const moved: [string, number][] = ((window as unknown as { moved: [string, number][] }).moved = [])
    for (const track of all)
      track.firstElementChild!.addEventListener('transitionend', (given) => {
        const event = given as TransitionEvent
        if (event.propertyName === 'translate' && event.elapsedTime === 0) return
        moved.push([event.propertyName, event.elapsedTime])
      })
  })
  const moved = () => page.evaluate(() => (window as unknown as { moved: [string, number][] }).moved)
  stream!.send(
    JSON.stringify({
      context: 'vessels.self',
      updates: [{ $source: 'test', timestamp: new Date().toISOString(), values: [{ path: LEVEL, value: 0.75 }] }]
    })
  )
  await expect.poll(async () => (await moved()).length).toBe(2)
  for (const [property, seconds] of await moved()) {
    // A size that eases is laid out again for every frame, on every tile with a level.
    expect(property).toBe('translate')
    // Live data draws twice a second, so anything longer is still moving when the next reading comes.
    expect(seconds).toBeLessThan(0.5)
  }
  for (const { along } of await filled()) expect(along).toBeCloseTo(0.75, 1)
})
