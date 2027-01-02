import { expect, SIGNED_IN, stubPhotos, test, type APIRequestContext, type Browser, type Page } from '../fixtures'
import { askToRestart } from '../account'
import { forgetDashboards, haveOneDashboard } from '../home'

// Notifications may have a count beside its name.
const MENU = ['Home', 'Data', 'Plugins', /Notifications/, 'Settings']

/** A visitor with no session, as on a tablet that has never signed in. */
const stranger = async (browser: Browser) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  await stubPhotos(context)
  return context
}

for (const [when, change] of [
  [test.beforeEach, haveOneDashboard],
  [test.afterEach, forgetDashboards]
] as const)
  when(async ({ playwright, baseURL }) => {
    const admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
    await change(admin)
    await admin.dispose()
  })

test('opens an app beside the menu, and Home leads back', async ({ page }) => {
  await page.goto('./')
  const menu = page.getByRole('navigation', { name: 'Main' })
  await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
  await expect(menu.getByRole('link')).toHaveText(MENU)
  // This UI is an app to the server too, and isn't one of its own.
  await expect(page.getByRole('link', { name: 'Signal K UI' })).toHaveCount(0)
  const { width } = (await menu.boundingBox())!

  await page.getByRole('link', { name: 'Freeboard-SK' }).click()
  const app = page.locator('iframe[title="Freeboard-SK"]')
  await expect(app).toHaveAttribute('src', '/@signalk/freeboard-sk/')
  await expect(page.frameLocator('iframe[title="Freeboard-SK"]').locator('body')).not.toBeEmpty()
  // The menu is as wide as anywhere, and only a slim bar of ours sits above the app.
  expect((await menu.boundingBox())!.width).toBe(width)
  expect((await app.boundingBox())!.y).toBeLessThan(60)
  await expect(menu.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')

  await menu.getByRole('link', { name: 'Home' }).click()
  await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
  await expect(app).toHaveCount(0)
})

test.describe('an app on its own', () => {
  const KIP = '**/@mxtommy/kip/'
  const PAGE = './#/apps/%40mxtommy%2Fkip'

  test('says so when it doesn’t load, and tries again', async ({ page }) => {
    await page.route(KIP, (route) => route.fulfill({ status: 500, body: 'Broken' }))
    await page.goto(PAGE)
    await expect(page.getByText('KIP didn’t load')).toBeVisible()
    await page.unroute(KIP)
    await page.route(KIP, (route) => route.fulfill({ contentType: 'text/html', body: 'Instruments' }))
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.frameLocator('iframe').getByText('Instruments')).toBeVisible()
    await expect(page.getByText('KIP didn’t load')).toHaveCount(0)
    await expect(page.getByRole('status', { name: 'Loading KIP' })).toHaveCount(0)
  })

  for (const isAnswered of [true, false])
    test(`can be used while part of it never finishes loading, such as a camera’s picture${isAnswered ? '' : ', though asking about it failed'}`, async ({
      page
    }) => {
      await page.route('**/camera.mjpeg', () => {})
      await page.route(KIP, (route) =>
        route.request().method() === 'HEAD' && !isAnswered
          ? route.abort()
          : route.fulfill({ contentType: 'text/html', body: '<button>Turn left</button><img src="/camera.mjpeg">' })
      )
      // Seen by the page itself, since a click waits for whatever covers the app to go.
      await page.addInitScript(() =>
        new MutationObserver(() => {
          if (document.body?.innerText.includes('didn’t load')) document.documentElement.dataset.failed = 'yes'
        }).observe(document, { childList: true, subtree: true })
      )
      await page.goto(PAGE)
      await page.frameLocator('iframe').getByRole('button', { name: 'Turn left' }).click()
      await expect(page.getByRole('status', { name: 'Loading KIP' })).toHaveCount(0)
      await expect(page.locator('html')).not.toHaveAttribute('data-failed')
    })

  test('is not waited for without end when the server never says whether it is there', async ({ page }) => {
    await page.clock.install()
    const ELSEWHERE = 'http://instruments.test/'
    await page.route(ELSEWHERE, (route) => route.fulfill({ contentType: 'text/html', body: 'Instruments' }))
    await page.route(KIP, (route) =>
      route.request().method() === 'HEAD'
        ? undefined
        : route.fulfill({ contentType: 'text/html', body: `<script>location.replace('${ELSEWHERE}')</script>` })
    )
    await page.goto(PAGE)
    await expect(page.frameLocator('iframe').getByText('Instruments')).toBeAttached()
    await expect(page.getByRole('status', { name: 'Loading KIP' })).toBeVisible()
    await page.clock.runFor(21_000)
    await expect(page.getByRole('status', { name: 'Loading KIP' })).toHaveCount(0)
    await expect(page.getByText('KIP is taking a long time')).toHaveCount(0)
  })

  test('can be on another site', async ({ page }) => {
    const ELSEWHERE = 'http://instruments.test/'
    await page.route(ELSEWHERE, (route) => route.fulfill({ contentType: 'text/html', body: 'Instruments' }))
    await page.route(KIP, (route) =>
      route.fulfill({ contentType: 'text/html', body: `<script>location.replace('${ELSEWHERE}')</script>` })
    )
    await page.goto(PAGE)
    await expect(page.frameLocator('iframe').getByText('Instruments')).toBeVisible()
    await expect(page.getByRole('status', { name: 'Loading KIP' })).toHaveCount(0)
    await expect(page.getByText('KIP didn’t load')).toHaveCount(0)
  })
})

test('keeps Notifications and Settings in the menu on every page, at every size', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('./')
  const menu = page.getByRole('navigation', { name: 'Main' })
  await expect(menu.getByRole('link')).toHaveText(MENU)
  const notifications = menu.getByRole('link', { name: 'Notifications' })
  // It is in one place, so nothing in a page's bar moves when it opens.
  await expect(page.getByRole('link', { name: 'Notifications' })).toHaveCount(1)
  await notifications.click()
  await expect(notifications).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible()
  await expect(page.getByText('Nothing needs your attention')).toBeVisible()
  await menu.getByRole('link', { name: 'Home' }).click()

  // They stay beside an app where there is room.
  await page.getByRole('link', { name: 'KIP' }).click()
  await expect(page.locator('iframe[title="KIP"]')).toBeVisible()
  await expect(notifications).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('link', { name: 'Notifications' })).toHaveCount(1)
  await expect(menu.getByRole('link', { name: 'Settings' })).toBeVisible()

  await page.setViewportSize({ width: 390, height: 760 })
  await expect(menu).toHaveCount(0)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(menu.getByRole('link')).toHaveText(MENU)
  await expect(notifications).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('link', { name: 'Notifications' })).toHaveCount(1)
  await menu.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
})

test('restarting is in the menu of Settings, not in the menu of other pages', async ({ page }) => {
  await page.goto('./')
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Restart Signal K' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await askToRestart(page)
  await expect(page.getByRole('alertdialog', { name: 'Restart Signal K?' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()

  // A page with nothing of its own to offer has no menu.
  await page.goto('#/notifications')
  await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible()
  await expect(page.locator('main').getByRole('button', { name: 'More' })).toHaveCount(0)
})

test('says so when an app isn’t there', async ({ page }) => {
  await page.goto('#/apps/not-installed')
  await expect(page.getByText('This app isn’t here')).toBeVisible()
  await page.getByRole('link', { name: 'See the boat’s apps' }).click()
  await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
})

test.describe('for people who aren’t admins', () => {
  // Owned by the hooks, so the server is put back even when a test times out.
  let admin: APIRequestContext
  test.beforeEach(async ({ playwright, baseURL }) => {
    admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
    await admin.delete('/skServer/security/users/crew')
  })
  test.afterEach(async () => {
    await admin.delete('/skServer/security/users/crew')
    const config = await (await admin.get('/skServer/security/config')).json()
    await admin.put('/skServer/security/config', { data: { ...config, allow_readonly: false } })
    await admin.dispose()
  })

  test('someone who isn’t an admin gets Home, and none of the admin pages', async ({ browser }) => {
    const made = await admin.post('/skServer/security/users/crew', {
      data: { type: 'readonly', password: 'crew-password' }
    })
    expect(made.ok()).toBe(true)
    const context = await stranger(browser)
    const crew = await context.newPage()
    await crew.goto('./')
    await crew.getByLabel('Username').fill('crew')
    await crew.getByLabel('Password').fill('crew-password')
    await crew.getByRole('button', { name: 'Sign in' }).click()
    await expect(crew.getByRole('link', { name: 'Freeboard-SK' })).toBeVisible()
    await expect(crew.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText([
      'Home',
      'Data',
      /Notifications/,
      'Settings'
    ])
    // Notifications is for everyone. What only an admin can deal with isn't in it.
    await crew.getByRole('link', { name: /^Notifications/ }).click()
    await expect(crew.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible()
    await expect(crew.getByRole('main').getByText(/update|access/i)).toHaveCount(0)
    await crew.getByRole('link', { name: 'Home' }).click()
    await crew.locator('main').getByRole('button', { name: 'More' }).click()
    await expect(crew.getByRole('menuitem', { name: 'Edit', exact: true })).toBeVisible()
    await crew.keyboard.press('Escape')
    // Settings is theirs too, without what belongs to admins.
    await crew.getByRole('link', { name: 'Settings', exact: true }).click()
    const main = crew.getByRole('main')
    await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Server', 'Appearance', 'Preferences', 'Sound'])
    const forAdmins: string[] = []
    crew.on(
      'request',
      (request) => /\/skServer\/(plugins|appstore)/.test(request.url()) && forAdmins.push(request.url())
    )
    await main.getByRole('button', { name: 'More', exact: true }).click()
    await expect(crew.getByRole('menuitem')).toHaveText(['Help'])
    // Reading it leaves the boat's alarms running here.
    await expect(crew.getByRole('menuitem', { name: 'Help' })).toHaveAttribute('target', '_blank')
    await crew.keyboard.press('Escape')
    await expect(main.getByRole('searchbox')).toHaveCount(0)
    await main.getByRole('link', { name: /Signed in as crew$/ }).click()
    await expect(main.getByRole('button', { name: 'Sign out' })).toBeVisible()
    await expect(main.getByRole('link')).toHaveCount(0)
    await expect(main.getByText('Restart Signal K')).toHaveCount(0)
    expect(forAdmins).toEqual([])

    await crew.goto('#/settings/users')
    await expect(crew.getByText('This part is for admins')).toBeVisible()
    await crew.goto('#/plugins/signalk-ui/readme')
    await expect(crew.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    await expect(crew.getByText('This part is for admins')).toBeVisible()
    const refused: string[] = []
    crew.on('response', (response) => response.status() === 401 && refused.push(response.url()))
    await crew.goto('#/data/environment/wind/speedApparent')
    await expect(crew.getByText('Raw data')).toBeVisible()
    await expect(
      crew.getByRole('main').getByRole('link', { name: /Settings|Source priority|Add alarm limit/ })
    ).toHaveCount(0)
    expect(refused).toEqual([])
    await context.close()
  })

  test('a boat with public viewing shows Home without signing in', async ({ browser }) => {
    const config = await (await admin.get('/skServer/security/config')).json()
    const saved = await admin.put('/skServer/security/config', { data: { ...config, allow_readonly: true } })
    expect(saved.ok()).toBe(true)
    const context = await stranger(browser)
    const visitor = await context.newPage()
    await visitor.goto('./')
    await expect(visitor.getByRole('link', { name: 'Freeboard-SK' })).toBeVisible()
    await expect(visitor.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText([
      'Home',
      'Data',
      /Notifications/,
      'Settings'
    ])

    await visitor.getByRole('link', { name: 'Settings', exact: true }).click()
    await visitor
      .getByRole('main')
      .getByRole('link', { name: /Not signed in$/ })
      .click()
    await visitor.getByRole('link', { name: 'Sign in' }).click()
    await visitor.getByRole('link', { name: 'Continue without signing in' }).click()
    await expect(visitor.getByRole('button', { name: 'Find an app' })).toBeVisible()

    // A page that needs an admin asks, then carries on to where they were going, from an old address too.
    await visitor.goto('#/addons?q=udp')
    await visitor.getByLabel('Username').fill('admin')
    await visitor.getByLabel('Password').fill('admin')
    await visitor.getByRole('button', { name: 'Sign in' }).click()
    await expect(visitor.getByLabel('Search installed plugins')).toHaveValue('udp')
    await expect(visitor.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(MENU)
    await context.close()
  })
})

test.describe('the bar over an app', () => {
  const KIP = './#/apps/%40mxtommy%2Fkip'
  const inside = (page: Page) => page.frameLocator('iframe[title="KIP"]')
  test.beforeEach(async ({ page }) => {
    let loads = 0
    await page.route('**/@mxtommy/kip/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<p>Load ${++loads}</p><a href="#charts">Charts</a>`
      })
    )
  })

  test('reloads the app, and opens it in a new tab', async ({ page }) => {
    await page.goto(KIP)
    await expect(page.getByRole('heading', { level: 1, name: 'KIP' })).toBeVisible()
    await inside(page).getByRole('link', { name: 'Charts' }).click()
    const before = await inside(page).getByText(/^Load/).textContent()
    await page.locator('main').getByRole('button', { name: 'More' }).click()
    await expect(page.getByRole('menuitem')).toHaveText(['Reload', 'Open in new tab'])
    await expect(page.getByRole('menuitem', { name: 'Open in new tab' })).toHaveAttribute('target', '_blank')
    await page.getByRole('menuitem', { name: 'Reload' }).click()
    await expect(inside(page).getByText(/^Load/)).not.toHaveText(before!)
    // It stays where it was.
    expect(page.frames().at(-1)!.url()).toMatch(/#charts$/)
  })

  test('has the other places in its menu on a phone, where the main menu makes room', async ({ page }) => {
    const main = page.getByRole('navigation', { name: 'Main' })
    const more = page.locator('main').getByRole('button', { name: 'More' })
    for (const size of [
      { width: 390, height: 760 },
      { width: 844, height: 390 }
    ]) {
      await page.setViewportSize(size)
      await page.goto('./#/')
      await page.getByRole('link', { name: 'KIP' }).click()
      await expect(inside(page).getByText(/^Load/)).toBeVisible()
      await expect(main).toHaveCount(0)
      const app = (await page.locator('iframe[title="KIP"]').boundingBox())!
      expect([app.x, app.width, app.y + app.height]).toEqual([0, size.width, size.height])
      await more.click()
      await expect(page.getByRole('menuitem')).toHaveText([
        'Data',
        'Plugins',
        /^\s*Notifications/,
        'Settings',
        'Reload',
        'Open in new tab'
      ])
      await page.getByRole('menuitem', { name: 'Data' }).click()
      await expect(page).toHaveURL(/#\/data$/)
      await expect(main).toBeVisible()
    }
    // One that is gone still leads elsewhere.
    await page.goto('./#/apps/not-installed')
    await more.click()
    await expect(page.getByRole('menuitem')).toHaveText(['Data', 'Plugins', /^\s*Notifications/, 'Settings'])
  })

  test('leads back to the page before, whatever was done in the app', async ({ page }) => {
    await page.goto('./#/settings')
    await page.getByRole('link', { name: 'Home', exact: true }).click()
    await page.getByRole('link', { name: 'KIP' }).click()
    await inside(page).getByRole('link', { name: 'Charts' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL(/#\/$/)

    // Opened from a link, there is no page before.
    const link = await page.context().newPage()
    await link.goto(KIP)
    await link.getByRole('button', { name: 'Back' }).click()
    await expect(link).toHaveURL(/#\/$/)
  })

  test('leads Home, not back through the app, where the browser can’t step over it', async ({ page }) => {
    await page.addInitScript(() => delete (Window.prototype as { navigation?: unknown }).navigation)
    await page.addInitScript(() => delete (window as { navigation?: unknown }).navigation)
    await page.goto('./#/')
    await page.getByRole('link', { name: 'KIP' }).click()
    await inside(page).getByRole('link', { name: 'Charts' }).click()
    expect(await page.evaluate(() => 'navigation' in window)).toBe(false)
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL(/#\/$/)
  })

  test('stays when the app isn’t there', async ({ page }) => {
    await page.goto('./#/apps/not-installed')
    await expect(page.getByText('This app isn’t here')).toBeVisible()
    await expect(page.locator('main').getByRole('button', { name: 'More' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL(/#\/$/)
  })
})
