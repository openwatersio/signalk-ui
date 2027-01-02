import { expect, SIGNED_IN, test, tryEach } from '../fixtures'
import { forgetDashboards, haveOneDashboard } from '../home'
import { TITLES } from '../titles'

/** Whether or not anything is waiting. */
const NOTIFICATIONS = /^Notifications(, \d+ waiting)?$/

/** Pages in more of their states than ../titles.ts opens. */
const PAGES = {
  category: '#/plugins/add/category/1',
  'not installed': '#/plugins/signalk-tides',
  'long settings': '#/plugins/signalk-to-nmea2000',
  'own settings screen': '#/plugins/%40signalk%2Fapp-dock',
  log: '#/plugins/%40mxtommy%2Fkip/log',
  data: '#/data',
  'data group': '#/data/environment',
  'data level': '#/data/environment/wind',
  'data search': '#/data?q=wind',
  'data item': '#/data/environment/wind/speedApparent',
  'value settings': '#/data/environment/depth/belowTransducer?edit',
  'new alarm limit': '#/data/environment/depth/belowTransducer?limit=new',
  'data from one source': '#/data/navigation?q=speed&source=nmea0183-sample-data.II',
  'other vessels': '#/data/vessels',
  'a vessel not heard': '#/data/vessels/urn:mrn:imo:mmsi:200000000/navigation',
  'source device': '#/settings/connections/nmea0183-sample-data/devices/II',
  'settings search': '#/settings?q=port',
  connection: '#/settings/connections/nmea0183-sample-data'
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

type Title = Omit<(typeof TITLES)[string], 'address'>

/** What a page's address gives its tab as a name. */
const titled = ({ name, title }: Title) => title ?? (name ? `${name} · Signal K` : /.+ · Signal K$/)

// One walk, because starting a test and loading the UI takes longer than looking at a page.
test('names the tab after each page, and nothing breaks or runs off the side', async ({ page }) => {
  test.slow()
  const problems: string[] = []
  let at = ''
  page.on('pageerror', (error) => problems.push(`${at}: ${error.message}`))
  const wide = page.viewportSize()!.width
  const menu = page.getByRole('navigation', { name: 'Main' })
  const bell = page.getByRole('main').getByRole('link', { name: NOTIFICATIONS }).first()
  const heading = page.getByRole('heading', { level: 1 })
  const soon = expect.configure({ soft: true, timeout: 10_000 })
  const pages: { name: string; address: string; expected: Title; isBookmark?: boolean }[] = [
    ...Object.entries(TITLES)
      .filter(([, { signedOut }]) => !signedOut)
      .map(([route, { address, ...expected }]) => ({
        name: address,
        address,
        expected,
        // What these show comes from the server, so they are opened as a bookmark is, with nothing loaded yet.
        isBookmark: /[:*]/.test(route)
      })),
    ...Object.entries(PAGES).map(([name, address]) => ({ name, address, expected: {}, isBookmark: true }))
  ]
  await tryEach(
    pages,
    ({ name }) => name,
    async ({ name, address, expected, isBookmark }) => {
      // Otherwise the page before it stays until this one is ready, so it is one whose title tells the two apart.
      const between = address === '#/notifications' ? TITLES['plugins']! : TITLES['notifications']!
      at = `before ${name}`
      if (isBookmark) await page.goto('about:blank')
      else {
        await page.goto(between.address)
        await expect(page).toHaveTitle(titled(between))
      }
      at = name
      await page.goto(address)
      await expect(page).not.toHaveTitle(titled(between))
      await soon(page, name).toHaveTitle(titled(expected))
      // An open app has a bar in place of a heading.
      if (address.startsWith('#/apps/')) return
      await soon(heading, name).toBeVisible()
      if (wide < 768) await soon(bell, name).toBeVisible()
      else
        for (const link of [NOTIFICATIONS, /^Settings$/])
          await soon(menu.getByRole('link', { name: link }), name).toBeVisible()
      for (const width of [320, wide]) {
        await page.setViewportSize({ width, height: 820 })
        const over = await page.evaluate(() =>
          ['main', 'h1'].map((part) => {
            const element = document.querySelector(part)
            // A dashboard's name is at the foot of a phone, and its heading is only for a screen reader.
            return element?.matches('.sr-only') ? 0 : element && element.scrollWidth - element.clientWidth
          })
        )
        soon(over, `${name}, at ${width}`).toEqual([0, 0])
      }
    }
  )
  expect(problems).toEqual([])
})

test('names the tab of the sign-in page', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const visitor = await context.newPage()
  for (const { address, ...expected } of Object.values(TITLES).filter(({ signedOut }) => signedOut)) {
    await visitor.goto(address)
    await expect(visitor).toHaveTitle(titled(expected))
  }
  await context.close()
})

test('every place in the menu shows, with its whole name, on a phone held sideways', async ({ page }) => {
  for (const [address, width, height] of [
    ['#/data', 844, 300],
    ['#/data', 1100, 300]
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto(address)
    const places = page.getByRole('navigation', { name: 'Main' }).getByRole('link')
    await expect(places).toHaveCount(5)
    for (const place of await places.all()) {
      await expect(place).toBeInViewport({ ratio: 1 })
      const cut = await place.evaluate((link) =>
        [...link.querySelectorAll('.truncate')].some((e) => e.scrollWidth > e.clientWidth)
      )
      expect(cut, `${await place.textContent()} at ${width}`).toBe(false)
    }
  }
})

test('the bar is as tall without a menu as with one, so titles stay in place', async ({ page }) => {
  const heightOn = async (address: string, title: string, menus: number) => {
    await page.goto(address)
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
    await expect(page.locator('main').getByRole('button', { name: 'More' })).toHaveCount(menus)
    return page.locator('.page-bar').evaluate((bar) => bar.getBoundingClientRect().height)
  }
  const withMenu = await heightOn('#/plugins', 'Plugins', 1)
  expect(await heightOn('#/notifications', 'Notifications', 0)).toBe(withMenu)
})

test('the bar stays, and takes over the title once it scrolls away', async ({ page }) => {
  await page.goto('#/plugins/signalk-to-nmea2000')
  const small = page.locator('[data-slot=bar-title]')
  await expect(page.getByLabel('Search these settings')).toBeVisible()
  await expect(small).toHaveCSS('opacity', '0')
  await page.locator('main').evaluate((main) => main.scrollTo(0, 600))
  await expect(small).toHaveText('NMEA 2000 Output')
  await expect(small).toHaveCSS('opacity', '1')
  await expect(page.getByRole('heading', { level: 1 })).not.toBeInViewport()
  await expect(page.getByRole('button', { name: 'Back' })).toBeInViewport({ ratio: 1 })
  await page.locator('main').evaluate((main) => main.scrollTo(0, 0))
  await expect(small).toHaveCSS('opacity', '0')
})

test('a preset’s units fit their rows, whatever the width', async ({ page }) => {
  await page.goto('#/settings/units/nautical-metric')
  const flow = page.getByRole('combobox', { name: 'Flow unit' })
  const name = page.getByText('Temperature', { exact: true })
  const right = async (menu: string) => {
    const box = (await page.getByRole('combobox', { name: menu, exact: true }).boundingBox())!
    return box.x + box.width
  }
  // The last two are either side of where the menus move beside the name.
  for (const width of [320, 390, 607, 608]) {
    await page.setViewportSize({ width, height: 820 })
    await expect(flow).toHaveText(width < 608 ? 'L/h' : 'liters per hour (L/h)', { useInnerText: true })
    expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    expect(await right('Frequency decimal places')).toBeCloseTo(await right('Speed decimal places'), 0)
  }
})

test('the first thing on a page starts at the same height, with or without a heading of its own', async ({ page }) => {
  const gaps: Record<string, number> = {}
  for (const name of ['Users', 'Units', 'Backups']) {
    await page.goto(`#/settings/${name.toLowerCase()}`)
    const title = page.getByRole('heading', { level: 1, name, exact: true })
    await expect(title).toBeVisible()
    // What follows the title's row: a card, or a section whose heading or card comes first.
    const next = title.locator('xpath=../following-sibling::*[1]')
    await expect(next).toBeVisible()
    await expect(page.getByRole('main').getByRole('status', { name: 'Loading' })).toHaveCount(0)
    gaps[name] = await next.evaluate((below) =>
      Math.round(below.getBoundingClientRect().y - below.previousElementSibling!.getBoundingClientRect().bottom)
    )
  }
  expect(gaps).toEqual({ Users: 0, Units: 0, Backups: 0 })
})
