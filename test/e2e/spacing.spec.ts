import { expect, SIGNED_IN, test, type APIRequestContext, type Locator, type Page } from '../fixtures'

const HOME = '/signalk/v1/applicationData/user/signalk-ui/1.0.0/home'
const widget = (id: string, place: number[]) => ({
  type: 'widget',
  id,
  widget: 'number',
  size: '1x1',
  places: { '8x6': place },
  paths: { value: { path: 'navigation.speedOverGround' } }
})
const BOTH = [widget('one', [6, 0, 1, 1]), widget('two', [7, 0, 1, 1])]
const PANE = { type: 'frame', id: 'chart', app: '@signalk/freeboard-sk', places: { '8x6': [0, 0, 6, 6] } }
const KIP = { type: 'app', id: '@mxtommy/kip', places: { '8x6': [6, 1, 1, 1] } }

let admin: APIRequestContext
const seed = async (page: object) => {
  expect((await admin.post(`${HOME}/pages`, { data: [page] })).ok()).toBe(true)
}
test.beforeEach(async ({ page, playwright, baseURL }) => {
  // The real chart takes the keyboard when it has loaded, and then Escape doesn't reach a menu.
  await page.route('**/@signalk/freeboard-sk/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Chart</p>' })
  )
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  // The credit for a photo is under a dashboard.
  await admin.post(HOME, { data: { background: { kind: 'none' } } })
})
test.afterEach(async () => {
  await admin.post(HOME, { data: {} })
  await admin.dispose()
})
test.use({ contextOptions: { reducedMotion: 'reduce' } })

const more = (page: Page) => page.locator('main').getByRole('button', { name: 'More' }).click()
const edit = async (page: Page) => {
  await more(page)
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
}
/** Chooses one, and closes the menu that stays open for another. */
const choose = async (page: Page, name: string) => {
  await more(page)
  const choice = page.getByRole('group', { name: 'Spacing' }).getByRole('menuitemradio', { name })
  await choice.click()
  await expect(choice).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await expect(page.locator('[role=menu]')).toHaveCount(0)
}
const box = async (it: Locator) => {
  const { x, y, width, height } = (await it.boundingBox())!
  return { left: x, top: y, right: x + width, bottom: y + height }
}
/**
 * From the page's left to the first, between two, and from the last to the page's right and bottom. Measured in one
 * step, so nothing leaves between finding it and measuring it while the dashboard changes.
 */
const gaps = (page: Page) =>
  page.locator('main').evaluate((main) => {
    const page = main.getBoundingClientRect()
    const all = ['iframe', '[data-widget]']
      .flatMap((kind) => [...main.querySelectorAll(kind)])
      .filter((it) => it.checkVisibility({ visibilityProperty: true }))
      .map((it) => it.getBoundingClientRect())
    const first = all[0]
    const last = all.at(-1)
    return {
      left: first && Math.round(first.left - page.left),
      between: all.slice(1).map((each, index) => Math.round(each.left - all[index]!.right)),
      right: last && Math.round(page.right - last.right),
      bottom: first && Math.round(page.bottom - first.bottom)
    }
  })

test('a dashboard keeps the space someone chooses', async ({ page }) => {
  await seed({ name: 'Chart', spacing: 'tight', items: [PANE, ...BOTH] })
  await page.goto('./')
  const TIGHT = { left: 8, between: [8, 8], right: 8, bottom: 8 }
  const NONE = { left: 0, between: [0, 0], right: 0, bottom: 0 }
  await expect.poll(() => gaps(page)).toEqual(TIGHT)
  // Said by the app inside, so one that started over would lose it.
  const app = page.frameLocator('main iframe').locator('html')
  await app.evaluate((html) => html.setAttribute('data-kept', ''))

  await edit(page)
  await choose(page, 'None')
  await expect.poll(() => gaps(page)).toEqual(NONE)
  await expect(page.locator('main [data-widget]').first()).toHaveCSS('border-radius', '0px')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect.poll(() => gaps(page)).toEqual(TIGHT)

  await edit(page)
  await choose(page, 'Loose')
  await expect.poll(() => gaps(page)).toEqual({ left: 16, between: [16, 16], right: 16, bottom: 16 })
  await choose(page, 'None')
  await page.getByRole('button', { name: 'Done' }).click()
  const saved = page.waitForResponse((each) => each.request().method() === 'POST' && each.url().includes('/home'))
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  expect((await saved).ok()).toBe(true)
  await expect(app).toHaveAttribute('data-kept', '')
  await page.reload()
  await expect.poll(() => gaps(page)).toEqual(NONE)
})

test('a dashboard without panes has the same space', async ({ page }) => {
  await seed({ spacing: 'tight', items: [widget('one', [0, 0, 4, 6]), widget('two', [4, 0, 4, 6])] })
  await page.goto('./')
  await expect.poll(() => gaps(page)).toEqual({ left: 8, between: [8], right: 8, bottom: 8 })
  await edit(page)
  await choose(page, 'Loose')
  await expect.poll(() => gaps(page)).toEqual({ left: 16, between: [16], right: 16, bottom: 16 })
  await choose(page, 'None')
  await expect.poll(() => gaps(page)).toEqual({ left: 0, between: [0], right: 0, bottom: 0 })
})

test('a dashboard saved before there was a choice is loose, and a new one is tight', async ({ page }) => {
  await seed({ name: 'Chart', items: [PANE, ...BOTH] })
  await page.goto('./')
  await expect.poll(() => gaps(page)).toEqual({ left: 16, between: [16, 16], right: 16, bottom: 16 })
  await edit(page)
  await page.locator('main').getByRole('button', { name: 'Add', exact: true }).first().click()
  await page
    .getByRole('dialog', { name: 'Add', exact: true })
    .getByRole('button', { name: 'Dashboard', exact: true })
    .click()
  await page.getByRole('button', { name: /^Empty dashboard/ }).click()
  await expect(page.getByRole('textbox', { name: 'Dashboard name' })).toHaveValue('Dashboard 2')
  await more(page)
  const chosen = page.getByRole('group', { name: 'Spacing' }).getByRole('menuitemradio', { checked: true })
  await expect(chosen).toHaveAccessibleName('Tight')
})

test('each dashboard has its own', async ({ page }) => {
  const saved = [
    { id: 'a', name: 'Wide', spacing: 'loose', items: [PANE, ...BOTH] },
    { id: 'b', name: 'Close', spacing: 'none', items: [{ ...PANE, id: 'other' }, widget('three', [6, 0, 3, 1])] }
  ]
  expect((await admin.post(`${HOME}/pages`, { data: saved })).ok()).toBe(true)
  await page.goto('./')
  await expect.poll(async () => (await gaps(page)).left).toBe(16)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Close' }).click()
  await expect.poll(async () => (await gaps(page)).left).toBe(0)
})

for (const spacing of ['none', 'tight', 'loose'])
  test(`an icon is removed by its own corner, with ${spacing}`, async ({ page }) => {
    await seed({ spacing, items: [PANE, ...BOTH, KIP] })
    await page.goto('./')
    await edit(page)
    const icon = await box(page.getByRole('button', { name: 'Arrange KIP' }).locator('img, svg').first())
    const button = await box(page.getByRole('button', { name: 'Remove KIP' }))
    expect(Math.abs((button.left + button.right) / 2 - icon.left)).toBeLessThan(8)
    expect(Math.abs((button.top + button.bottom) / 2 - icon.top)).toBeLessThan(8)
    // It can be touched, and so can what it is on.
    await page.getByRole('button', { name: 'Remove KIP' }).click({ trial: true })
    await page.getByRole('button', { name: 'Arrange KIP' }).click({ trial: true })
  })

test('on a phone held sideways the space around the pane and the widgets beside it is the same', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await seed({ spacing: 'tight', items: [PANE, ...BOTH] })
  await page.goto('./')
  await expect.poll(() => gaps(page)).toEqual({ left: 8, between: [8, 8], right: 8, bottom: 8 })
  await edit(page)
  await choose(page, 'Loose')
  await expect.poll(() => gaps(page)).toEqual({ left: 16, between: [16, 16], right: 16, bottom: 16 })
  await choose(page, 'None')
  await expect.poll(() => gaps(page)).toEqual({ left: 0, between: [0, 0], right: 0, bottom: 0 })
})

for (const [spacing, space, shown] of [
  ['tight', 8, 4],
  ['loose', 16, 3]
] as const)
  test(`on a phone, ${spacing} is even too, across and down`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 })
    const names = ['one', 'two', 'three', 'four', 'five', 'six']
    await seed({ spacing, items: names.map((name) => widget(name, [0, 0, 1, 1])) })
    await page.goto('./')
    await expect(page.locator('main [data-widget]')).toHaveCount(names.length)
    const all = await Promise.all((await page.locator('main [data-widget]').all()).map(box))
    const main = await box(page.locator('main'))
    expect(all.filter(({ top }) => top === all[0]!.top)).toHaveLength(shown)
    expect(Math.round(all[0]!.left - main.left)).toBe(space)
    expect(Math.round(main.right - all[shown - 1]!.right)).toBe(space)
    expect(Math.round(all[1]!.left - all[0]!.right)).toBe(space)
    expect(Math.round(all[shown]!.top - all[0]!.bottom)).toBe(space)
  })

for (const [spacing, space] of [
  ['none', 0],
  ['tight', 8],
  ['loose', 16]
] as const)
  test(`on a phone, ${spacing} has the same space under the last one`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 })
    await seed({ spacing, items: Array.from({ length: 32 }, (_, at) => widget(`w${at}`, [0, 0, 1, 1])) })
    await page.goto('./')
    const last = page.locator('main [data-widget]').last()
    const under = async () => {
      await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight))
      return Math.round((await box(page.locator('main'))).bottom - (await box(last)).bottom)
    }
    await expect(page.locator('main [data-widget]')).toHaveCount(32)
    // The page's height can end in half a pixel, which scrolling rounds up.
    await expect.poll(async () => Math.abs((await under()) - space)).toBeLessThanOrEqual(1)
  })

for (const [spacing, space] of [
  ['tight', 8],
  ['loose', 16]
] as const)
  test(`on a phone held sideways, a pane on its own has the same space around it with ${spacing}`, async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 })
    await seed({ spacing, items: [PANE] })
    await page.goto('./')
    const pane = page.locator('main iframe:visible')
    await expect(pane).toBeVisible()
    const main = await box(page.locator('main'))
    const its = await box(pane)
    expect([its.left - main.left, main.right - its.right, main.bottom - its.bottom].map(Math.round)).toEqual([
      space,
      space,
      space
    ])
  })

/** Where the widgets are, and where the sheet of glass behind them is. */
const glass = (page: Page) =>
  page.locator('main').evaluate((main) => {
    const round = ({ left, top, right, bottom }: Omit<DOMRect, 'toJSON' | 'x' | 'y' | 'width' | 'height'>) =>
      [left, top, right, bottom].map(Math.round)
    const widgets = [...main.querySelectorAll('[data-widget]')].map((it) => round(it.getBoundingClientRect()))
    const list = main.querySelector<HTMLElement>('[data-sheet]')!
    const on = getComputedStyle(list).position === 'static' ? list.closest('[data-board]')! : list
    const origin = on.getBoundingClientRect()
    const sheet = getComputedStyle(list, '::before')
    const along = (said: string, size: number) =>
      said
        .replace(/calc\(|\)/g, '')
        .split(' + ')
        .reduce((sum, each) => sum + (each.endsWith('%') ? (parseFloat(each) / 100) * size : parseFloat(each)), 0)
    const points = [...sheet.clipPath.matchAll(/(calc\([^)]*\)|[\d.]+(?:px|%)) (calc\([^)]*\)|[\d.]+(?:px|%))/g)].map(
      ([, x, y]) => [origin.left + along(x!, origin.width), origin.top + along(y!, origin.height)] as const
    )
    const pieces = points.flatMap(([left, top], index) =>
      index % 6 === 1 ? [round({ left, top, right: points[index + 2]![0], bottom: points[index + 2]![1] })] : []
    )
    return { widgets, pieces, filter: sheet.backdropFilter }
  })
const expectGlassBehind = (page: Page, count: number) =>
  expect(async () => {
    const { widgets, pieces, filter } = await glass(page)
    expect([widgets.length, pieces.length]).toEqual([count, count])
    // Each is rounded by itself on a phone, where a column can end in half a pixel.
    for (const widget of widgets)
      expect(pieces.some((piece) => piece.every((side, at) => Math.abs(side - widget[at]!) <= 1))).toBe(true)
    expect(filter).toContain('blur')
  }).toPass({ timeout: 15_000 })
type Box = Awaited<ReturnType<typeof box>>
/** Picks up what is at one place and holds it over another. */
const drag = async (page: Page, from: Box, to: Box) => {
  await page.mouse.move((from.left + from.right) / 2, (from.top + from.bottom) / 2)
  await page.mouse.down()
  await page.mouse.move((to.left + to.right) / 2, (to.top + to.bottom) / 2, { steps: 8 })
}
/** The sides each widget draws a line on. */
const lines = (page: Page) =>
  page.locator('main [data-widget]').evaluateAll((all) =>
    all.map((each) => {
      const style = getComputedStyle(each.closest('li > div')!, '::after')
      const sides = ['Left', 'Top', 'Right', 'Bottom'] as const
      return sides.filter((side) => parseFloat(style[`border${side}Width`]) > 0).join(' ')
    })
  )

test('with no space, widgets share one sheet of glass over a photo and one line between two', async ({ page }) => {
  await admin.post(HOME, { data: { background: { kind: 'auto' } } })
  const places = { one: [0, 0, 1, 1], two: [1, 0, 1, 1], three: [0, 1, 2, 1], four: [4, 1, 1, 1] }
  await seed({ spacing: 'none', items: Object.entries(places).map(([id, place]) => widget(id, place)) })
  await page.goto('./')
  await expect(page.locator('html')).toHaveAttribute('data-photo', '')
  await expect(page.locator('main [data-widget]')).toHaveCount(4)
  await expectGlassBehind(page, 4)
  await expect(page.locator('main [data-widget]').first()).toHaveCSS('backdrop-filter', 'none')
  // The one on its own has a line all around. The others leave a side to the one before it.
  const ONE = 'Right Bottom'
  expect(await lines(page)).toEqual([ONE, ONE, ONE, 'Left Top Right Bottom'])

  // The glass goes along with one that is moved, and with one that makes way.
  const cell = (await box(page.locator('main [data-board]'))).right - (await box(page.locator('main'))).left
  const columns = async () => {
    const { widgets, pieces } = await glass(page)
    const top = Math.min(...pieces.map((piece) => piece[1]!))
    const inFirstRow = (all: number[][]) =>
      all
        .filter((each) => Math.abs(each[1]! - top) <= 1)
        .map(([left]) => Math.round((left! - to.left) / (cell / 8)))
        .sort()
    return { widgets: inFirstRow(widgets), glass: inFirstRow(pieces) }
  }
  await edit(page)
  const arrange = page.getByRole('button', { name: /^Arrange/ })
  const [from, to] = [await box(arrange.last()), await box(arrange.first())]
  await drag(page, from, to)
  await expect.poll(async () => (await columns()).glass).toEqual([0, 1, 2])
  await page.mouse.up()
  await expect.poll(columns).toEqual({ widgets: [0, 1, 2], glass: [0, 1, 2] })
  await expectGlassBehind(page, 4)
  // Clicks are ignored for a moment after a drop, sooner than a person could make one.
  await page.waitForTimeout(100)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect.poll(columns).toEqual({ widgets: [0, 1], glass: [0, 1] })
  await expectGlassBehind(page, 4)

  // A phone lays them out in rows of its own.
  await page.setViewportSize({ width: 390, height: 760 })
  await expectGlassBehind(page, 4)
  await page.setViewportSize({ width: 360, height: 760 })
  await expectGlassBehind(page, 4)

  // Those that make way are not where the list has them, so each keeps glass of its own until it is let go of.
  await edit(page)
  await drag(page, await box(arrange.last()), await box(arrange.first()))
  await expect(page.locator('main [data-sheet]')).toHaveCount(0)
  for (const one of await page.locator('main [data-widget]').all())
    await expect(one).toHaveCSS('backdrop-filter', /blur/)
  await page.mouse.up()
  await expectGlassBehind(page, 4)
  await expect(page.locator('main [data-widget]').first()).toHaveCSS('backdrop-filter', 'none')
})
