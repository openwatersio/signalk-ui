import { expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../fixtures'

const APP_DATA = '/signalk/v1/applicationData'
const HOME = 'signalk-ui/1.0.0/home'
const SELF = '/signalk/v1/api/vessels/self'
// What test/switch-plugin takes a write for: at once, after a while, and not at all.
const LIGHT = 'electrical.switches.cabinLight.state'
const WINDLASS = 'electrical.switches.windlass.state'
const HORN = 'electrical.switches.horn.state'

let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(`${APP_DATA}/${scope}/${HOME}`, { data: {} })
}
const reported = async (path: string) =>
  (await (await admin.get(`${SELF}/${path.replaceAll('.', '/')}/value`)).json()) as unknown
/** Home with one switch on it, as though someone had added it. */
const open = async (page: Page, path: string, size = '2x1') => {
  const items = [{ type: 'widget', id: 'w1', widget: 'switch', size, paths: { value: { path } } }]
  expect((await admin.post(`${APP_DATA}/user/${HOME}/pages`, { data: [{ items }] })).ok()).toBe(true)
  await page.goto('./')
  const control = page.getByRole('switch')
  await expect(control).toHaveAttribute('aria-checked', 'false')
  return control
}

test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await forget()
})
test.afterEach(async () => {
  for (const path of [LIGHT, WINDLASS])
    await expect
      .poll(async () => {
        await admin.put(`${SELF}/${path.replaceAll('.', '/')}`, { data: { value: false } })
        return reported(path)
      })
      .toBe(false)
  await forget()
  await admin.dispose()
})

// Tiles wiggle while editing, and a click waits for its target to hold still.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

for (const size of ['1x1', '2x1', '1x2', '2x2'])
  test(`turns something on and off again from a ${size} tile, and stays on Home`, async ({ page }) => {
    const control = await open(page, LIGHT, size)
    await expect(page.getByText('Off', { exact: true })).toBeVisible()
    await control.click()
    await expect(control).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByText('On', { exact: true })).toBeVisible()
    expect(await reported(LIGHT)).toBe(true)
    await control.click()
    await expect(control).toHaveAttribute('aria-checked', 'false')
    expect(await reported(LIGHT)).toBe(false)
    await expect(page).toHaveURL(/\/ui\/(#\/)?$/)
    // Nothing is said about a write that worked.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
  })

test('has room for a finger at every size', async ({ page }) => {
  for (const size of ['1x1', '2x1', '1x2', '2x2']) {
    const control = await open(page, LIGHT, size)
    const box = (await control.boundingBox())!
    // Just outside what is drawn, above and beside it, is still the switch.
    await page.mouse.click(box.x + box.width / 2, box.y - 6)
    await expect(control, size).toHaveAttribute('aria-checked', 'true')
    await page.mouse.click(box.x - 6, box.y + box.height / 2)
    await expect(control, size).toHaveAttribute('aria-checked', 'false')
    await expect(page).toHaveURL(/\/ui\/(#\/)?$/)
  }
})

for (const look of ['light', 'dark'] as const)
  test.describe(`in the ${look} look, over Home’s photo`, () => {
    test.use({ colorScheme: look })

    test('has a thumb that can be seen, on and off', async ({ page }) => {
      const control = await open(page, LIGHT, '2x1')
      const colors = () =>
        control.evaluate((element) =>
          [element, element.firstElementChild!].map((each) => getComputedStyle(each).backgroundColor)
        )
      for (const checked of ['false', 'true']) {
        await expect(control).toHaveAttribute('aria-checked', checked)
        await expect(control).not.toHaveAttribute('aria-busy', 'true')
        const [track, thumb] = await colors()
        // A color with nothing in it, or the track's own, is a thumb nobody sees.
        expect(thumb, checked).not.toMatch(/, 0\)$|^transparent$/)
        expect(thumb, checked).not.toBe(track)
        await control.click()
      }
    })
  })

test('shows what the boat reports while a write is on its way, and takes no second touch', async ({ page }) => {
  let writes = 0
  await page.route(`**${SELF}/electrical/switches/windlass/state`, (route) => {
    if (route.request().method() === 'PUT') writes++
    return route.continue()
  })
  const control = await open(page, WINDLASS)
  await control.click()
  await expect(control).toHaveAttribute('aria-busy', 'true')
  await expect(control).toHaveAttribute('aria-checked', 'false')
  await control.click()
  await expect(control).toHaveAttribute('aria-checked', 'true')
  await expect(control).not.toHaveAttribute('aria-busy')
  expect(writes).toBe(1)
})

test('says why when a write fails, and still shows what the boat reports', async ({ page }) => {
  const control = await open(page, HORN)
  await control.click()
  await expect(page.getByText('Couldn’t change it')).toBeVisible()
  await expect(page.getByText('The relay did not answer')).toBeVisible()
  await expect(control).toHaveAttribute('aria-checked', 'false')
  await expect(control).not.toHaveAttribute('aria-busy')
})

test('opens the value in Data from the rest of the tile', async ({ page }) => {
  await open(page, LIGHT, '2x2')
  await page.locator('[data-widget="switch"]').click({ position: { x: 20, y: 60 } })
  await expect(page).toHaveURL(/#\/data\/.*cabinLight/)
  expect(await reported(LIGHT)).toBe(false)
})

test('writes nothing while Home is being arranged', async ({ page }) => {
  const control = await open(page, LIGHT)
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  const box = (await control.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  // The tile's own menu, once the page's has closed.
  await expect(page.getByRole('menu').filter({ has: page.getByRole('menuitem', { name: 'Settings' }) })).toBeVisible()
  expect(await reported(LIGHT)).toBe(false)
})

test('offers only what Signal K says can be written, and adds the one chosen', async ({ page }) => {
  await page.goto('./')
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Add', exact: true })
    .getByRole('list', { name: 'Widgets' })
    .getByRole('button', { name: /^Switch/ })
    .click()
  const settings = page.getByRole('dialog', { name: 'Widget settings' })
  // Four sizes are two to a row: the narrow ones over each other, and the wide ones beside them.
  const boxOf = async (name: string) => (await settings.getByRole('button', { name, exact: true }).boundingBox())!
  const small = await boxOf('Small')
  const wide = await boxOf('Wide')
  const tall = await boxOf('Tall')
  const large = await boxOf('Large')
  expect(tall.y).toBeGreaterThan(small.y + small.height - 1)
  expect(tall.x + tall.width / 2).toBeCloseTo(small.x + small.width / 2, 0)
  expect(large.x + large.width / 2).toBeCloseTo(wide.x + wide.width / 2, 0)
  expect(wide.x).toBeGreaterThan(small.x + small.width - 1)
  expect(large.y + large.height).toBeCloseTo(tall.y + tall.height, 0)
  await settings.getByRole('button', { name: /^Value/ }).click()
  const values = settings.getByRole('list', { name: 'Values' }).getByRole('button')
  // The sample boat reports plenty that is true or false, and no other of it takes a write.
  await expect(values).toHaveCount(3)
  await values.filter({ hasText: LIGHT }).click()
  await settings.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
})
