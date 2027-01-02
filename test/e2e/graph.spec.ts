import { expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../fixtures'

const APP_DATA = '/signalk/v1/applicationData'
const HOME = 'signalk-ui/1.0.0/home'
const SPEED = 'navigation.speedOverGround'
const THROUGH_WATER = 'navigation.speedThroughWater'

let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(`${APP_DATA}/${scope}/${HOME}`, { data: {} })
}
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await forget()
})
test.afterEach(async () => {
  await forget()
  await admin.dispose()
})

const settings = (page: Page) => page.getByRole('dialog', { name: 'Widget settings' })
// Tiles wiggle while editing, and a click waits for its target to hold still.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

// The first line is drawn last, over the others.
const line = (page: Page, index: number) => page.locator(`main [data-widget="graph"] [data-line="${index}"]`)
const lines = (page: Page) => page.locator('main [data-widget="graph"] [data-line]')
/** How many stretches of time a line is drawn over. */
const points = async (page: Page, index: number) =>
  ((await line(page, index).getAttribute('d')) ?? '').match(/[MC]/g)?.length ?? 0

/** A server that keeps history, or one that keeps none, whatever the test's own server has installed. */
const withProviders = (page: Page, ids: string[]) =>
  page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    const server = socket.connectToServer()
    // The server's own word on its providers is replaced, and everything else passes.
    server.onMessage((message) => {
      if (typeof message === 'string' && message.includes('"HISTORYPROVIDERS"'))
        return socket.send(
          JSON.stringify({ type: 'HISTORYPROVIDERS', data: { ids, defaultId: ids[0], configuredAvailable: true } })
        )
      socket.send(message)
    })
  })

/** Answers for the past as a provider would, and keeps what was asked. */
async function answerHistory(page: Page) {
  const asked: URL[] = []
  await page.route('**/signalk/v2/api/history/values*', async (route) => {
    const url = new URL(route.request().url())
    asked.push(url)
    const names = url.searchParams.get('paths')!.split(',')
    const span = Number(url.searchParams.get('duration'))
    const data = Array.from({ length: 40 }, (_, index) => [
      new Date(Date.now() - (span * 1000 * (40 - index)) / 41).toISOString(),
      ...names.map((_, line) => 3 + line + Math.sin(index / 4))
    ])
    await route.fulfill({
      json: {
        context: 'vessels.self',
        values: names.map((name) => ({ path: name.split(':')[0], method: name.split(':')[1] })),
        data
      }
    })
  })
  return asked
}

test('adds a graph with a second line that goes back a day, with time running up', async ({ page }) => {
  await withProviders(page, ['influx'])
  const asked = await answerHistory(page)
  await page.goto('./')
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Add', exact: true })
    .getByRole('list', { name: 'Widgets' })
    .getByRole('button', { name: /^Graph/ })
    .click()
  const choose = async (row: string | RegExp, words: string, path: string) => {
    await settings(page).getByRole('button', { name: row }).click()
    await settings(page).getByRole('textbox', { name: 'Search for a value' }).fill(words)
    await settings(page).getByRole('list', { name: 'Values' }).getByRole('button').filter({ hasText: path }).click()
  }
  // A graph has one line until another is added.
  await expect(settings(page).getByRole('button', { name: 'Add value' })).toHaveCount(0)
  await choose(/^Value/, 'speed over ground', SPEED)
  // A value has one line, so the one it has isn't offered again.
  await settings(page).getByRole('button', { name: 'Add value' }).click()
  await settings(page).getByRole('textbox', { name: 'Search for a value' }).fill('speed over ground')
  await expect(settings(page).getByText('Nothing matches')).toBeVisible()
  await settings(page).getByRole('button', { name: 'Back' }).click()
  await choose('Add value', 'speed through water', THROUGH_WATER)
  await settings(page).getByRole('combobox').first().click()
  await expect(page.getByRole('option')).toHaveText(['5 min', '15 min', '1 h', '8 h', '24 h', '7 d'])
  await page.getByRole('option', { name: '24 h' }).click()
  // The settings' pictures are drawn small, and a graph still fills the room it has in each.
  const unfilled = () =>
    settings(page)
      .locator('[data-graph] > svg')
      .evaluateAll(
        (all) =>
          all.filter((svg) => Math.abs(Number(svg.getAttribute('width')) - svg.parentElement!.offsetWidth) > 1).length
      )
  await expect(settings(page).locator('[data-graph] > svg')).toHaveCount(6)
  expect(await unfilled()).toBe(0)
  const direction = settings(page).getByRole('group', { name: 'Orientation' })
  await expect(direction.getByRole('button', { name: 'Horizontal' })).toHaveAttribute('aria-pressed', 'true')
  await direction.getByRole('button', { name: 'Vertical' }).click()
  await expect(direction.getByRole('button', { name: 'Vertical' })).toHaveAttribute('aria-pressed', 'true')
  await settings(page).getByRole('button', { name: 'Add', exact: true }).click()

  await expect(lines(page)).toHaveCount(2)
  await expect.poll(() => points(page, 1)).toBeGreaterThan(5)
  // One question for both lines.
  const last = asked.at(-1)!
  expect(last.searchParams.get('paths')).toBe(`${SPEED}:average,${SPEED}:min,${SPEED}:max,${THROUGH_WATER}:average`)
  expect(last.searchParams.get('duration')).toBe('86400')
  expect(last.searchParams.get('resolution')).toBe('720')
  // The second line is told from the first without its color.
  await expect(page.locator('main [data-graph]')).toHaveAttribute('data-graph', 'vertical')
  await expect(line(page, 0)).not.toHaveAttribute('stroke-dasharray')
  await expect(line(page, 1)).toHaveAttribute('stroke-dasharray')
  const posted = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes(`${HOME}/pages`)
  )
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
  expect((await posted).ok()).toBe(true)
  const saved = (await (await admin.get(`${APP_DATA}/user/${HOME}/pages`)).json()) as {
    items: { widget?: string; paths?: object; options?: object }[]
  }[]
  const graph = saved.flatMap(({ items }) => items).find(({ widget }) => widget === 'graph')!
  expect(graph.paths).toEqual({ value: { path: SPEED }, value2: { path: THROUGH_WATER } })
  expect(graph.options).toEqual({ span: 86_400, direction: 'vertical' })
})

test('takes a line away again', async ({ page }) => {
  const items = [
    {
      type: 'widget',
      id: 'g1',
      widget: 'graph',
      size: '2x2',
      paths: { value: { path: SPEED }, value2: { path: THROUGH_WATER } }
    }
  ]
  await admin.post(`${APP_DATA}/user/${HOME}/pages`, { data: [{ items }] })
  await page.goto('./')
  await expect(lines(page)).toHaveCount(2)
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: /^Arrange / }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await settings(page)
    .getByRole('button', { name: /^Remove / })
    .click()
  await settings(page).getByRole('button', { name: 'Save' }).click()
  await expect(lines(page)).toHaveCount(1)
})

test('keeps one line when the graph is given the value its second line has', async ({ page }) => {
  const items = [
    {
      type: 'widget',
      id: 'g1',
      widget: 'graph',
      size: '2x2',
      paths: { value: { path: SPEED }, value2: { path: THROUGH_WATER } }
    }
  ]
  await admin.post(`${APP_DATA}/user/${HOME}/pages`, { data: [{ items }] })
  await page.goto('./')
  await expect(lines(page)).toHaveCount(2)
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: /^Arrange / }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await settings(page)
    .getByRole('button', { name: /^Value/ })
    .first()
    .click()
  await settings(page).getByRole('textbox', { name: 'Search for a value' }).fill('speed through water')
  await settings(page)
    .getByRole('list', { name: 'Values' })
    .getByRole('button')
    .filter({ hasText: THROUGH_WATER })
    .click()
  await settings(page).getByRole('button', { name: 'Save' }).click()
  await expect(lines(page)).toHaveCount(1)
})

test('draws what the page has seen on a server that keeps no history, and doesn’t keep asking it', async ({ page }) => {
  await withProviders(page, [])
  let asked = 0
  await page.route('**/signalk/v2/api/history/values*', async (route) => {
    asked += 1
    await route.fulfill({ status: 501, json: { error: 'No history api provider configured' } })
  })
  const items = [{ type: 'widget', id: 'g1', widget: 'graph', size: '2x2', paths: { value: { path: SPEED } } }]
  await admin.post(`${APP_DATA}/user/${HOME}/pages`, { data: [{ items }] })
  await page.goto('./')
  await expect(lines(page)).toHaveCount(1)
  // The line starts where the page did.
  await expect.poll(() => points(page, 0)).toBe(1)
  // A page that draws before the server has said what it has asks once, and the answer is the end of it.
  expect(asked).toBeLessThanOrEqual(1)
})
