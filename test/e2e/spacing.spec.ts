import { expect, SIGNED_IN, test, type APIRequestContext, type Locator, type Page } from '../fixtures'

const HOME = '/signalk/v1/applicationData/user/signalk-ui/1.0.0/home'
const widget = (id: string, place: number[]) => ({
  type: 'widget',
  id,
  widget: 'number',
  size: '1x1',
  place,
  paths: { value: { path: 'navigation.speedOverGround' } }
})
const BOTH = [widget('one', [16, 0, 4, 4]), widget('two', [20, 0, 4, 4])]
const PANE = { type: 'frame', id: 'chart', app: '@signalk/freeboard-sk', place: [0, 0, 16, 16] }
const KIP = { type: 'app', id: '@mxtommy/kip', place: [16, 4, 4, 4] }

let admin: APIRequestContext
const seed = async (page: object) => {
  expect((await admin.post(`${HOME}/pages`, { data: [page] })).ok()).toBe(true)
}
test.beforeEach(async ({ playwright, baseURL }) => {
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
/** From the page's left to the first, between two, and from the last to the page's right and bottom. */
const gaps = async (page: Page) => {
  await expect(page.locator('main [data-widget]:visible').first()).toBeVisible()
  const main = await box(page.locator('main'))
  const all = [
    ...(await page.locator('main iframe:visible').all()),
    ...(await page.locator('main [data-widget]:visible').all())
  ]
  const [first, ...rest] = await Promise.all(all.map(box))
  const last = rest.at(-1)!
  return {
    left: Math.round(first!.left - main.left),
    between: [first!, ...rest].slice(1).map((each, index) => Math.round(each.left - [first!, ...rest][index]!.right)),
    right: Math.round(main.right - last.right),
    bottom: Math.round(main.bottom - first!.bottom)
  }
}

test('a dashboard is tight until someone chooses, and keeps what they choose', async ({ page }) => {
  await seed({ name: 'Chart', items: [PANE, ...BOTH] })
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
  await expect.poll(async () => (await gaps(page)).left).toBeGreaterThan(20)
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
  await seed({ spacing: 'tight', items: [widget('one', [0, 0, 12, 16]), widget('two', [12, 0, 12, 16])] })
  await page.goto('./')
  await expect.poll(() => gaps(page)).toEqual({ left: 8, between: [8], right: 8, bottom: 8 })
  await edit(page)
  await choose(page, 'None')
  await expect.poll(() => gaps(page)).toEqual({ left: 0, between: [0], right: 0, bottom: 0 })
})

test('each dashboard has its own', async ({ page }) => {
  const saved = [
    { id: 'a', name: 'Wide', spacing: 'loose', items: [PANE, ...BOTH] },
    { id: 'b', name: 'Close', spacing: 'none', items: [{ ...PANE, id: 'other' }, widget('three', [16, 0, 8, 4])] }
  ]
  expect((await admin.post(`${HOME}/pages`, { data: saved })).ok()).toBe(true)
  await page.goto('./')
  await expect.poll(async () => (await gaps(page)).left).toBeGreaterThan(20)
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
  await choose(page, 'None')
  await expect.poll(() => gaps(page)).toEqual({ left: 0, between: [0, 0], right: 0, bottom: 0 })
})

test('on a phone, tight is even too', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await seed({ spacing: 'tight', items: [...BOTH, widget('three', [0, 0, 4, 4]), widget('four', [0, 0, 4, 4])] })
  await page.goto('./')
  await expect.poll(async () => (await gaps(page)).between).toEqual([8, 8, 8])
  const { left, right } = await gaps(page)
  expect([left, right]).toEqual([8, 8])
})
