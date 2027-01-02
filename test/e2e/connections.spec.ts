import { once } from 'node:events'
import { createSocket } from 'node:dgram'
import { networkInterfaces } from 'node:os'
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import { NMEA0183_PORT, SERVER_PORT } from '../ports'
import { expect, test, tryEach, type Page } from '../server'

/*
 * A new connection is saved the way the standard admin UI saves it. That UI comes with the server, so these tests
 * add the same connection in both and compare them. When a new server saves something else, these fail.
 */

// The standard admin UI scrolls to its form, and a click on a form that is still moving can land beside its switch.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** What the form asks for, with the name of the same field in the standard admin UI. */
const FIELDS = [
  { label: /^Port/, name: 'device', value: '/dev/ttyUSB0' },
  { label: /^Baud rate/, name: 'baudrate', value: '57600' },
  { label: /^Address/, name: 'host', value: '127.0.0.1' },
  { label: /^Network port/, name: 'port', value: '10199' },
  { label: /^Sending port/, name: 'inputPort', value: '10198' },
  { label: /^Password/, name: 'password', value: 'maretron' },
  { label: /^Interface/, name: 'interface', value: 'can7' },
  { label: /^File/, name: 'filename', value: '/none.log' }
]

/** Each way to connect, by its title here and its value there. A test checks that none is missing. */
const KINDS: Record<string, { type: string; kinds: Record<string, string> }> = {
  'NMEA 2000': {
    type: 'NMEA2000',
    kinds: {
      'Actisense NGT-1, over USB': 'ngt-1-canboatjs',
      'Digital Yacht iKonvert, over USB': 'ikonvert-canboatjs',
      'Yacht Devices YDNU-02 or YDWG-02, over USB': 'ydwg02-usb-canboatjs',
      'Yacht Devices YDWG-02 or YDEN-02, over TCP': 'ydwg02-canboatjs',
      'Yacht Devices YDWG-02 or YDEN-02, over UDP': 'ydwg02-udp-canboatjs',
      'Digital Yacht NavLink 2, over TCP': 'navlink2-tcp-canboatjs',
      'Actisense W2K-1, N2K ASCII': 'w2k-1-n2k-ascii-canboatjs',
      'Actisense W2K-1, Actisense format': 'w2k-1-n2k-actisense-canboatjs',
      'CAN bus on Signal K’s computer (SocketCAN)': 'canbus-canboatjs',
      'Maretron IPG100, over TCP': 'maretron-ipg-canboatjs',
      'Another gateway, over TCP': 'n2k-ip-gateway-canboatjs',
      'canboat-pipeline, over TCP': 'canboat-csv-canboatjs',
      'Actisense NGT-1, over USB, read by canboat': 'ngt-1',
      'CAN bus on Signal K’s computer, read by canboat': 'canbus'
    }
  },
  'NMEA 0183': {
    type: 'NMEA0183',
    kinds: {
      'Serial port or USB': 'serial',
      'TCP, from another device': 'tcp',
      'TCP, sent to Signal K, usually on port 10110': 'tcpserver',
      UDP: 'udp',
      gpsd: 'gpsd'
    }
  }
}

const choose = async (page: Page, list: string, option: string) => {
  await page.getByRole('combobox', { name: list }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

/** Both UIs offer what needs canboat only where the server finds it, and it isn't on the computer these run on. */
const hasCanboat = (page: Page, has: boolean) =>
  page.context().route('**/skServer/hasAnalyzer', (route) => route.fulfill({ json: has }))

const startHere = async (page: Page, type: string) => {
  await page.goto('#/settings/connections')
  await page.getByRole('link', { name: 'Add connection' }).click()
  await choose(page, 'Type', type)
}

/** Adds a connection here, off so that nothing tries to reach it, and returns the fields it was asked for. */
async function addHere(page: Page, id: string, type: string, kind?: string, format?: string) {
  await startHere(page, type)
  await page.getByLabel(/^Name/).fill(id)
  await page.getByRole('switch', { name: 'Enabled' }).click()
  if (kind) await choose(page, 'Connection method', kind)
  const asked = []
  for (const field of FIELDS) {
    const input = page.getByLabel(field.label)
    if (!(await input.count())) continue
    await input.fill(field.value)
    asked.push(field)
  }
  if (format) await choose(page, 'Format', format)
  await page.getByRole('button', { name: 'Add connection' }).click()
  await expect(page).toHaveURL(new RegExp(`/connections/${id}$`))
  return asked
}

/** Adds the same connection in the standard admin UI. */
async function addThere(page: Page, id: string, type: string, chosen: [string, string], fields: typeof FIELDS) {
  await page.goto('/admin/#/data/connections/-')
  // It closes an open form when its list arrives.
  await expect(page.getByRole('cell', { name: 'nmea0183-sample-data', exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Add' }).click()
  await page.locator('select[name="type"]').selectOption(type)
  await page.locator('[name="id"]').fill(id)
  await page.locator('label:has([name="enabled"])').click()
  await expect(page.locator('[name="enabled"]')).not.toBeChecked()
  await page.locator(`select[name="options.${chosen[0]}"]`).selectOption(chosen[1])
  for (const { name, value } of fields) await page.locator(`input[name="options.${name}"]`).fill(value)
  const format = page.locator('select[name="options.format"]')
  if (await format.count()) await format.selectOption('ydraw')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByRole('button', { name: 'Apply' })).toHaveCount(0)
  // Its list has arrived again, so it won't close the next form.
  await expect(page.getByRole('cell', { name: id, exact: true }).first()).toBeVisible()
}

type Saved = { id: string; options: Record<string, unknown> }

const connections = async (page: Page) => (await (await page.request.get('/skServer/providers')).json()) as Saved[]

/** How each of the two was saved. */
async function readBoth(page: Page, names = ['here', 'there']) {
  const list = await connections(page)
  return names.map((name) => {
    const { id: _, ...saved } = list.find(({ id }) => id === name)!
    return saved
  })
}

// Also after a test that failed halfway, since the next one adds the same two.
test.afterEach(async ({ page }) => {
  for (const { id } of await connections(page)) {
    if (!/^t?here(-|$)/.test(id)) continue
    expect((await page.request.delete(`/skServer/providers/${id}`)).ok()).toBe(true)
  }
})

/** The same settings in the same form: the other UI saves numbers as they were typed. */
const comparable = ({ options, ...rest }: Omit<Saved, 'id'>) => ({
  ...rest,
  options: Object.fromEntries(
    Object.entries(options).map(([name, value]) => {
      // The server makes one up for each connection.
      if (name === 'uniqueNumber') return [name, typeof value]
      return [name, /^\d+$/.test(String(value)) ? Number(value) : value]
    })
  )
})

for (const [title, { type, kinds }] of Object.entries(KINDS)) {
  test(`compares every way to connect to ${title}`, async ({ page }) => {
    await hasCanboat(page, true)
    await startHere(page, title)
    await page.getByRole('combobox', { name: 'Connection method' }).click()
    await expect(page.getByRole('option')).toHaveText(Object.keys(kinds))
  })

  // One test for all of them, with each UI left open in a tab of its own, because opening the standard one again takes
  // longer than adding a connection in it.
  test(`saves every way to connect to ${title} as the standard admin UI does`, async ({ page, context }) => {
    test.slow()
    await hasCanboat(page, true)
    const standard = await context.newPage()
    await tryEach(
      Object.entries(kinds),
      ([kind]) => kind,
      async ([kind, value]) => {
        const names = [`here-${value}`, `there-${value}`]
        const format = value === 'n2k-ip-gateway-canboatjs' ? 'Yacht Devices RAW' : undefined
        try {
          const fields = await addHere(page, names[0]!, title, kind, format)
          await addThere(standard, names[1]!, type, ['type', value], fields)
        } catch (error) {
          // Leaves no half-filled form to the next one.
          for (const tab of [page, standard]) await tab.goto('about:blank')
          throw error
        }
        const [here, there] = await readBoth(page, names)
        const { options, ...rest } = comparable(there!)
        // It leaves this on every new connection, and only NMEA 2000 reads it.
        if (type !== 'NMEA2000') delete options.useCanName
        expect.soft(comparable(here!), kind).toEqual({ ...rest, options })
      }
    )
  })
}

for (const [format, value] of [
  ['NMEA 0183', 'NMEA0183'],
  ['NMEA 2000, read by canboat', 'NMEA2000']
] as const)
  test(`saves playback of ${format} from a file as the standard admin UI does`, async ({ page }) => {
    await hasCanboat(page, true)
    const fields = await addHere(page, 'here', 'Playback from a file', undefined, format)
    await addThere(page, 'there', 'FileStream', ['dataType', value], fields)
    const [here, there] = await readBoth(page)
    expect(comparable(here!)).toEqual(comparable(there!))
  })

test('saves Signal K over a serial port as the standard admin UI does', async ({ page }) => {
  const fields = await addHere(page, 'here', 'Signal K', 'Serial port or USB')
  await addThere(page, 'there', 'SignalK', ['type', 'serial'], fields)
  const [here, there] = (await readBoth(page)).map((saved) => comparable(saved!))
  // It leaves this on every new connection, and only NMEA 2000 reads it.
  delete there!.options.useCanName
  expect(here).toEqual(there)
})

const add = async (page: Page, connection: object) =>
  expect((await page.request.post('/skServer/providers', { data: connection })).ok()).toBe(true)

test('offers what needs canboat only where it is installed, and keeps a connection that uses it', async ({ page }) => {
  await add(page, { id: 'here', enabled: false, type: 'NMEA2000', options: { type: 'canbus', interface: 'can3' } })
  await hasCanboat(page, false)
  await startHere(page, 'NMEA 2000')
  await page.getByRole('combobox', { name: 'Connection method' }).click()
  await expect(page.getByRole('option', { name: 'Another gateway, over TCP' })).toBeVisible()
  await expect(page.getByRole('option', { name: /read by canboat/ })).toHaveCount(0)
  await page.goto('#/settings/connections/here')
  await page.reload()
  await expect(page.getByLabel(/^Interface/)).toHaveValue('can3')
})

// The app can't ask before it leaves for an address typed by hand.
test('leaves behind what was typed when the address changes by hand', async ({ page }) => {
  const options = { type: 'tcp', host: 'plotter', port: 10110 }
  await add(page, { id: 'here', enabled: false, logging: false, type: 'NMEA0183', options })
  await startHere(page, 'NMEA 2000')
  await page.getByLabel(/^Name/).fill('half')
  await choose(page, 'Connection method', 'Another gateway, over TCP')
  await page.getByLabel(/^Address/).fill('elsewhere')
  await page.goto('#/settings/connections/here')
  await expect(page.getByRole('heading', { name: 'here' })).toBeVisible()
  await expect(page.getByLabel(/^Address/)).toHaveValue('plotter')
  await expect(page.getByLabel(/^Name/)).toHaveValue('here')
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)

  const users = '/skServer/security/users'
  try {
    for (const name of ['mate', 'cook'])
      expect((await page.request.post(`${users}/${name}`, { data: { type: 'readonly', password: 'x' } })).ok()).toBe(
        true
      )
    await page.goto('#/settings/users/mate')
    await page.getByLabel(/^New password/).fill('for the mate')
    await page.goto('#/settings/users/cook')
    await expect(page.getByRole('heading', { name: 'cook' })).toBeVisible()
    await expect(page.getByLabel(/^New password/)).toHaveValue('')
  } finally {
    for (const name of ['mate', 'cook']) await page.request.delete(`${users}/${name}`)
  }
})

test('changes one that the standard admin UI saved', async ({ page }) => {
  // It saves ports as text, and nothing for a format left at its default.
  const options = { type: 'maretron-ipg-canboatjs', host: 'ipg', port: '6500', password: 'secret', deviceInstance: 3 }
  await add(page, { id: 'here', enabled: false, logging: false, type: 'NMEA2000', options })
  await add(page, {
    id: 'there',
    enabled: false,
    logging: false,
    type: 'NMEA2000',
    options: { type: 'n2k-ip-gateway-canboatjs', host: 'gateway', port: '2500' }
  })
  await page.goto('#/settings/connections/there')
  await expect(page.getByRole('combobox', { name: 'Format' })).toContainText('candump3')
  // Opening it isn't a change.
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)

  await page.goto('#/settings/connections/here')
  await expect(page.getByLabel(/^Password/)).toHaveAttribute('type', 'password')
  await page.getByLabel(/^Password/).fill('a"b')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Signal K can’t use a password with quotation marks or tabs')).toBeVisible()
  await page.getByLabel(/^Password/).fill('')
  await page.getByLabel(/^Address/).fill('ipg.local')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)
  const [here] = await readBoth(page)
  expect(here!.options).toEqual({ ...options, host: 'ipg.local', port: 6500, password: '' })
})

test('keeps what Save found wrong when the serial ports and canboat answer late', async ({ page }) => {
  const options = { type: 'maretron-ipg-canboatjs', host: 'ipg', port: '6500', password: 'secret' }
  await add(page, { id: 'here', enabled: false, logging: false, type: 'NMEA2000', options })
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  const late = {
    '**/skServer/serialports': { serialports: [{ path: '/dev/ttyUSB7' }] },
    '**/skServer/hasAnalyzer': true
  }
  for (const [address, json] of Object.entries(late))
    await page.route(address, async (route) => {
      await held
      await route.fulfill({ json })
    })
  await page.goto('#/settings/connections/here')
  await page.getByLabel(/^Password/).fill('a"b')
  await page.getByRole('button', { name: 'Save' }).click()
  const problem = page.getByText('Signal K can’t use a password with quotation marks or tabs')
  await expect(problem).toBeVisible()

  const answers = Object.keys(late).map((address) => page.waitForResponse(address))
  answer()
  await Promise.all(answers)
  // Both change what the form offers: the ports it suggests, and the ways of connecting that need canboat.
  await page.getByRole('combobox', { name: 'Connection method' }).click()
  await expect(page.getByRole('option', { name: /read by canboat/ }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(problem).toBeVisible()
})

test('shows that a connection opens, after its switch', async ({ page }) => {
  await add(page, {
    id: 'here',
    enabled: false,
    logging: false,
    type: 'NMEA0183',
    options: { type: 'udp', port: '10110' }
  })
  await page.goto('#/settings/connections')
  const row = page.locator('main div:has(> a)').filter({ has: page.getByRole('switch', { name: 'here enabled' }) })
  const toggle = await row.getByRole('switch', { name: 'here enabled' }).boundingBox()
  const chevron = await row.locator('.lucide-chevron-right').boundingBox()
  expect(chevron!.x).toBeGreaterThan(toggle!.x + toggle!.width)
  // The chevron is part of what opens the page.
  await page.mouse.click(chevron!.x + chevron!.width / 2, chevron!.y + chevron!.height / 2)
  await expect(page).toHaveURL(/#\/settings\/connections\/here$/)
})

/* The bus as each kind of gateway sends it: the rate of turn, from a device at address 14. */
const GATEWAYS: Record<string, { kind: string; send: (socket: Socket) => void }> = {
  maretron: {
    kind: 'maretron-ipg-canboatjs',
    send: (socket) => {
      socket.write('CONNECTED\t1\0')
      socket.write(Buffer.from('a5a3f1130e08ff5e7d0000ffffff', 'hex'))
    }
  },
  gateway: {
    kind: 'n2k-ip-gateway-canboatjs',
    send: (socket) => socket.write('(1502979132.106111) can0 09F1130E#FF5E7D0000FFFFFF\n')
  },
  pipeline: {
    kind: 'canboat-csv-canboatjs',
    send: (socket) => socket.write('2026-05-29T19:16:04.826Z,2,127251,14,255,8,ff,5e,7d,00,00,ff,ff,ff\r\n')
  }
}

const sourcesOf = async (page: Page, path: string) => {
  const response = await page.request.get(`/signalk/v1/api/vessels/self/${path}`)
  return response.ok() ? JSON.stringify(await response.json()) : ''
}

for (const [name, { kind, send }] of Object.entries(GATEWAYS))
  test(`hears a ${name}`, async ({ page }) => {
    const sockets: Socket[] = []
    const server: Server = createServer((socket) => {
      sockets.push(socket)
      socket.on('error', () => {})
      const timer = setInterval(() => send(socket), 500)
      socket.on('close', () => clearInterval(timer))
    }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo
    try {
      const options = { type: kind, host: '127.0.0.1', port, inputPort: port, useCanName: true }
      await add(page, { id: name, enabled: true, type: 'NMEA2000', options })
      await expect.poll(() => sourcesOf(page, 'navigation/rateOfTurn'), { timeout: 30_000 }).toContain(`${name}.`)
    } finally {
      await page.request.delete(`/skServer/providers/${name}`)
      for (const socket of sockets) socket.destroy()
      server.close()
    }
  })

test('hears what is sent to Signal K’s own NMEA 0183 port', async ({ page }) => {
  await add(page, { id: 'own-port', enabled: true, type: 'NMEA0183', options: { type: 'tcpserver' } })
  const socket = connect(NMEA0183_PORT, '127.0.0.1')
  try {
    await once(socket, 'connect')
    const timer = setInterval(() => socket.write('$IIROT,35.6,A*16\r\n'), 500)
    socket.on('close', () => clearInterval(timer))
    await expect.poll(() => sourcesOf(page, 'navigation/rateOfTurn')).toContain('own-port.')
  } finally {
    await page.request.delete('/skServer/providers/own-port')
    socket.destroy()
  }
})

test('fills in the form from what Signal K hears on the network', async ({ page }) => {
  test.slow()
  // What a Digital Yacht WLN10 sends to everyone. Signal K listens for it for a few seconds.
  const wind = createSocket('udp4')
  const sending = setInterval(() => wind.send('$IIMWV,084.0,R,10.4,N,A*04\r\n', 2000, '127.0.0.1'), 100)
  try {
    const found = page.getByRole('main').getByRole('link', { name: 'WLN10 NMEA 0183' })
    // It listens on a port that every server on this computer shares, so another one's search can be in the way.
    await expect(async () => {
      await page.goto('about:blank')
      await page.goto('#/settings/connections/new')
      await expect(found).toBeVisible({ timeout: 6000 })
    }).toPass()
    await found.click()
    await expect(page.getByRole('heading', { name: 'Discovered connections' })).toHaveCount(0)
    await expect(page.getByRole('combobox', { name: 'Type' })).toContainText('NMEA 0183')
    await expect(page.getByRole('combobox', { name: 'Connection method' })).toContainText('UDP')
    await expect(page.getByLabel(/^Network port/)).toHaveValue('2000')
    await expect(page.getByLabel(/^Name/)).toHaveValue('WLN10')
    await page.getByLabel(/^Name/).fill('here')
    await expect(page.getByRole('switch', { name: 'Enabled' })).toBeChecked()
    // Removing one that is on makes the server report an error, which the next test would see. See docs/server-issues.md.
    await page.getByRole('switch', { name: 'Enabled' }).click()
    await page.getByRole('button', { name: 'Add connection' }).click()
    await expect(page).toHaveURL(/\/connections\/here$/)
    const [saved] = (await connections(page)).filter(({ id }) => id === 'here')
    expect(saved).toMatchObject({ enabled: false, type: 'NMEA0183', options: { type: 'udp', port: 2000 } })
    // It is still being heard, and isn't offered again.
    await page.goto('#/settings/connections/new')
    await expect(page.getByRole('heading', { name: 'Discovered connections' })).toBeVisible()
    await expect(found).toHaveCount(0)
  } finally {
    clearInterval(sending)
    wind.close()
  }
})

test('lists what was found over the form, and keeps what was typed', async ({ page }) => {
  let send: (message: object) => void = () => {}
  await page.routeWebSocket('**/signalk/v1/stream**', (socket) => {
    socket.connectToServer()
    send = (message) => socket.send(JSON.stringify(message))
  })
  await page.route('**/skServer/runDiscovery', (route) => route.fulfill({ json: 'Discovery started' }))
  await page.goto('#/settings/connections/new')
  const heading = page.getByRole('heading', { name: 'Discovered connections' })
  await expect(heading).toBeVisible()
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible()
  await page.getByLabel(/^Name/).fill('mine')
  const options = { type: 'ws', host: 'openplotter.local', port: 3000 }
  const id = 'ws-openplotter.local:3000 (10.0.0.9)'
  send({ type: 'DISCOVERY_CHANGED', data: [{ id, type: 'SignalK', enabled: false, editable: true, options }] })
  const row = page.getByRole('link', { name: 'openplotter.local Signal K' })
  await expect(page.getByRole('status', { name: 'Loading' })).toHaveCount(0)
  await expect(page.getByLabel(/^Name/)).toHaveValue('mine')
  await row.click()
  const dialog = page.getByRole('alertdialog', { name: 'Leave without saving?' })
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.getByLabel(/^Name/)).toHaveValue('mine')
  await row.click()
  await dialog.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByLabel(/^Name/)).toHaveValue('openplotter')
  await expect(page.getByRole('switch', { name: 'Enabled' })).not.toBeChecked()
  await expect(page.getByLabel(/^Address/)).toHaveValue('openplotter.local')
  // Back to the list, which is still there.
  await page.goBack()
  await expect(row).toBeVisible()
  await expect(page.getByLabel(/^Name/)).toHaveValue('')
})

test('has only the form when nothing is found', async ({ page }) => {
  await page.clock.install()
  await page.route('**/skServer/runDiscovery', (route) => route.fulfill({ json: 'Discovery started' }))
  await page.goto('#/settings/connections/new')
  const heading = page.getByRole('heading', { name: 'Discovered connections' })
  await expect(heading).toBeVisible()
  await page.clock.fastForward(11_000)
  await expect(heading).toHaveCount(0)
  await expect(page.getByLabel(/^Name/)).toBeVisible()
})

test.describe('access to another Signal K server', () => {
  type Waiting = { accessIdentifier: string }
  const waiting = async (page: Page) =>
    ((await (await page.request.get('/skServer/security/access/requests')).json()) as Waiting[]).find((r) =>
      r.accessIdentifier.startsWith('here-')
    )
  const answer = async (page: Page, how: 'approved' | 'denied') => {
    await expect.poll(() => waiting(page)).toBeTruthy()
    const { accessIdentifier: id } = (await waiting(page))!
    const data = { permissions: 'readwrite', expiration: 'NEVER' }
    expect((await page.request.put(`/skServer/security/access/requests/${id}/${how}`, { data })).ok()).toBe(true)
    return id
  }

  // The server stands in for the other one, and asks itself. It refuses to ask this computer by the name localhost.
  const host = Object.values(networkInterfaces())
    .flat()
    .find((each) => each && !each.internal && each.family === 'IPv4')?.address
  test.skip(!host, 'This computer has no address on a network')

  // It's off, so that it doesn't also feed itself.
  test.beforeEach(async ({ page }) => {
    const options = { type: 'ws', host, port: SERVER_PORT, selfHandling: 'noSelf' }
    const data = { id: 'here', type: 'SignalK', enabled: false, logging: false, options }
    expect((await page.request.post('/skServer/providers', { data })).ok()).toBe(true)
    await page.goto('#/settings/connections/here')
  })

  // One that a test left behind would be answered in place of the next one's.
  test.afterEach(async ({ page }) => {
    while (await waiting(page)) await answer(page, 'denied')
  })

  const token = (page: Page) => page.getByLabel('Authentication token')
  const saved = async (page: Page) => (await connections(page)).find(({ id }) => id === 'here')!.options.token

  test('is asked for, and saved once it is approved', async ({ page }) => {
    await page.getByRole('button', { name: 'Request access' }).click()
    await expect(page.getByText('Waiting for approval')).toBeVisible()
    await expect(token(page)).toHaveCount(0)
    // The answer is found by whoever comes back to the page.
    await page.reload()
    await expect(page.getByText('Waiting for approval')).toBeVisible()
    const device = await answer(page, 'approved')
    try {
      await expect(token(page)).toHaveValue(/./)
      await expect(page.getByText('Read and write')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Request access' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)
      // Another address doesn't get the token before it is saved.
      const sent: string[] = []
      page.on('request', (request) => sent.push(request.url()))
      await page.getByLabel(/^Address/).fill('elsewhere.local')
      await expect(page.getByText('Read and write')).toHaveCount(0)
      expect(sent.filter((url) => url.includes('testSignalKConnection'))).toEqual([])
      await page.getByLabel(/^Address/).fill(host!)
      expect(await saved(page)).toBe(await token(page).inputValue())
      await token(page).fill('')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByRole('button', { name: 'Request access' })).toBeVisible()
      await expect.poll(() => saved(page)).toBe('')
    } finally {
      await page.request.delete(`/skServer/security/devices/${device}`)
    }
  })

  test('is saved to the connection that asked, as it is by then, and again when that fails', async ({ page }) => {
    await page.getByRole('button', { name: 'Request access' }).click()
    await expect(page.getByText('Waiting for approval')).toBeVisible()
    // Someone else changes it, and adds another to the same server.
    const here = (await connections(page)).find(({ id }) => id === 'here')!
    const change = await page.request.put('/skServer/providers/here', { data: { ...here, logging: true } })
    expect(change.ok()).toBe(true)
    const other = { ...here, id: 'there', options: { ...here.options, token: 'its-own' } }
    expect((await page.request.post('/skServer/providers', { data: other })).ok()).toBe(true)
    await page.route('**/skServer/providers/here', (route) => route.fulfill({ status: 500, body: 'No' }), { times: 1 })
    const device = await answer(page, 'approved')
    try {
      await expect(page.getByText('Couldn’t save')).toBeVisible()
      await expect(page.getByText('Read and write')).toBeVisible()
      const all = await connections(page)
      expect(all.find(({ id }) => id === 'here')).toMatchObject({
        logging: true,
        options: { token: expect.stringMatching(/./) as unknown }
      })
      expect(all.find(({ id }) => id === 'there')!.options.token).toBe('its-own')
    } finally {
      await page.request.delete(`/skServer/security/devices/${device}`)
    }
    // Its device is gone from the other server, so it can ask again.
    await page.reload()
    await expect(page.getByRole('button', { name: 'Request access' })).toBeVisible()
    await page.goto('#/settings/connections/there')
    await expect(token(page)).toHaveValue('its-own')
  })

  test('waits on under a new name, and is dropped when the address changes', async ({ page }) => {
    await page.getByRole('button', { name: 'Request access' }).click()
    await expect(page.getByText('Waiting for approval')).toBeVisible()
    await page.getByLabel(/^Name/).fill('there')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page).toHaveURL(/\/connections\/there$/)
    await page.reload()
    await expect(page.getByText('Waiting for approval')).toBeVisible()
    const there = (await connections(page)).find(({ id }) => id === 'there')!
    const data = { ...there, options: { ...there.options, host: 'elsewhere.local' } }
    expect((await page.request.put('/skServer/providers/there', { data })).ok()).toBe(true)
    const device = await answer(page, 'approved')
    try {
      await expect(page.getByText('The connection has changed.')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Request access' })).toBeVisible()
      expect((await connections(page)).find(({ id }) => id === 'there')!.options.token).toBeFalsy()
    } finally {
      await page.request.delete(`/skServer/security/devices/${device}`)
    }
  })

  test('waits on under a new name when someone leaves before it is saved', async ({ page }) => {
    await page.getByRole('button', { name: 'Request access' }).click()
    await expect(page.getByText('Waiting for approval')).toBeVisible()
    let answerSave = () => {}
    const isLeft = new Promise<void>((resolve) => (answerSave = resolve))
    await page.route('**/skServer/providers/here', async (route) => {
      await isLeft
      await route.continue()
    })
    await page.getByLabel(/^Name/).fill('there')
    const sent = page.waitForRequest('**/skServer/providers/here')
    await page.getByRole('button', { name: 'Save' }).click()
    await sent
    await page.evaluate(() => (location.hash = '#/settings/boat'))
    await expect(page.getByRole('heading', { name: 'Boat', exact: true })).toBeVisible()
    const isSaved = page.waitForResponse('**/skServer/providers/here')
    answerSave()
    expect((await isSaved).ok()).toBe(true)
    await page.goto('#/settings/connections/there')
    await expect(page.getByText('Waiting for approval')).toBeVisible()
  })

  test('says when it is denied, and can be asked for again or canceled', async ({ page }) => {
    await page.getByRole('button', { name: 'Request access' }).click()
    await answer(page, 'denied')
    await expect(page.getByText('Your request was denied')).toBeVisible()
    await page.getByLabel(/^Address/).fill('elsewhere.local')
    await expect(page.getByRole('button', { name: 'Request access' })).toBeDisabled()
    await page.getByLabel(/^Address/).fill(host!)
    await page.getByRole('button', { name: 'Request access' }).click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('button', { name: 'Request access' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: 'Request access' })).toBeVisible()
  })
})

test('counts a connection as changed only when Signal K says so', async ({ page }) => {
  const options = { type: 'tcp', host: 'plotter.local', port: 10110 }
  const data = { id: 'here-plotter', type: 'NMEA0183', enabled: false, logging: false, options }
  expect((await page.request.post('/skServer/providers', { data })).ok()).toBe(true)
  const sent: string[] = []
  // Something between this UI and Signal K, such as a proxy with its sign-in page.
  await page.route('**/skServer/providers/here-plotter', (route) => {
    sent.push(route.request().method())
    return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>Sign in</title>' })
  })
  const isRefused = async (title: string) => {
    const messages = page.getByRole('region', { name: 'Messages' })
    await expect(messages).toContainText(title)
    await expect(messages).toContainText('Signal K answered with something else.')
  }
  await page.goto('#/settings/connections')
  const isOn = page.getByRole('switch', { name: 'here-plotter enabled' })
  await isOn.click()
  await isRefused('Couldn’t change it')
  await expect(isOn).not.toBeChecked()

  await page.getByRole('link', { name: /^here-plotter/ }).click()
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('chart')
  await page.getByRole('button', { name: 'Save' }).click()
  await isRefused('Couldn’t save')
  await expect(name).toHaveValue('chart')
  await expect(page).toHaveURL(/\/connections\/here-plotter$/)
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Remove connection' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await isRefused('Couldn’t remove it')
  await expect(page).toHaveURL(/\/connections\/here-plotter$/)
  expect(sent).toEqual(['PUT', 'PUT', 'DELETE'])
})

test('says what to enter when a name is left empty, and adds nothing', async ({ page }) => {
  let added = 0
  await page.route('**/skServer/providers', (route) => {
    if (route.request().method() === 'POST') added++
    return route.continue()
  })
  await page.route('**/skServer/runDiscovery', (route) => route.fulfill({ json: 'Discovery started' }))
  await page.goto('#/settings/connections/new')
  const name = page.getByLabel('Name', { exact: true })
  await name.click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await name.press('Tab')
  await expect(page.getByRole('alert')).toHaveText('Enter a name')
  await name.fill('gps')
  await expect(page.getByRole('alert')).toHaveCount(0)

  // The error makes the page longer, and the click still lands on the button.
  await name.fill('')
  await page.getByRole('button', { name: 'Add connection' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a name' })).toBeVisible()
  await expect(name).toBeFocused()
  expect(added).toBe(0)
})

test('says nothing yet about an address that has only just become required', async ({ page }) => {
  await page.route('**/skServer/runDiscovery', (route) => route.fulfill({ json: 'Discovery started' }))
  await page.goto('#/settings/connections/new')
  const method = page.getByRole('combobox', { name: 'Connection method' })
  const choose = async (name: RegExp) => {
    await method.click()
    await page.getByRole('option', { name }).click()
  }
  await choose(/^Yacht Devices YDWG-02.*UDP/)
  await page.getByLabel('Network port').fill('1457')
  await page.getByLabel('Address').click()
  await page.keyboard.press('Tab')
  await choose(/^Digital Yacht NavLink 2/)
  await expect(page.getByLabel('Address')).toHaveAttribute('required', '')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('keeps what both types have while the type changes, and asks for a network port', async ({ page }) => {
  let added = 0
  page.on(
    'request',
    (request) => (added += Number(request.method() === 'POST' && request.url().endsWith('/providers')))
  )
  await page.route('**/skServer/runDiscovery', (route) => route.fulfill({ json: 'Discovery started' }))
  await page.goto('#/settings/connections/new')
  const choose = async (menu: string, name: string) => {
    await page.getByRole('combobox', { name: menu }).click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  const baudRate = page.getByLabel('Baud rate')
  await choose('Type', 'NMEA 0183')
  await expect(baudRate).toHaveValue('4800')
  await choose('Type', 'Playback from a file')
  await expect(baudRate).toHaveCount(0)
  await choose('Type', 'NMEA 2000')
  await expect(baudRate).toHaveValue('115200')

  await choose('Connection method', 'Digital Yacht NavLink 2, over TCP')
  await page.getByLabel('Name', { exact: true }).fill('navlink')
  await page.getByLabel('Address').fill('10.0.0.7')
  await page.getByRole('button', { name: 'Add connection' }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter a network port')
  expect(added).toBe(0)

  // A port that was filled in goes with what it was for, and comes back with it.
  const port = page.getByLabel('Network port')
  await choose('Connection method', 'Maretron IPG100, over TCP')
  await expect(port).toHaveValue('6543')
  await choose('Connection method', 'Digital Yacht NavLink 2, over TCP')
  await expect(port).toHaveValue('')
  await page.getByLabel('Address').fill('10.0.0.8')
  await choose('Connection method', 'Maretron IPG100, over TCP')
  await expect(port).toHaveValue('6543')

  await port.fill('1457')
  await choose('Type', 'Signal K')
  await expect(page.getByRole('combobox', { name: 'Connection method' })).toContainText('WebSocket')
  await expect(page.getByLabel('Address')).toHaveValue('10.0.0.8')
  await expect(port).toHaveValue('1457')
})

test('keeps the type of a connection that runs a command', async ({ page }) => {
  const options = { command: 'cat /tmp/nmea', dataType: 'NMEA0183' }
  const saved = { id: 'shell', type: 'Execute', enabled: false, logging: false, options, editable: true }
  // Signal K refuses a change to one, unless it is started to allow it.
  const refusal = 'Execute connections run a shell command on the server.'
  let sent: unknown
  await page.route('**/skServer/providers', (route) => route.fulfill({ json: [saved] }))
  await page.route('**/skServer/providers/shell', (route) => {
    sent = route.request().postDataJSON()
    return route.fulfill({ status: 400, contentType: 'text/plain', body: refusal })
  })
  await page.goto('#/settings/connections/shell')
  const type = page.getByRole('combobox', { name: 'Type' })
  await expect(type).toContainText('Execute')
  await page.getByRole('switch', { name: 'Keep a data log' }).click()
  await expect(type).toContainText('Execute')
  await page.getByRole('button', { name: /^Save/ }).click()
  await expect(page.getByText(refusal)).toBeVisible()
  expect(sent).toMatchObject({ id: 'shell', type: 'Execute', logging: true, options })
})

test('says what to enter in an address that was saved empty', async ({ page }) => {
  const saved = { id: 'mast', type: 'SignalK', enabled: false, options: { type: 'ws', host: '', port: 3000 } }
  await page.route('**/skServer/providers', (route) => route.fulfill({ json: [saved] }))
  await page.goto('#/settings/connections/mast')
  await page.getByLabel('Address').click()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('alert')).toHaveText('Enter an address')
  // Saving it says so too, and saves nothing.
  let isSaved = false
  page.on('request', (request) => (isSaved ||= request.method() === 'PUT'))
  await page.getByRole('switch', { name: 'Keep a data log' }).click()
  await page.getByRole('button', { name: /^Save/ }).click()
  await expect(page.getByLabel('Address')).toBeFocused()
  expect(isSaved).toBe(false)
})

test('says that the connections couldn’t be loaded when one is saved and can’t be read back', async ({ page }) => {
  await startHere(page, 'NMEA 0183')
  await page.getByLabel(/^Name/).fill('here')
  await page.getByRole('switch', { name: 'Enabled' }).click()
  await choose(page, 'Connection method', 'TCP, from another device')
  await page.getByLabel(/^Address/).fill('plotter')
  // The server saves it, and then stops answering.
  let isDown = true
  await page.route('**/skServer/providers', (route) =>
    isDown && route.request().method() === 'GET' ? route.fulfill({ status: 503, body: 'Down' }) : route.fallback()
  )
  await page.getByRole('button', { name: 'Add connection' }).click()
  await expect(page).toHaveURL(/\/connections\/here$/)
  await expect(page.getByText('Couldn’t load the connections')).toBeVisible()
  await expect(page.getByText('There’s no such connection')).toHaveCount(0)
  isDown = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByLabel(/^Address/)).toHaveValue('plotter')
})

test('opens the connection whose name has %2F in it, and not the one with a slash there', async ({ page }) => {
  const named = (id: string, host: string) => ({
    id,
    enabled: false,
    logging: false,
    type: 'NMEA0183',
    options: { type: 'tcp', host, port: 10110 }
  })
  const ids = ['mast%2Fhead', 'mast/head']
  try {
    await add(page, named(ids[0]!, 'encoded'))
    await add(page, named(ids[1]!, 'slash'))
    await page.goto('#/settings/connections')
    await page.getByRole('link', { name: /^mast%2Fhead/ }).click()
    await expect(page.getByRole('heading', { name: 'mast%2Fhead' })).toBeVisible()
    await expect(page.getByLabel(/^Address/)).toHaveValue('encoded')
    await page.goto(`#/settings/connections/${encodeURIComponent(ids[1]!)}`)
    await expect(page.getByRole('heading', { name: 'mast/head' })).toBeVisible()
    await expect(page.getByLabel(/^Address/)).toHaveValue('slash')
  } finally {
    for (const { id } of await connections(page)) {
      if (ids.includes(id))
        expect((await page.request.delete(`/skServer/providers/${encodeURIComponent(id)}`)).ok()).toBe(true)
    }
  }
})

test('says a read failed when a web page answers in place of Signal K', async ({ page }) => {
  // What a proxy in front of Signal K does once its own session has ended.
  await page.route('**/skServer/providers', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!DOCTYPE html><html><body>Sign in</body></html>' })
  )
  await page.goto('#/settings/connections')
  const main = page.getByRole('main')
  await expect(main.getByText('Couldn’t load the connections')).toBeVisible({ timeout: 20_000 })
  await expect(main.getByText('Signal K answered with something else.')).toBeVisible()
  await page.unroute('**/skServer/providers')
  await main.getByRole('button', { name: 'Try again' }).click()
  await expect(main.getByText('Couldn’t load the connections')).toHaveCount(0)
})

test('disables the connection as it is by now, not as the list last read it', async ({ page }) => {
  const helm = (host: string) => ({
    id: 'helm',
    enabled: true,
    logging: false,
    type: 'NMEA0183',
    options: { type: 'tcp', host, port: 10110 }
  })
  try {
    await add(page, helm('plotter-old'))
    await page.goto('#/settings/connections')
    const enabled = page.getByRole('switch', { name: 'helm enabled' })
    await expect(enabled).toBeChecked()
    // Its address is changed on another screen, and nothing tells this list.
    expect((await page.request.put('/skServer/providers/helm', { data: helm('plotter-new') })).ok()).toBe(true)
    await enabled.click()
    await expect(enabled).not.toBeChecked()
    const saved = (await connections(page)).find((c) => c.id === 'helm') as unknown as ReturnType<typeof helm>
    expect(saved.enabled).toBe(false)
    expect(saved.options.host).toBe('plotter-new')
    // One that was deleted elsewhere is not saved again.
    await page.goto('#/settings/connections')
    await expect(enabled).toBeVisible()
    await page.request.delete('/skServer/providers/helm')
    await enabled.click()
    await expect(page.getByText('The connection has changed.')).toBeVisible()
    expect((await connections(page)).some((c) => c.id === 'helm')).toBe(false)
  } finally {
    await page.request.delete('/skServer/providers/helm')
  }
})

test('saves nothing when the connection can’t be read, or has a pipeline of its own by now', async ({ page }) => {
  const helm = {
    id: 'helm',
    enabled: true,
    logging: false,
    type: 'NMEA0183',
    options: { type: 'tcp', host: 'plotter', port: 10110 }
  }
  let saves = 0
  let answer: 'fails' | 'custom' | undefined
  try {
    await add(page, helm)
    await page.goto('#/settings/connections')
    const enabled = page.getByRole('switch', { name: 'helm enabled' })
    await expect(enabled).toBeChecked()
    await page.route('**/skServer/providers/helm', (route) => {
      if (route.request().method() === 'PUT') saves++
      return route.continue()
    })
    await page.route('**/skServer/providers', async (route) => {
      if (route.request().method() !== 'GET' || !answer) return route.continue()
      if (answer === 'fails') {
        // Only the switch's own read fails; the list's read after it goes through.
        answer = undefined
        return route.fulfill({ status: 500, body: 'Out of order' })
      }
      const list = (await (await route.fetch()).json()) as { id: string }[]
      return route.fulfill({ json: list.map((c) => (c.id === 'helm' ? { ...c, editable: false } : c)) })
    })
    answer = 'fails'
    await enabled.click()
    await expect(page.getByText('Couldn’t change it')).toBeVisible()
    await expect(enabled).toBeChecked()
    answer = 'custom'
    await enabled.click()
    await expect(page.getByText('The connection has changed.')).toBeVisible()
    // The list is read again, and one with a pipeline of its own has no switch.
    await expect(enabled).toHaveCount(0)
    expect(saves).toBe(0)
    expect((await connections(page)).find((c) => c.id === 'helm')).toMatchObject({ enabled: true })
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await page.request.delete('/skServer/providers/helm')
  }
})
