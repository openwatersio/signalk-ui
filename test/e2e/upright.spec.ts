import { expect, SIGNED_IN, test, type APIRequestContext, type Locator, type Page } from '../fixtures'

const HOME = '/signalk/v1/applicationData/user/signalk-ui/1.0.0/home'
const WIDE = { width: 1180, height: 820 }
const UPRIGHT = { width: 820, height: 1180 }
const reading = (id: string, more: object) => ({
  type: 'widget',
  id,
  widget: 'number',
  size: '2x1',
  paths: { value: { path: 'navigation.speedOverGround' } },
  ...more
})
const CHART = { type: 'frame', id: 'chart', app: '@signalk/freeboard-sk' }
/** As version 0.3 saved it. */
const OLDER = [
  { ...CHART, place: [0, 0, 16, 16] },
  reading('one', { place: [16, 0, 8, 4] }),
  reading('two', { place: [16, 4, 8, 4] })
]

let admin: APIRequestContext
const seed = async (items: object[]) => {
  const pages = [{ name: 'Chart', spacing: 'tight', items }]
  expect((await admin.post(HOME, { data: { background: { kind: 'none' }, pages } })).ok()).toBe(true)
}
test.beforeEach(async ({ page, playwright, baseURL }) => {
  await page.route('**/@signalk/freeboard-sk/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Chart</p>' })
  )
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
})
test.afterEach(async () => {
  await admin.post(HOME, { data: {} })
  await admin.dispose()
})
test.use({ contextOptions: { reducedMotion: 'reduce' } })

const box = async (of: Locator) => (await of.boundingBox())!
const board = (page: Page) => page.locator('[data-board]')
const chart = (page: Page) => page.locator('main iframe')
const widgets = (page: Page) => page.locator('[data-board] [data-widget]')
const edit = async (page: Page) => {
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
}
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Done' }).click()
  const saved = page.waitForResponse((each) => each.request().method() === 'POST' && each.url().includes('/home'))
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  expect((await saved).ok()).toBe(true)
  return (await (await admin.get(HOME)).json()).pages[0].items as { id: string; place?: number[]; places?: object }[]
}

test('one an older version saved fills the screen as it did', async ({ page }) => {
  await seed(OLDER)
  await page.setViewportSize(WIDE)
  await page.goto('./')
  await expect(widgets(page)).toHaveCount(2)
  const [all, pane, one, two] = await Promise.all([
    box(board(page)),
    box(chart(page)),
    box(widgets(page).nth(0)),
    box(widgets(page).nth(1))
  ])
  // Five columns of eight, less the space around it.
  expect(pane.width / all.width).toBeGreaterThan(0.6)
  expect(pane.width / all.width).toBeLessThan(0.63)
  expect(one.x + one.width).toBeGreaterThan(all.x + all.width - 12)
  expect(two.y).toBeGreaterThan(one.y + one.height)
})

test('an upright tablet has the chart over the rest, and an arrangement of its own once changed', async ({ page }) => {
  await seed(OLDER)
  await page.setViewportSize(WIDE)
  await page.goto('./')
  const app = page.frameLocator('main iframe').locator('html')
  await app.evaluate((html) => html.setAttribute('data-kept', ''))
  await page.setViewportSize(UPRIGHT)
  const under = async () => (await box(widgets(page).first())).y - (await box(chart(page))).y
  await expect.poll(under).toBeGreaterThan(500)
  // Turning the tablet starts no app over.
  await expect(app).toHaveAttribute('data-kept', '')

  await edit(page)
  const cell = (await box(board(page))).width / 6
  const { x, y, width, height } = await box(widgets(page).first())
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width / 2 + 3 * cell, y + height / 2, { steps: 10 })
  await page.mouse.up()
  const items = await save(page)
  expect(items.find(({ id }) => id === 'one')).toMatchObject({
    place: [16, 0, 8, 4],
    places: { '6x8': [3, 6, 3, 2] }
  })
  await page.setViewportSize(WIDE)
  await expect.poll(under).toBeLessThan(20)
})

test('something dragged past the edge scrolls nothing sideways, and lands beside it', async ({ page }) => {
  for (const items of [
    [{ ...CHART, places: { '8x6': [0, 0, 6, 6] } }, reading('one', { places: { '8x6': [6, 0, 2, 1] } })],
    [reading('one', { places: { '8x6': [6, 0, 2, 1] } })]
  ]) {
    await seed(items)
    await page.setViewportSize(WIDE)
    await page.goto('about:blank')
    await page.goto('./')
    await expect(widgets(page)).toHaveCount(1)
    await edit(page)
    const start = await box(board(page))
    const { x, y, width, height } = await box(widgets(page).first())
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    // As far as the edge of the window and past it.
    await page.mouse.move(WIDE.width - 1, y + height / 2, { steps: 10 })
    await page.mouse.move(WIDE.width + 60, y + height / 2, { steps: 4 })
    // Long enough for a page that scrolls under a held finger to have gone somewhere.
    await page.waitForTimeout(800)
    expect((await box(board(page))).x).toBeCloseTo(start.x, 0)
    const scrolled = () =>
      page.evaluate(() => [...document.querySelectorAll('*')].filter((each) => each.scrollLeft > 0).length)
    expect(await scrolled()).toBe(0)
    await page.mouse.up()
    const after = await box(widgets(page).first())
    expect(after.x + after.width).toBeGreaterThan(start.x + start.width - 12)
  }
})

test('turning the screen while an edge is pulled leaves the upright arrangement alone', async ({ page }) => {
  await seed([reading('one', { places: { '8x6': [5, 0, 2, 2] } }), reading('two', { places: { '8x6': [0, 0, 2, 2] } })])
  await page.setViewportSize(UPRIGHT)
  await page.goto('./')
  await expect(widgets(page)).toHaveCount(2)
  const places = async () => Promise.all((await widgets(page).all()).map(box))
  const upright = await places()
  await page.setViewportSize(WIDE)
  await edit(page)
  const { x, y, width, height } = await box(widgets(page).last())
  await page.mouse.move(x + width - 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width + 200, y + height / 2, { steps: 10 })
  await expect.poll(async () => (await box(widgets(page).last())).width).toBeGreaterThan(width + 50)
  await page.setViewportSize(UPRIGHT)
  await page.mouse.move(400, 400, { steps: 4 })
  await page.mouse.up()
  await expect.poll(places).toEqual(upright)
})
