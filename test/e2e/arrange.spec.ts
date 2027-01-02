import { expect, SIGNED_IN, stubPhotos, test, type APIRequestContext, type Page } from '../fixtures'

const APP_DATA = '/signalk/v1/applicationData'
const KNOWN = ['Freeboard-SK', 'Instrument Panel', 'KIP']

/** The known apps on Home, in the order they show. Other specs install and remove others. */
const order = async (page: Page) =>
  (await page.locator('main ul > li').allInnerTexts()).map((name) => name.trim()).filter((name) => KNOWN.includes(name))

// Owned by the hooks, so the server is put back even when a test times out.
let admin: APIRequestContext
const forget = async () => {
  for (const scope of ['user', 'global']) await admin.post(`${APP_DATA}/${scope}/signalk-ui/1.0.0/home`, { data: {} })
  await admin.delete('/skServer/security/users/crew')
}
test.beforeEach(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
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
  await expect(page.locator('[role=menu]')).toHaveCount(0)
}

/** Moves an app a step from its menu, which stays open for the next one. */
const step = async (page: Page, app: string, name: string) => {
  await page.getByRole('button', { name: `Arrange ${app}` }).click()
  const menu = page.getByRole('menu', { name: `Arrange ${app}` })
  await menu.getByRole('menuitem', { name }).click()
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[role=menu]')).toHaveCount(0)
}

/** Done asks an admin who the change is for. */
const done = async (page: Page) => {
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for me' }).click()
}

const edit = async (page: Page) => {
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
}

test('arranges Home without dragging, and keeps it', async ({ page }) => {
  await page.goto('./')
  await expect.poll(() => order(page)).toEqual(KNOWN)
  await edit(page)
  // An icon has one size, so nothing offers another.
  await expect(page.getByRole('listitem').filter({ hasText: 'KIP' }).locator('[data-resize]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Arrange KIP' }).click()
  await expect(page.getByRole('menuitem', { name: 'Move left' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Wider' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('[role=menu]')).toHaveCount(0)
  await step(page, 'KIP', 'Move left')
  await expect.poll(() => order(page)).toEqual(['Freeboard-SK', 'KIP', 'Instrument Panel'])
  await arrange(page, 'Freeboard-SK', 'Remove from this dashboard')
  await done(page)
  await expect.poll(() => order(page)).toEqual(['KIP', 'Instrument Panel'])

  await page.reload()
  await expect.poll(() => order(page)).toEqual(['KIP', 'Instrument Panel'])
  // Removing an app only takes it off Home.
  await page.goto('#/apps/%40signalk%2Ffreeboard-sk')
  await expect(page.locator('iframe[title="Freeboard-SK"]')).toBeVisible()

  await page.goto('./')
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Undo my changes' }).click()
  await expect.poll(() => order(page)).toEqual(KNOWN)
})

test('drags an app onto another, and they trade places', async ({ page }) => {
  await page.goto('./')
  await edit(page)
  const from = (await page.getByRole('button', { name: 'Arrange KIP' }).boundingBox())!
  const to = (await page.getByRole('button', { name: 'Arrange Freeboard-SK' }).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect.poll(() => order(page)).toEqual(['KIP', 'Instrument Panel', 'Freeboard-SK'])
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
  await arrange(page, 'KIP', 'Remove from this dashboard')
  await done(page)
  await expect(page.getByRole('link', { name: 'KIP' })).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+k')
  const launcher = page.getByRole('dialog', { name: 'Search' })
  await launcher.getByLabel('Search apps and dashboards').fill('ki')
  await expect(launcher.getByRole('link')).toHaveText(['KIP'])
  const onHome = launcher.getByRole('button', { name: 'KIP on this dashboard' })
  await expect(onHome).toHaveAttribute('aria-pressed', 'false')
  await onHome.click()
  await expect(onHome).toHaveAttribute('aria-pressed', 'true')
  await launcher.getByLabel('Search apps and dashboards').press('Enter')
  await expect(page.locator('iframe[title="KIP"]')).toBeVisible()

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
  await expect.poll(() => order(page)).toEqual(['Freeboard-SK', 'Instrument Panel', 'KIP'])
  await page.getByRole('button', { name: 'Search', exact: true }).click()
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
  await arrange(page, 'Instrument Panel', 'Remove from this dashboard')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('menuitem', { name: 'Save for everyone' }).click()
  await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0)
  // The admin follows the boat's layout too, with nothing of their own over it.
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Undo my changes' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await admin.post('/skServer/security/users/crew', { data: { type: 'readonly', password: 'crew-password' } })
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  await stubPhotos(context)
  const crew = await context.newPage()
  const refused: string[] = []
  crew.on('response', (response) => response.status() >= 400 && refused.push(response.url()))
  await crew.goto('./')
  await crew.getByLabel('Username').fill('crew')
  await crew.getByLabel('Password').fill('crew-password')
  await crew.getByRole('button', { name: 'Sign in' }).click()
  await expect.poll(() => order(crew)).toEqual(['Freeboard-SK', 'KIP'])

  await edit(crew)
  // It is on the second row, so it goes up to come first.
  await step(crew, 'KIP', 'Move up')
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
  await arrange(page, 'KIP', 'Remove from this dashboard')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Add', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Add', exact: true })).toHaveCount(0)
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
  await step(page, 'KIP', 'Move left')
  await done(page)
  await expect.poll(() => order(page)).toEqual(['Freeboard-SK', 'KIP', 'Instrument Panel'])
  await admin.post(`${APP_DATA}/user/signalk-ui/1.0.0/home`, { data: {} })

  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Undo my changes' }).click()
  await expect.poll(() => order(page)).toEqual(KNOWN)
  await expect(page.getByText('Couldn’t save Home')).toHaveCount(0)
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
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeDisabled()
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
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('link', { name: 'KIP' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'KIP on this dashboard' })).toHaveCount(0)
})

test('says so when someone’s own layout can’t be read', async ({ page }) => {
  let isBroken = true
  await page.route(`**${APP_DATA}/user/**`, (route) =>
    isBroken ? route.fulfill({ status: 500, body: 'no' }) : route.continue()
  )
  await page.goto('./')
  await expect(page.getByText('Couldn’t load Home')).toBeVisible()
  isBroken = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(() => order(page)).toEqual(KNOWN)
})

test.describe('by touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 260 } })

  /** A finger held on an app, then slid to another and lifted. */
  const touchDrag = async (page: Page, from: string, to: string, holdMs: number) => {
    const touch = await page.context().newCDPSession(page)
    const center = async (name: string) => {
      const box = (await page.locator('main ul > li', { hasText: name }).boundingBox())!
      return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
    }
    // A finger can only land on what is in view, and little is on this short screen.
    await page.locator('main ul > li', { hasText: from }).scrollIntoViewIfNeeded()
    const start = await center(from)
    const end = await center(to)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    await page.waitForTimeout(holdMs)
    for (let step = 1; step <= 10; step++) {
      const point = {
        x: Math.round(start.x + ((end.x - start.x) * step) / 10),
        y: Math.round(start.y + ((end.y - start.y) * step) / 10)
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
      await page.waitForTimeout(20)
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }

  test('drags an app while editing', async ({ page }) => {
    await page.goto('./')
    await edit(page)
    // No hold: the app follows the finger at once.
    await touchDrag(page, 'KIP', 'Freeboard-SK', 0)
    await expect.poll(() => order(page)).toEqual(['KIP', 'Freeboard-SK', 'Instrument Panel'])
    await expect(page.getByRole('menu')).toHaveCount(0)
  })

  test('holding an app picks it up where the page is scrolled to', async ({ page }) => {
    await page.goto('./')
    await expect.poll(() => order(page)).toEqual(KNOWN)
    const main = page.locator('main')
    await page.locator('main ul > li', { hasText: 'KIP' }).scrollIntoViewIfNeeded()
    const scrolled = await main.evaluate((element) => element.scrollTop)
    expect(scrolled).toBeGreaterThan(0)

    await touchDrag(page, 'KIP', 'Freeboard-SK', 600)
    await expect.poll(() => order(page)).toEqual(['KIP', 'Freeboard-SK', 'Instrument Panel'])
    await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
    // Still on Home, not in the app that was held, and not back at the top.
    expect(page.url()).not.toContain('/apps/')
    expect(await main.evaluate((element) => element.scrollTop)).toBe(scrolled)
  })

  test('holding an app without moving starts editing and leaves the app closed', async ({ page }) => {
    await page.goto('./')
    await expect.poll(() => order(page)).toEqual(KNOWN)
    await touchDrag(page, 'KIP', 'KIP', 600)
    await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
    await expect(page.getByRole('menu')).toHaveCount(0)
    expect(page.url()).not.toContain('/apps/')
    expect(await order(page)).toEqual(KNOWN)
  })

  test('the keyboard works straight after a drag', async ({ page }) => {
    await page.goto('./')
    await edit(page)
    await touchDrag(page, 'KIP', 'Freeboard-SK', 0)
    await expect.poll(() => order(page)).toEqual(['KIP', 'Freeboard-SK', 'Instrument Panel'])
    // A touch drag ends without a click, so nothing is left waiting to take this one.
    await page.waitForTimeout(150)
    await page.locator('main').getByRole('button', { name: 'More' }).press('Enter')
    await page.getByRole('menuitem', { name: 'Cancel' }).press('Enter')
    await expect.poll(() => order(page)).toEqual(KNOWN)
  })

  test('a touch still opens an app', async ({ page }) => {
    await page.goto('./')
    await page.getByRole('link', { name: 'KIP' }).tap()
    await expect(page.locator('iframe[title="KIP"]')).toBeVisible()
  })
})
