import { expect, SIGNED_IN, test, type APIRequestContext, type Browser } from '../fixtures'
import { report } from '../report'

const META = '/signalk/v1/api/vessels/self/navigation/speedOverGround/meta'
const stranger = (browser: Browser) => browser.newContext({ storageState: { cookies: [], origins: [] } })

// Owned by the hooks, so the server is put back even when a test times out.
let admin: APIRequestContext
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await admin.delete('/skServer/security/users/watch')
  // The sample data is always moving, so any speed is over this limit.
  await admin.put(`${META}/alarmMethod`, { data: { value: ['visual', 'sound'] } })
  const set = await admin.put(`${META}/zones`, {
    data: { value: [{ lower: 0, state: 'alarm', message: 'Going too fast' }] }
  })
  expect(set.ok()).toBe(true)
})
/** Signal K only ends a limit's notification for an empty list, not when the limits are removed. */
const removeLimits = async () => {
  await admin.put(`${META}/zones`, { data: { value: [] } })
  await admin.delete(`${META}/zones`)
}
test.afterEach(async () => {
  await removeLimits()
  await admin.delete(`${META}/alarmMethod`)
  await admin.delete('/skServer/security/users/watch')
  await admin.dispose()
})

test('lists what the boat needs, and an answer on one screen reaches the others', async ({ page, context }) => {
  await page.goto('./')
  await page.getByRole('link', { name: /^Notifications, \d+ waiting/ }).click()
  const list = page.getByRole('main')
  const item = list.getByRole('listitem').filter({ hasText: 'Going too fast' })
  await expect(item.getByRole('img', { name: 'Alarm' })).toBeVisible()
  await expect(item.getByText(/^Alarm · (just now|\d+ s ago)$/)).toBeVisible()

  // A second screen shows it on the value it's about, and in the list that leads there.
  const other = await context.newPage()
  await other.goto('#/data/navigation')
  const row = other.getByRole('link', { name: /^Speed over ground/ })
  await expect(row.getByRole('img', { name: 'Alarm' })).toBeVisible()
  await row.click()
  const card = other.getByRole('group', { name: 'Notification' })
  await expect(card.getByText('Going too fast')).toBeVisible()

  // Another app can silence it, which isn't an answer.
  expect((await admin.post('/signalk/v2/api/notifications/silenceAll')).ok()).toBe(true)
  await expect(item.getByText('Alarm · silenced')).toBeVisible()
  await expect(card.getByText('Alarm · silenced')).toBeVisible()

  await card.getByRole('button', { name: 'Acknowledge' }).click()
  await expect(card.getByText(/^Alarm · acknowledged/)).toBeVisible()
  await expect(item.getByText(/^Alarm · acknowledged/)).toBeVisible()
  await expect(item.getByRole('button')).toHaveCount(0)
  // Acknowledged, it no longer marks the row.
  await expect(row.getByRole('img', { name: 'Alarm' })).toHaveCount(0)

  // It leads to the value, and goes when the condition ends.
  await item.getByRole('link', { name: /Going too fast/ }).click()
  await expect(page).toHaveURL(/#\/data\/navigation\/speedOverGround/)
  await expect(page.getByRole('group', { name: 'Notification' })).toBeVisible()
  await removeLimits()
  await expect(page.getByRole('group', { name: 'Notification' })).toHaveCount(0)
  await expect(card).toHaveCount(0)
})

test('a limit without a message is told in the units its value is shown in', async ({ page }) => {
  const set = await admin.put(`${META}/zones`, { data: { value: [{ lower: 0, upper: 1000, state: 'alarm' }] } })
  expect(set.ok()).toBe(true)
  await page.goto('#/notifications')
  const list = page.getByRole('main')
  await expect(list.getByText('Speed over ground between 0.0 kn and 1943.8 kn')).toBeVisible()
  await list.getByRole('link', { name: /Speed over ground between/ }).click()
  await expect(page.getByRole('group', { name: 'Notification' })).toContainText(
    'Speed over ground between 0.0 kn and 1943.8 kn'
  )
})

test('someone who can only look sees it, and can’t answer it', async ({ browser }) => {
  const made = await admin.post('/skServer/security/users/watch', {
    data: { type: 'readonly', password: 'watch-password' }
  })
  expect(made.ok()).toBe(true)
  const context = await stranger(browser)
  const page = await context.newPage()
  await page.goto('./')
  await page.getByLabel('Username').fill('watch')
  await page.getByLabel('Password').fill('watch-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: /^Notifications, 1 waiting/ }).click()
  const list = page.getByRole('main')
  await expect(list.getByText('Going too fast')).toBeVisible()
  await expect(list.getByRole('list').getByRole('button')).toHaveCount(0)
  await context.close()
})

test('opens what a notification is about when a part of its path has a slash in it', async ({ page }) => {
  const about = 'notifications.environment.inside.mast/head.temperature'
  await page.goto('./')
  await report(page, { [about]: { state: 'warn', method: ['visual'], message: 'Mast head is hot' } })
  try {
    await page.goto('#/notifications')
    await page.getByRole('main').getByRole('link').filter({ hasText: 'Mast head is hot' }).click()
    // The slash stays in its own step of the address, and the page is that value's.
    await expect(page).toHaveURL(/#\/data\/environment\/inside\/mast%2Fhead\/temperature$/)
    await expect(page.getByRole('main')).toContainText('Mast head is hot')
    await expect(page.getByRole('main').getByText('Nothing is reporting this')).toHaveCount(0)
    // The address alone leads there too.
    await page.reload()
    await expect(page.getByRole('main')).toContainText('Mast head is hot')
    await expect(page.getByRole('main').getByText('Nothing is reporting this')).toHaveCount(0)
  } finally {
    await report(page, { [about]: { state: 'normal', method: [], message: '' } })
  }
})
