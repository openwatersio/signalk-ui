// Takes every picture in the README and docs/features, into docs/screenshots/. Run it with `npm run screenshots`.
// Each test names the page its pictures are on. A picture no page shows is deleted along with its test.
import { devices, expect, SIGNED_IN, test, type APIRequestContext, type Page } from '../test/server'
import { DEVICES, report as withDevices } from '../test/e2e/boat'
import { report } from '../test/report'
import { LOOKS } from './looks'

/** Each look with the engine running. Dark comes from the device, since the boat only asks for it at rest. */
const UNDERWAY = {
  light: { ...LOOKS.light, 'navigation.state': 'motoring' },
  dark: { ...LOOKS.dark, 'environment.mode': null, 'navigation.state': 'motoring' },
  night: { ...LOOKS.night, 'navigation.state': 'motoring' }
}
type Look = keyof typeof UNDERWAY

const DIR = 'docs/screenshots'
const HOME = '/signalk/v1/applicationData/user/signalk-ui/1.0.0/home'
/** Photos listed in plugin/backgrounds.json. The gallery's come with the hour and the colors that suit each. */
const RIPPLES = 4638772
const GALLERY = {
  turquoise: { id: 20097581, hour: 10, look: 'light' },
  rock: { id: 6150342, hour: 14, look: 'light' },
  sunset: { id: 13889170, hour: 17, look: 'light' },
  dawn: { id: 4785138, hour: 6, look: 'light' },
  aurora: { id: 28909960, hour: 22, look: 'dark' },
  stars: { id: 10013654, hour: 23, look: 'dark' }
} as const

const TABLET = { width: 1100, height: 760 }
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']

/** A time zone where it is that hour now, so the clock on Home suits the picture. Mid-morning unless it says. */
const zone = (hour = 10) => {
  const ahead = ((hour - new Date().getUTCHours() + 36) % 24) - 12
  // These names have the sign the other way around from how zones are usually written.
  return `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`
}

const app = (id: string) => ({ type: 'app', id })
const number = (path: string) => ({
  type: 'widget',
  id: path,
  widget: 'number',
  size: '1x1',
  paths: { value: { path } }
})
const device = (widget: string, root: string, size: string) => ({ type: 'widget', id: root, widget, root, size })

/** Home as someone might arrange it, with a page for each kind of equipment after it. */
const PAGES = [
  {
    items: [
      device('battery', 'electrical.batteries.house', '2x2'),
      device('engine', 'propulsion.port', '2x1'),
      device('tank', 'tanks.fuel.0', '1x2'),
      device('tank', 'tanks.freshWater.0', '1x2'),
      device('solar-charger', 'electrical.solar.1', '2x1'),
      number('navigation.speedOverGround'),
      number('environment.wind.speedApparent'),
      number('environment.depth.belowTransducer'),
      number('navigation.courseOverGroundTrue'),
      app('@signalk/freeboard-sk'),
      app('@mxtommy/kip')
    ]
  },
  {
    id: 'sailing',
    name: 'Sailing',
    icon: 'wind',
    items: ['environment.wind.speedApparent', 'navigation.speedOverGround'].map((path) => ({
      ...number(path),
      id: `sailing:${path}`
    }))
  },
  {
    id: 'electrical',
    name: 'Electrical',
    icon: 'battery',
    items: [
      { ...device('battery', 'electrical.batteries.house', '2x1'), places: { '9x6': [0, 0, 5, 3] } },
      { ...device('battery', 'electrical.batteries.starter', '2x1'), places: { '9x6': [5, 0, 4, 3] } },
      { ...device('solar-charger', 'electrical.solar.1', '2x1'), places: { '9x6': [0, 3, 5, 3] } },
      { ...device('charger', 'electrical.chargers.shore', '2x1'), places: { '9x6': [5, 3, 4, 3] } }
    ].map((item) => ({ ...item, id: `electrical:${item.root}` }))
  },
  {
    id: 'tanks',
    name: 'Tanks',
    icon: 'droplet',
    items: ['tanks.fuel.0', 'tanks.freshWater.0'].map((root) => ({
      ...device('tank', root, '1x2'),
      id: `tanks:${root}`
    }))
  }
]

/** A page with few enough widgets to show the photo behind them. */
const OVER_A_PHOTO = [
  {
    items: [
      number('navigation.speedOverGround'),
      number('environment.wind.speedApparent'),
      number('environment.depth.belowTransducer'),
      number('navigation.courseOverGroundTrue'),
      device('battery', 'electrical.batteries.house', '2x1'),
      app('@signalk/freeboard-sk'),
      app('@mxtommy/kip'),
      app('@signalk/instrumentpanel')
    ]
  },
  ...PAGES.slice(1)
]

let admin: APIRequestContext
/** With the space a new dashboard has. */
const save = async ({ pages, ...home }: { pages?: (object | undefined)[]; background?: object }) => {
  const data = { ...home, ...(pages && { pages: pages.map((page) => ({ spacing: 'tight', ...page })) }) }
  expect((await admin.post(HOME, { data })).ok()).toBe(true)
}

test.use({ viewport: TABLET, deviceScaleFactor: 2, colorScheme: 'light', timezoneId: zone() })

test.beforeEach(async ({ page, playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  await save({ pages: PAGES, background: { kind: 'none' } })
  await withDevices(page, { ...DEVICES, name: 'Cerulean' })
})

// Leaves the server as it was found, saying nothing about the light or whether the boat is moving.
test.afterEach(async ({ page }) => {
  await report(page, { ...LOOKS.light, 'environment.mode': null, 'navigation.state': null })
  await save({})
  await admin.dispose()
})

/** Opens a screen in one of the looks, once the server has heard from the boat's instruments. */
async function open(page: Page, look: Look, address: string) {
  await page.emulateMedia({ colorScheme: look === 'light' ? 'light' : 'dark' })
  await page.goto('./')
  await report(page, UNDERWAY[look])
  await expect(page.locator('html')).toHaveAttribute('data-theme', look)
  const depth = '/signalk/v1/api/vessels/self/environment/depth/belowTransducer'
  await expect.poll(async () => (await page.request.get(depth)).ok(), { timeout: 25_000 }).toBe(true)
  // The screen then loads as a page of its own, so waiting for the network means waiting for that screen.
  await page.goto('about:blank')
  await page.goto(address)
}

/** Takes the picture once the page has what it asked for, and nothing is still moving into place. */
async function shoot(page: Page, name: string, type: 'png' | 'jpeg' = 'png') {
  // An open dialog hides the page behind it from everything but the eye.
  await expect(page.getByRole('heading', { level: 1, includeHidden: true })).toBeVisible()
  await expect(page.getByRole('status', { name: /^Loading/ })).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
  const path = `${DIR}/${name}.${type === 'jpeg' ? 'jpg' : 'png'}`
  await page.screenshot({ path, type, animations: 'disabled', ...(type === 'jpeg' && { quality: 85 }) })
}

const fuel = (page: Page) => page.getByText(/62\s*%/).first()

for (const look of ['light', 'dark', 'night'] as const)
  test(`README: ${look} colors`, async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 580 })
    await open(page, look, './')
    await expect(fuel(page)).toBeVisible()
    await shoot(page, `colors-${look}`)
  })

const CATALOG = './#/plugins/add'
const inCatalog = (page: Page) => expect(page.getByRole('heading', { name: 'Categories' })).toBeVisible()

for (const [name, viewport] of Object.entries({
  tablet: { width: 820, height: 1000 },
  desktop: { width: 1440, height: 1000 }
}))
  test(`README: a page on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await open(page, 'light', CATALOG)
    await inCatalog(page)
    await shoot(page, `width-${name}`)
  })

test.describe('on a phone', () => {
  test.use({ ...phone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  test('README: a page on a phone', async ({ page }) => {
    await open(page, 'light', CATALOG)
    await inCatalog(page)
    await shoot(page, 'width-phone')
  })
})

test('README: Home over a photo', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 640 })
  await save({ pages: PAGES, background: { kind: 'photo', id: RIPPLES } })
  await open(page, 'light', './')
  await expect(page.locator('html')).toHaveAttribute('data-photo', '')
  await expect(fuel(page)).toBeVisible()
  await shoot(page, 'home-photo', 'jpeg')
})

for (const [name, { id, hour, look }] of Object.entries(GALLERY))
  test.describe(`at ${hour}:00`, () => {
    // Shown small and side by side, so these need fewer pixels.
    test.use({ viewport: { width: 820, height: 580 }, deviceScaleFactor: 1, timezoneId: zone(hour) })
    test(`README: backgrounds, ${name}`, async ({ page }) => {
      await save({ pages: OVER_A_PHOTO, background: { kind: 'photo', id } })
      await open(page, look, './')
      await expect(page.locator('html')).toHaveAttribute('data-photo', '')
      await expect(page.getByText('82%')).toBeVisible()
      await shoot(page, `background-${name}`, 'jpeg')
    })
  })

test('Home: apps and widgets', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 640 })
  await open(page, 'dark', './')
  await expect(fuel(page)).toBeVisible()
  await shoot(page, 'home')
})

test('Home: a page for the electrics', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 740 })
  await open(page, 'dark', './#/dashboard/electrical')
  await expect(page.getByText('House bank')).toBeVisible()
  await shoot(page, 'home-electrical')
})

const UNDERWAY_PAGE = {
  id: 'underway',
  name: 'Underway',
  icon: 'sailboat',
  items: [
    { type: 'frame', id: 'chart', app: '@signalk/freeboard-sk', places: { '9x6': [0, 0, 6, 6] } },
    ...[
      'navigation.speedOverGround',
      'environment.depth.belowTransducer',
      'environment.wind.speedApparent',
      'navigation.courseOverGroundTrue'
    ].map((path, index) => ({
      ...number(path),
      id: `underway:${path}`,
      size: '2x1',
      // As its template places them.
      places: { '9x6': [6, [0, 2, 4, 5][index], 3, index < 2 ? 2 : 1] }
    }))
  ]
}
/** The chart draws its map from the internet, some time after it has loaded. */
const underway = async (page: Page, look: Look, items: object[] = UNDERWAY_PAGE.items) => {
  await save({ pages: [PAGES[0], { ...UNDERWAY_PAGE, items }], background: { kind: 'none' } })
  await open(page, look, './#/dashboard/underway')
  await expect(page.frameLocator('iframe[title="Freeboard-SK"]').locator('fb-map-toolbar').first()).toBeAttached()
  await page.waitForTimeout(5000)
}

test('Home: a chart beside widgets', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 })
  await underway(page, 'dark')
  await shoot(page, 'home-underway')
})

test('Home: several apps beside widgets', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  const [chart, ...readings] = UNDERWAY_PAGE.items
  const more = ['@mxtommy/kip', '@signalk/instrumentpanel'].map((app) => ({ type: 'frame', id: `pane:${app}`, app }))
  // Arranged by hand: a large chart, two smaller apps down the side, and the readings along the bottom.
  const places = [
    [0, 0, 6, 5],
    [6, 0, 3, 3],
    [6, 3, 3, 3],
    [0, 5, 2, 1],
    [2, 5, 2, 1],
    [4, 5, 1, 1],
    [5, 5, 1, 1]
  ]
  await underway(
    page,
    'dark',
    [chart!, ...more, ...readings].map((item, index) => ({ ...item, places: { '9x6': places[index] } }))
  )
  // It opens with what is new in it.
  await page.frameLocator('iframe[title="Instrument Panel"]').getByRole('button', { name: 'Close' }).first().click()
  await page.waitForTimeout(1000)
  await shoot(page, 'home-panes')
})

test.describe('on a phone', () => {
  test.use({ ...phone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  test('Home: a chart over a panel of widgets', async ({ page }) => {
    await underway(page, 'light')
    await shoot(page, 'home-underway-phone')
  })
})

test('Home: an open app', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 })
  await underway(page, 'light')
  await page.goto('./#/apps/%40signalk%2Ffreeboard-sk')
  await expect(page.getByRole('heading', { level: 1, name: 'Freeboard-SK' })).toBeVisible()
  // The chart draws after the app has loaded.
  await page.waitForTimeout(4000)
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Reload' })).toBeVisible()
  await shoot(page, 'app')
})

test('Home: choosing a widget', async ({ page }) => {
  await open(page, 'light', './')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const gallery = page.getByRole('dialog', { name: 'Add', exact: true })
  await expect(gallery.getByRole('list', { name: 'Widgets' })).toBeVisible()
  await shoot(page, 'home-widgets')
})

test('Home: arranging the dashboards', async ({ page }) => {
  await open(page, 'light', './')
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Dashboard name' })).toBeVisible()
  await shoot(page, 'home-dashboards')
})

test('Data: a value', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await open(page, 'dark', './#/data/environment/wind/speedApparent')
  await expect(page.getByRole('heading', { name: 'Alarm limits' })).toBeInViewport()
  await shoot(page, 'data')
})

test('Data: an alarm limit', async ({ page }) => {
  await open(page, 'light', './#/data/environment/depth/belowTransducer?limit=new')
  await expect(page.getByRole('heading', { name: 'New alarm limit' })).toBeVisible()
  await shoot(page, 'data-alarm-limit')
})

test('Plugins: one plugin', async ({ page }) => {
  await open(page, 'dark', './#/plugins/signalk-to-nmea2000')
  await expect(page.getByRole('button', { name: 'Save and enable' })).toBeVisible()
  await shoot(page, 'plugin')
})

test('Plugins: finding one', async ({ page }) => {
  await open(page, 'dark', CATALOG)
  await inCatalog(page)
  await shoot(page, 'plugins-catalog')
})

test('Settings: the first page', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 })
  await open(page, 'light', './#/settings')
  await shoot(page, 'settings')
})

test('Settings: the boat’s page', async ({ page }) => {
  await open(page, 'dark', './#/settings/server')
  await shoot(page, 'settings-boat')
})

test('Settings: the plugins on the boat’s page', async ({ page }) => {
  await open(page, 'light', './#/settings/server')
  const heading = page.getByRole('heading', { name: 'Plugins', exact: true })
  await heading.evaluate((h) => h.scrollIntoView({ block: 'center' }))
  await shoot(page, 'settings-plugins')
})

test('Settings: finding one', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 560 })
  await open(page, 'light', './#/settings?q=https')
  await shoot(page, 'settings-search')
})

test('Settings: connections on the network', async ({ page }) => {
  let send: (message: object) => void = () => {}
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    socket.connectToServer()
    send = (message) => socket.send(JSON.stringify(message))
  })
  // Only what the picture is about, not what is on the network it is taken on.
  await page.route('**/skServer/runDiscovery', (route) => route.fulfill({ json: 'Discovery started' }))
  await open(page, 'light', './#/settings/connections/new')
  const found = { editable: true }
  // The page may not be connected yet.
  await expect(() => {
    send({
      type: 'DISCOVERY_CHANGED',
      data: [
        {
          ...found,
          enabled: true,
          id: 'Zeus (12345)',
          type: 'NMEA0183',
          options: { type: 'tcp', host: '10.0.0.5', port: 10110 }
        },
        {
          ...found,
          enabled: false,
          id: 'ws-openplotter.local:3000 (10.0.0.9)',
          type: 'SignalK',
          options: { type: 'ws', host: 'openplotter.local', port: 3000 }
        }
      ]
    })
    return expect(page.getByRole('link', { name: 'openplotter.local' })).toBeVisible({ timeout: 500 })
  }).toPass()
  await shoot(page, 'discovered-connections')
})

test('Settings: another Signal K server', async ({ page }) => {
  const options = {
    type: 'ws',
    host: 'openplotter.local',
    port: 3000,
    selfHandling: 'useRemoteSelf',
    token: 'secret-token'
  }
  const connection = { id: 'openplotter', type: 'SignalK', enabled: true, logging: false, editable: true, options }
  await page.route('**/skServer/providers', (route) => route.fulfill({ json: [connection] }))
  await page.route('**/skServer/testSignalKConnection', (route) =>
    route.fulfill({ json: { success: true, authenticated: true, userLevel: 'readwrite' } })
  )
  await open(page, 'light', './#/settings/connections/openplotter')
  await expect(page.getByText('Read and write')).toBeVisible()
  await shoot(page, 'remote-access')
})

test.describe('Signing in', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('Signing in: requesting an account', async ({ page, playwright, baseURL }) => {
    const admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
    const config = '/skServer/security/config'
    const before = await (await admin.get(config)).json()
    expect(await admin.put(config, { data: { ...before, allowNewUserRegistration: true } })).toBeOK()
    try {
      await page.setViewportSize({ width: 1100, height: 640 })
      await page.emulateMedia({ colorScheme: 'light' })
      await page.goto('./')
      await page.getByRole('button', { name: 'Request an account' }).click()
      await page.getByLabel('Username').fill('sam')
      await page.getByLabel('Password').fill('a-password')
      await shoot(page, 'request-account')
    } finally {
      await admin.put(config, { data: before })
      await admin.dispose()
    }
  })
})

test('Notifications: an alarm nobody answered', async ({ page }) => {
  const anchor = (state: string) =>
    report(page, {
      'notifications.navigation.anchor': { state, message: 'The anchor is dragging', method: ['visual', 'sound'] }
    })
  await page.setViewportSize({ width: 1100, height: 640 })
  await page.clock.install()
  await open(page, 'dark', './')
  await expect(fuel(page)).toBeVisible()
  try {
    await anchor('alarm')
    await expect(page.getByRole('region', { name: 'New notifications' })).toContainText('The anchor is dragging')
    await page.clock.fastForward('01:05')
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await shoot(page, 'notifications-takeover')
  } finally {
    await anchor('normal')
  }
})

test('Notifications: the list', async ({ page }) => {
  const waiting = {
    'notifications.electrical.batteries.house.capacity.stateOfCharge': ['warn', 'House battery is at 20%'],
    'notifications.environment.depth.belowKeel': ['alarm', 'Shallow water: 1.8 m under the keel'],
    'notifications.tanks.freshWater.0.currentLevel': ['alert', 'Fresh water is under a quarter']
  }
  const raise = (level?: string) =>
    report(
      page,
      Object.fromEntries(
        Object.entries(waiting).map(([path, [state, message]]) => [
          path,
          { state: level ?? state, message, method: ['visual', 'sound'] }
        ])
      )
    )
  await page.setViewportSize({ width: 1100, height: 560 })
  await page.goto('./')
  await raise()
  try {
    await open(page, 'dark', './#/notifications')
    await expect(page.getByText('Fresh water is under a quarter')).toBeVisible()
    await shoot(page, 'notifications')
  } finally {
    await raise('normal')
  }
})

test('Notifications: clearing one', async ({ page }) => {
  const api = '/signalk/v2/api/notifications'
  await page.setViewportSize({ width: 1100, height: 400 })
  await page.goto('./')
  const raised = await page.request.post(api, {
    data: {
      state: 'alarm',
      message: 'Collision danger: Nordic Star, closest in 9 minutes',
      path: 'navigation.collision'
    }
  })
  const { id } = (await raised.json()) as { id: string }
  try {
    expect((await page.request.post(`${api}/${id}/acknowledge`)).ok()).toBe(true)
    await open(page, 'dark', './#/notifications')
    await expect(page.getByRole('button', { name: 'Clear' })).toBeVisible()
    await shoot(page, 'notifications-clear')
  } finally {
    await page.request.delete(`${api}/${id}`)
  }
})

test('Notifications: one that ended', async ({ page }) => {
  const battery = (state: string) =>
    report(page, {
      'notifications.electrical.batteries.house.capacity.stateOfCharge': {
        state,
        message: 'House battery is at 20%',
        method: ['visual', 'sound']
      }
    })
  const anchor = (state: string) =>
    report(page, {
      'notifications.navigation.anchor': { state, message: 'The anchor is dragging', method: ['visual', 'sound'] }
    })
  await page.setViewportSize({ width: 1100, height: 400 })
  await page.clock.install()
  await open(page, 'dark', './#/notifications')
  try {
    await anchor('alarm')
    await expect(page.getByText('The anchor is dragging')).toBeVisible()
    await anchor('normal')
    await expect(page.getByText(/ended/)).toBeVisible()
    await battery('warn')
    await expect(page.getByText('House battery is at 20%')).toBeVisible()
    await page.clock.fastForward('12:00')
    await expect(page.getByText('Alarm · ended 12 min ago')).toBeVisible()
    await shoot(page, 'notifications-ended')
  } finally {
    await anchor('normal')
    await battery('normal')
  }
})

test('Notifications: an alarm over the page', async ({ page }) => {
  const anchor = (state: string) =>
    report(page, {
      'notifications.navigation.anchor': { state, message: 'The anchor is dragging', method: ['visual', 'sound'] }
    })
  await page.setViewportSize({ width: 1100, height: 640 })
  await open(page, 'dark', './')
  await expect(fuel(page)).toBeVisible()
  // The list of what is already there loads behind the page.
  await page.waitForTimeout(1500)
  try {
    await anchor('alarm')
    await expect(page.getByRole('region', { name: 'New notifications' })).toContainText('The anchor is dragging')
    await shoot(page, 'notifications-toast')
  } finally {
    await anchor('normal')
  }
})
