import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const APP_DATA = '/signalk/v1/applicationData'
const KNOWN = ['Freeboard-SK', 'Instrument Panel', 'KIP']

/** The known apps on the Dashboard, in the order they show. Other specs install and remove others. */
const order = async (page: Page) =>
  (await page.locator('main ul > li').allInnerTexts()).map((name) => name.trim()).filter((name) => KNOWN.includes(name))

// Owned by the hooks, so the server is put back even when a test times out.
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global'])
    await admin.post(`${APP_DATA}/${scope}/signalk-ui/1.0.0/dashboard`, { data: {} })
  await admin.delete('/skServer/security/users/crew')
}
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: 'test-results/signed-in.json' })
  await forget()
})
test.afterEach(async () => {
  await forget()
  await admin.dispose()
})

// Apps wiggle while editing, and a click waits for its target to hold still.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** Touches an app while editing, and picks from its menu. */
const arrange = async (page: Page, app: string, action: string) => {
  await page.getByRole('button', { name: `Arrange ${app}` }).click()
  await page
    .getByRole('menu', { name: `Arrange ${app}` })
    .getByRole('menuitem', { name: action })
    .click()
  // A person can't touch the next thing before the menu has gone.
  await expect(page.getByRole('menu')).toHaveCount(0)
}

/** Done asks an admin who the change is for. */
const done = async (page: Page) => {
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
}

const edit = async (page: Page) => {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit the Dashboard' }).click()
}

test('arranges the Dashboard without dragging, and keeps it', async ({ page }) => {
  await page.goto('./')
  await expect.poll(() => order(page)).toEqual(KNOWN)
  await edit(page)
  await arrange(page, 'KIP', 'Move earlier')
  await expect.poll(() => order(page)).toEqual(['Freeboard-SK', 'KIP', 'Instrument Panel'])
  await arrange(page, 'Freeboard-SK', 'Remove from the Dashboard')
  await done(page)
  await expect.poll(() => order(page)).toEqual(['KIP', 'Instrument Panel'])

  await page.reload()
  await expect.poll(() => order(page)).toEqual(['KIP', 'Instrument Panel'])
  // Removing an app only takes it off the Dashboard.
  await page.goto('#/apps/%40signalk%2Ffreeboard-sk')
  await expect(page.locator('iframe[title="Freeboard-SK"]')).toBeVisible()

  await page.goto('./')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Undo my changes' }).click()
  await expect.poll(() => order(page)).toEqual(KNOWN)
})

test('drags an app to a new place', async ({ page }) => {
  await page.goto('./')
  await edit(page)
  const from = (await page.getByRole('button', { name: 'Arrange KIP' }).boundingBox())!
  const to = (await page.getByRole('button', { name: 'Arrange Freeboard-SK' }).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect.poll(() => order(page)).toEqual(['KIP', 'Freeboard-SK', 'Instrument Panel'])
  // Letting go doesn't open the menu of the app underneath.
  await expect(page.getByRole('menu')).toHaveCount(0)

  // Clicks are ignored for a moment after a drop, sooner than a person could make one.
  await page.waitForTimeout(100)
  // The corner of each app takes it off.
  await page.getByRole('button', { name: 'Remove App Dock' }).click()
  await expect(page.getByRole('button', { name: 'Arrange App Dock' })).toHaveCount(0)

  // Nothing is saved until Done.
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect.poll(() => order(page)).toEqual(KNOWN)
  await page.reload()
  await expect.poll(() => order(page)).toEqual(KNOWN)
})

test('the launcher finds every app, puts one back, and lists the last used first', async ({ page }) => {
  await page.goto('./')
  await edit(page)
  await arrange(page, 'KIP', 'Remove from the Dashboard')
  await done(page)
  await expect(page.getByRole('link', { name: 'KIP' })).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+k')
  const launcher = page.getByRole('dialog', { name: 'Apps' })
  await launcher.getByLabel('Search apps').fill('ki')
  await expect(launcher.getByRole('link')).toHaveText(['KIP'])
  const onDashboard = launcher.getByRole('button', { name: 'KIP on the Dashboard' })
  await expect(onDashboard).toHaveAttribute('aria-pressed', 'false')
  await onDashboard.click()
  await expect(onDashboard).toHaveAttribute('aria-pressed', 'true')
  await launcher.getByLabel('Search apps').press('Enter')
  await expect(page.locator('iframe[title="KIP"]')).toBeVisible()

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dashboard' }).click()
  await expect.poll(() => order(page)).toEqual(['Freeboard-SK', 'Instrument Panel', 'KIP'])
  await page.getByRole('button', { name: 'Find an app' }).click()
  await expect(launcher.getByRole('link').first()).toHaveText('KIP')
  await launcher.getByRole('button', { name: 'Name', exact: true }).click()
  await expect(launcher.getByRole('link').first()).not.toHaveText('KIP')
})

test('an admin sets what everyone starts from, and someone who can’t save keeps their own in the browser', async ({
  page,
  browser
}) => {
  await page.goto('./')
  await edit(page)
  await arrange(page, 'Instrument Panel', 'Remove from the Dashboard')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for everyone' }).click()
  await expect(page.getByText('Everyone starts from this Dashboard now')).toBeVisible()
  // The admin follows the boat's Dashboard too, with nothing of their own over it.
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Undo my changes' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await admin.post('/skServer/security/users/crew', { data: { type: 'readonly', password: 'crew-password' } })
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const crew = await context.newPage()
  const refused: string[] = []
  crew.on('response', (response) => response.status() >= 400 && refused.push(response.url()))
  await crew.goto('./')
  await crew.getByLabel('User name').fill('crew')
  await crew.getByLabel('Password').fill('crew-password')
  await crew.getByRole('button', { name: 'Sign in' }).click()
  await expect.poll(() => order(crew)).toEqual(['Freeboard-SK', 'KIP'])

  await edit(crew)
  await arrange(crew, 'KIP', 'Move earlier')
  await crew.getByRole('button', { name: 'Done' }).click()
  await crew.reload()
  await expect.poll(() => order(crew)).toEqual(['KIP', 'Freeboard-SK'])
  expect(refused.filter((url) => url.includes('applicationData'))).toEqual([])
  await context.close()
})

test('an edit isn’t lost to Escape or to leaving the page', async ({ page }) => {
  await page.goto('./')
  await edit(page)
  // With nothing changed, Escape leaves editing.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0)

  await edit(page)
  await arrange(page, 'KIP', 'Remove from the Dashboard')
  await page.getByRole('button', { name: 'Add apps' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Apps' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => order(page)).toEqual(['Freeboard-SK', 'Instrument Panel'])

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Data' }).click()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect.poll(() => order(page)).toEqual(KNOWN)
})

test('undoes an arrangement that another device already undid', async ({ page }) => {
  await page.goto('./')
  await edit(page)
  await arrange(page, 'KIP', 'Move earlier')
  await done(page)
  await expect.poll(() => order(page)).toEqual(['Freeboard-SK', 'KIP', 'Instrument Panel'])
  await admin.post(`${APP_DATA}/user/signalk-ui/1.0.0/dashboard`, { data: {} })

  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Undo my changes' }).click()
  await expect.poll(() => order(page)).toEqual(KNOWN)
  await expect(page.getByText('Couldn’t save your Dashboard')).toHaveCount(0)
  await page.reload()
  await expect.poll(() => order(page)).toEqual(KNOWN)
})

test('can’t be edited before what was saved has loaded', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(`**${APP_DATA}/user/**`, async (route) => {
    await held
    await route.continue()
  })
  await page.goto('./')
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Edit the Dashboard' })).toBeDisabled()
  await page.keyboard.press('Escape')
  release()
  await expect.poll(() => order(page)).toEqual(KNOWN)
  await edit(page)
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
})

test('shows every app when the boat’s layout can’t be read', async ({ page }) => {
  await page.route(`**${APP_DATA}/global/**`, (route) => route.fulfill({ status: 500, body: 'no' }))
  await page.goto('./')
  await expect.poll(() => order(page)).toEqual(KNOWN)
  // Saving what shows would replace a layout nobody could see.
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Edit the Dashboard' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Find an app' }).click()
  await expect(page.getByRole('link', { name: 'KIP' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'KIP on the Dashboard' })).toHaveCount(0)
})

test('says so when someone’s own layout can’t be read', async ({ page }) => {
  let isBroken = true
  await page.route(`**${APP_DATA}/user/**`, (route) =>
    isBroken ? route.fulfill({ status: 500, body: 'no' }) : route.continue()
  )
  await page.goto('./')
  await expect(page.getByText('Couldn’t load your Dashboard')).toBeVisible()
  isBroken = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(() => order(page)).toEqual(KNOWN)
})
