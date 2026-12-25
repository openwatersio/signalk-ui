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

/** Counts the tones a page starts, by the shape of their wave: square for alarms, and triangle for chimes. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const tones: Record<string, number> = { square: 0, triangle: 0 }
    Object.assign(window, { tones })
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when) {
      tones[this.type] = (tones[this.type] ?? 0) + 1
      start.call(this, when)
    }
  })
const tones = (page: Page) => page.evaluate(() => (window as unknown as { tones: Record<string, number> }).tones)

test('an alarm sounds until this device is quieted, and again when asked', async ({ page }) => {
  await listen(page)
  await raise('alarm')
  await page.goto('./')
  await expect(page.getByText('An alarm is sounding')).toBeVisible()
  await expect.poll(async () => (await tones(page)).square).toBeGreaterThan(5)
  await page.getByRole('button', { name: 'Quiet this device' }).click()
  await expect(page.getByText('Quiet on this device for 5 min')).toBeVisible()
  const { square } = await tones(page)
  await page.waitForTimeout(2500)
  expect((await tones(page)).square).toBe(square)
  await page.getByRole('button', { name: 'Sound again' }).click()
  await expect.poll(async () => (await tones(page)).square).toBeGreaterThan(square!)
  // An answer ends it for every device.
  await page.getByRole('button', { name: 'Acknowledge' }).click()
  await expect(page.getByRole('button', { name: 'Quiet this device' })).toHaveCount(0)
})

test('an emergency sounds with its sound turned off, and is quieted for a minute', async ({ page }) => {
  await listen(page)
  await raise('emergency', ['visual'])
  await page.goto('./')
  await expect(page.getByText('An emergency is sounding')).toBeVisible()
  await expect.poll(async () => (await tones(page)).square).toBeGreaterThan(3)
  await page.getByRole('button', { name: 'Quiet this device' }).click()
  await expect(page.getByText('Quiet on this device for 1 min')).toBeVisible()
})

test('a warning chimes once when it arrives', async ({ page }) => {
  await listen(page)
  await page.goto('#/notifications')
  await expect(page.getByText('Nothing needs your attention')).toBeVisible()
  await raise('warn')
  // It has two notes.
  await expect.poll(async () => await tones(page)).toEqual({ square: 0, triangle: 2 })
  await page.waitForTimeout(2500)
  expect(await tones(page)).toEqual({ square: 0, triangle: 2 })
})

test('an alarm whose sound is turned off makes none', async ({ page }) => {
  await listen(page)
  await page.goto('#/notifications')
  await expect(page.getByText('Nothing needs your attention')).toBeVisible()
  await raise('alarm', ['visual'])
  await expect(page.getByText('Going too fast')).toBeVisible()
  await page.waitForTimeout(1500)
  expect(await tones(page)).toEqual({ square: 0, triangle: 0 })
})

test('one of two tabs sounds, and the other when it closes', async ({ page, context }) => {
  const other = await context.newPage()
  for (const tab of [page, other]) {
    await listen(tab)
    await tab.goto('./')
    await expect(tab.getByRole('link', { name: 'Notifications' })).toBeVisible()
  }
  await raise('alarm')
  for (const tab of [page, other]) await expect(tab.getByText('An alarm is sounding')).toBeVisible()
  const counts = async () => [(await tones(page)).square!, (await tones(other)).square!]
  await expect.poll(async () => Math.max(...(await counts()))).toBeGreaterThan(5)
  expect(Math.min(...(await counts()))).toBe(0)
  const [quiet, loud] = (await counts())[0] === 0 ? [page, other] : [other, page]
  await loud!.close()
  await expect.poll(async () => (await tones(quiet!)).square).toBeGreaterThan(2)
})

test('Preferences turns sound off, sets its volume and tests it', async ({ page }) => {
  await listen(page)
  await page.goto('#/preferences')
  const volume = page.getByRole('slider', { name: 'Volume' })
  await expect(volume).toHaveValue('60')
  await volume.fill('80')
  await page.getByRole('button', { name: 'Test' }).click()
  await expect.poll(async () => (await tones(page)).square).toBeGreaterThan(2)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('button', { name: 'Test' })).toBeVisible()
  await page.getByRole('switch', { name: 'Sound' }).click()
  await expect(volume).toHaveCount(0)
  await raise('alarm')
  await expect(page.getByText('Going too fast')).toBeVisible()
  await page.waitForTimeout(1000)
  await expect(page.getByText('An alarm is sounding')).toHaveCount(0)
  await page.reload()
  await page.getByRole('switch', { name: 'Sound' }).click()
  await expect(volume).toHaveValue('80')
  await expect(page.getByText('An alarm is sounding')).toBeVisible()
})

test('says that sound is off only until the page is touched', async ({ page }) => {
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
  const line = page.getByText('Sound is off until you touch the screen')
  await expect(line).toBeVisible()
  await raise('alarm')
  await expect(page.getByText('Going too fast')).toBeVisible()
  await expect(line).toBeVisible()
  await page.getByRole('main').click({ position: { x: 5, y: 300 } })
  await expect(line).toHaveCount(0)
  await expect(page.getByText('An alarm is sounding')).toBeVisible()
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

test('can be quieted from the sign-in page that covers unsaved changes', async ({ page, context }) => {
  await listen(page)
  await raise('alarm')
  await page.goto('#/settings/priority')
  await expect(page.getByText('An alarm is sounding')).toBeVisible()
  await page.getByLabel('Delay (seconds)').fill('30')
  await context.clearCookies()
  await page.getByRole('button', { name: 'Save' }).click()
  const signIn = page.getByRole('dialog', { name: 'Sign in to save your changes' })
  await signIn.getByRole('button', { name: 'Quiet this device' }).click()
  const { square } = await tones(page)
  await page.waitForTimeout(2500)
  expect((await tones(page)).square).toBe(square)
  // Still quiet once they are back.
  await signIn.getByLabel('Password').fill('admin')
  await signIn.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Delay (seconds)')).toHaveValue('30')
  await expect(page.getByRole('button', { name: 'Sound again' })).toBeVisible()
})
