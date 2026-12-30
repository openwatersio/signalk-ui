import { expect, SIGNED_IN, test, type APIRequestContext, type Browser, type Locator } from '../fixtures'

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

test('one that Signal K says can be cleared goes from every screen, once it was acknowledged', async ({
  page,
  context
}) => {
  const api = '/signalk/v2/api/notifications'
  const raised = await admin.post(api, {
    data: { state: 'alarm', message: 'Collision danger', path: 'navigation.collision' }
  })
  const { id } = (await raised.json()) as { id: string }
  try {
    await page.goto('#/notifications')
    const items = page.getByRole('main').getByRole('listitem')
    const collision = items.filter({ hasText: 'Collision danger' })
    const clear = collision.getByRole('button', { name: 'Clear' })
    const other = await context.newPage()
    await other.goto('#/data/navigation/collision')
    const card = other.getByRole('group', { name: 'Notification' })
    await expect(card.getByRole('button', { name: 'Acknowledge' })).toBeVisible()
    await expect(clear).toHaveCount(0)

    await collision.getByRole('button', { name: 'Acknowledge' }).click()
    await expect(clear).toBeVisible()
    await expect(card.getByRole('button')).toHaveAccessibleName('Clear')

    // A press in the second after it appears does nothing, so it may take another.
    await expect(async () => {
      // It can go between two tries, when the server is slow to say so.
      if (await clear.isVisible()) await clear.click({ timeout: 500 })
      await expect(collision).toHaveCount(0, { timeout: 500 })
    }).toPass()
    await expect(card).toHaveCount(0)

    await expect(items.filter({ hasText: 'Going too fast' })).toBeVisible()
  } finally {
    await admin.delete(`${api}/${id}`)
  }
})

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } })

  test('a swipe clears one, and the menu clears the rest that were acknowledged', async ({ page }) => {
    const api = '/signalk/v2/api/notifications'
    const ids: string[] = []
    const raise = async (message: string, path: string) => {
      const raised = await admin.post(api, { data: { state: 'warn', message, path } })
      const { id } = (await raised.json()) as { id: string }
      ids.push(id)
      expect((await admin.post(`${api}/${id}/acknowledge`)).ok()).toBe(true)
    }
    try {
      await raise('Collision danger', 'navigation.collision')
      await raise('Freezer door is open', 'environment.inside.freezer')
      await raise('Hatch is open', 'environment.inside.hatch')
      await page.goto('#/notifications')
      const items = page.getByRole('main').getByRole('listitem')
      const collision = items.filter({ hasText: 'Collision danger' })
      // Out of sight, and there for a keyboard.
      const clear = collision.getByRole('button', { name: 'Clear' })
      await expect(clear.locator('..')).toHaveCSS('clip-path', 'inset(50%)')
      await clear.focus()
      await expect(clear).toBeInViewport({ ratio: 1 })
      await clear.blur()

      const finger = await page.context().newCDPSession(page)
      const touch = (type: string, at: [number, number][]) =>
        finger.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) } as never)
      const swipe = async (item: Locator, to: number) => {
        const { x, y, width, height } = (await item.boundingBox())!
        const [from, down] = [x + width - 40, y + height / 2]
        await touch('touchStart', [[from, down]])
        for (let step = 1; step <= 10; step++) await touch('touchMove', [[from - (to * step) / 10, down]])
        await touch('touchEnd', [])
      }
      await swipe(collision, 80)
      await expect(collision.locator('[data-behind]')).toHaveText('Clear')
      await swipe(collision, 220)
      await expect(collision).toHaveCount(0)
      // It opened nothing.
      await expect(page).toHaveURL(/#\/notifications$/)

      await page.getByRole('main').getByRole('button', { name: 'More' }).click()
      await page.getByRole('menuitem', { name: 'Clear all' }).click()
      await expect(items.filter({ hasText: 'is open' })).toHaveCount(0)
      await expect(page.getByRole('main').getByRole('button', { name: 'More' })).toHaveCount(0)
      const limit = items.filter({ hasText: 'Going too fast' })
      await expect(limit).toBeVisible()

      // One that ended goes the same ways.
      await removeLimits()
      await expect(limit).toContainText('ended')
      await swipe(limit, 220)
      await expect(limit).toHaveCount(0)
    } finally {
      for (const id of ids) await admin.delete(`${api}/${id}`)
    }
  })
})

test('one that ended before anyone acknowledged it stays in the list until it is cleared', async ({ page }) => {
  await page.goto('#/notifications')
  const item = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Going too fast' })
  await expect(item.getByRole('button', { name: 'Acknowledge' })).toBeVisible()
  await removeLimits()
  await expect(item.getByText(/^Alarm · ended (just now|\d+ s ago)$/)).toBeVisible()
  await expect(item.getByRole('button')).toHaveAccessibleName('Clear')
  await expect(item.getByRole('link')).toHaveAttribute('href', /navigation\/speedOverGround$/)
  // Nothing waits, so the menu counts nothing.
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible()
  // A press just after it ended was meant for Acknowledge.
  await expect(async () => {
    await item.getByRole('button', { name: 'Clear' }).click({ timeout: 500 })
    await expect(item).toHaveCount(0, { timeout: 500 })
  }).toPass()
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
  // One that ended is only on this device's list, so anyone can clear it.
  await removeLimits()
  await expect(list.getByText(/^Alarm · ended/)).toBeVisible()
  await list.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Clear all' }).click()
  await expect(list.getByText('Going too fast')).toHaveCount(0)
  await context.close()
})
