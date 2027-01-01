import { expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../fixtures'

const HOME = '/signalk/v1/applicationData/user/signalk-ui/1.0.0/home'
const ICONS = 96

let admin: APIRequestContext
const seed = async (...names: string[]) => {
  const pages = names.map((name, at) => ({ id: `d${at}`, name, items: [{ type: 'app', id: '@mxtommy/kip' }] }))
  expect((await admin.post(`${HOME}/pages`, { data: pages })).ok()).toBe(true)
}
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await seed('Home', 'Sailing', 'Tanks')
})
test.afterEach(async () => {
  await admin.post(HOME, { data: {} })
  await admin.dispose()
})

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const place = (page: Page, name: string) => menu(page).getByRole('link', { name, exact: true })
const hasWidth = (page: Page, width: number) =>
  expect.poll(async () => Math.round((await menu(page).boundingBox())!.width)).toBe(width)

test('it is icons with small names on every wider screen, and beside an open app', async ({ page }) => {
  await page.goto('./')
  await expect(place(page, 'Tanks')).toBeVisible()
  for (const [width, height] of [
    [820, 1180],
    [1180, 820],
    [1920, 1080]
  ]) {
    await page.setViewportSize({ width: width!, height: height! })
    await hasWidth(page, ICONS)
  }
  await page.goto('./#/apps/%40mxtommy%2Fkip')
  await expect(place(page, 'Tanks')).toBeVisible()
  await hasWidth(page, ICONS)
})

test('Notifications stays in sight under more places than there is room for', async ({ page }) => {
  await seed(...Array.from({ length: 8 }, (_, at) => `Dash ${at}`))
  await page.setViewportSize({ width: 1180, height: 600 })
  await page.goto('./')
  await expect(place(page, 'Dash 3')).toBeVisible()
  await expect(place(page, 'Data')).not.toBeInViewport()
  for (const name of ['Notifications', 'Settings']) await expect(place(page, name)).toBeInViewport({ ratio: 1 })
  await place(page, 'Data').click()
  await expect(page).toHaveURL(/#\/data/)
})
