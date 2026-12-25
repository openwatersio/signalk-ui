import { expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../fixtures'

const META = '/signalk/v1/api/vessels/self/navigation/speedOverGround/meta'

let admin: APIRequestContext
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
})
test.afterEach(async () => {
  await admin.put(`${META}/zones`, { data: { value: [] } })
  await admin.delete(`${META}/zones`)
  for (const level of ['warn', 'alarm', 'emergency']) await admin.delete(`${META}/${level}Method`)
  await admin.dispose()
})

/** The sample data is always moving, so any speed is over this limit. */
async function raise(state: 'warn' | 'alarm' | 'emergency', methods: string[] = ['visual', 'sound']) {
  await admin.put(`${META}/${state}Method`, { data: { value: methods } })
  const set = await admin.put(`${META}/zones`, { data: { value: [{ lower: 0, state, message: 'Going too fast' }] } })
  expect(set.ok()).toBe(true)
}

/** Counts the tones a page starts. A note is three of them. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, { tones: 0 })
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when) {
      ;(window as unknown as { tones: number }).tones++
      start.call(this, when)
    }
  })
const tones = (page: Page) => page.evaluate(() => (window as unknown as { tones: number }).tones)

test('an alarm sounds until it is snoozed on this device, and again when asked', async ({ page }) => {
  await listen(page)
  await raise('alarm')
  await page.goto('./')
  const toast = page.getByRole('group', { name: 'Going too fast' })
  await expect.poll(() => tones(page)).toBeGreaterThan(5)
  await toast.getByRole('button', { name: 'Snooze' }).click()
  // It is quiet already, and stays in view while someone picks how long.
  const before = await tones(page)
  await page.waitForTimeout(2500)
  expect(await tones(page)).toBe(before)
  await expect(toast).toBeVisible()
  await page.getByRole('menuitem', { name: 'For 1 hour' }).click()
  await expect(toast).toHaveCount(0)
  await page.goto('#/notifications')
  const row = page.getByRole('listitem').filter({ hasText: 'Going too fast' })
  await expect(row).toContainText('Snoozed for 60 min')
  await row.getByRole('button', { name: 'Snooze' }).click()
  await page.getByRole('menuitem', { name: 'Stop snoozing' }).click()
  await expect.poll(() => tones(page)).toBeGreaterThan(before)
})

test('an emergency sounds with its sound turned off, and is snoozed for a minute', async ({ page }) => {
  await listen(page)
  await raise('emergency', ['visual'])
  await page.goto('./')
  const toast = page.getByRole('group', { name: 'Going too fast' })
  await expect.poll(() => tones(page)).toBeGreaterThan(3)
  await toast.getByRole('button', { name: 'Snooze' }).click()
  await expect(toast).toHaveCount(0)
  await page.goto('#/notifications')
  await expect(page.getByText('Snoozed for 1 min')).toBeVisible()
})

test('a warning chimes once when it arrives', async ({ page }) => {
  await listen(page)
  await page.goto('#/notifications')
  await expect(page.getByText('Nothing needs your attention')).toBeVisible()
  await raise('warn')
  // It has three notes.
  await expect.poll(() => tones(page)).toBe(9)
  await page.waitForTimeout(2500)
  expect(await tones(page)).toBe(9)
})

test('an alarm whose sound is turned off makes none', async ({ page }) => {
  await listen(page)
  await page.goto('#/notifications')
  await expect(page.getByText('Nothing needs your attention')).toBeVisible()
  await raise('alarm', ['visual'])
  await expect(page.getByText('Going too fast')).toBeVisible()
  await page.waitForTimeout(1500)
  expect(await tones(page)).toBe(0)
})

test('one of two tabs sounds, and the other when it closes', async ({ page, context }) => {
  const other = await context.newPage()
  for (const tab of [page, other]) {
    await listen(tab)
    await tab.goto('./')
    await expect(tab.getByRole('link', { name: 'Notifications' })).toBeVisible()
  }
  await raise('alarm')
  for (const tab of [page, other]) await expect(tab.getByText('Going too fast')).toBeVisible()
  const counts = async () => [await tones(page), await tones(other)]
  // One that hears of it later can take it over from the first, and then only that one goes on.
  let loud: Page[] = []
  await expect(async () => {
    const before = await counts()
    await page.waitForTimeout(4000)
    const after = await counts()
    loud = [page, other].filter((_, i) => after[i]! > before[i]!)
    expect(loud).toHaveLength(1)
  }).toPass()
  const quiet = loud[0] === page ? other : page
  const before = await tones(quiet)
  await loud[0]!.close()
  await expect.poll(() => tones(quiet)).toBeGreaterThan(before + 2)
})

test('Preferences turns sound off, sets its volume and tests it', async ({ page }) => {
  await listen(page)
  await page.goto('#/preferences')
  const volume = page.getByRole('slider', { name: 'Volume' })
  await expect(volume).toHaveValue('75')
  await volume.fill('80')
  await page.getByRole('button', { name: 'Test' }).click()
  await expect.poll(() => tones(page)).toBeGreaterThan(2)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('button', { name: 'Test' })).toBeVisible()
  await page.getByRole('switch', { name: 'Sound' }).click()
  await expect(volume).toHaveCount(0)
  await raise('alarm')
  await expect(page.getByText('Going too fast')).toBeVisible()
  const before = await tones(page)
  await page.waitForTimeout(1500)
  expect(await tones(page)).toBe(before)
  await page.reload()
  await page.getByRole('switch', { name: 'Sound' }).click()
  await expect(volume).toHaveValue('80')
  await expect.poll(() => tones(page)).toBeGreaterThan(2)
})

test('an alarm says to touch the page for sound, until someone does', async ({ page }) => {
  await listen(page)
  // Playwright counts as someone touching the page, so this holds sound back the way a browser does for a person.
  await page.addInitScript(() => {
    let isTouched = false
    addEventListener('click', () => (isTouched = true), true)
    const { resume, suspend } = AudioContext.prototype
    AudioContext.prototype.resume = function () {
      return isTouched ? resume.call(this) : Promise.reject(new Error('Not touched'))
    }
    window.AudioContext = class extends AudioContext {
      constructor() {
        super()
        void suspend.call(this)
      }
    }
  })
  await page.goto('./')
  const line = page.getByText('Alarm · touch for sound')
  await raise('alarm')
  await expect(page.getByText('Going too fast')).toBeVisible()
  await expect(line).toBeVisible()
  // The page that lists it has no toast.
  await page.goto('#/notifications')
  await expect(page.getByRole('listitem').getByText('Alarm · touch for sound')).toBeVisible()
  await page.getByRole('main').click({ position: { x: 5, y: 300 } })
  await expect(line).toHaveCount(0)
})

test('a limit’s row says that it makes no sound', async ({ page }) => {
  await raise('alarm', ['visual'])
  await page.goto('#/data/navigation/speedOverGround')
  const row = page.getByRole('link', { name: /^Going too fast.*At or above/ })
  await expect(row).toContainText('Alarm · No sound')
  await admin.put(`${META}/alarmMethod`, { data: { value: ['visual', 'sound'] } })
  await page.reload()
  await expect(row).toContainText('Alarm')
  await expect(row).not.toContainText('No sound')
})

test('can be snoozed from the sign-in page that covers unsaved changes', async ({ page, context }) => {
  await listen(page)
  await raise('alarm')
  await page.goto('#/settings/priority')
  await expect(page.getByText('Going too fast')).toBeVisible()
  await page.getByLabel('Delay (seconds)').fill('30')
  await context.clearCookies()
  await page.getByRole('button', { name: 'Save' }).click()
  const signIn = page.getByRole('dialog', { name: 'Sign in to save your changes' })
  await expect(signIn).toBeVisible()
  // Anyone may be looking, so it doesn't say what is wrong.
  const toast = page.getByRole('group', { name: 'An alarm is sounding' })
  await expect(page.getByText('Going too fast')).toHaveCount(0)
  await expect(toast.getByRole('button')).toHaveCount(1)
  await toast.getByRole('button', { name: 'Snooze' }).click()
  await page.getByRole('menuitem', { name: 'For 5 minutes' }).click()
  await expect(toast).toHaveCount(0)
  const before = await tones(page)
  await page.waitForTimeout(2500)
  expect(await tones(page)).toBe(before)
  // Still quiet once they are back.
  await signIn.getByLabel('Password').fill('admin')
  await signIn.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Delay (seconds)')).toHaveValue('30')
  await expect(page.getByText('Going too fast')).toHaveCount(0)
})
