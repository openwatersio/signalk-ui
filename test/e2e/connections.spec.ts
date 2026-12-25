import { expect, test, type Page } from '../server'

/*
 * A new connection is saved the way the standard admin UI saves it. That UI comes with the server, so each test adds the
 * same connection in both and compares them. When a new server saves something else, these fail.
 */

/** What the form asks for, with the name of the same field in the standard admin UI. */
const FIELDS = [
  { label: /^Port/, name: 'device', value: '/dev/ttyUSB0' },
  { label: /^Baud rate/, name: 'baudrate', value: '57600' },
  { label: /^Address/, name: 'host', value: '127.0.0.1' },
  { label: /^Network port/, name: 'port', value: '10199' },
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
      'CAN bus on Signal K’s computer (SocketCAN)': 'canbus-canboatjs'
    }
  },
  'NMEA 0183': {
    type: 'NMEA0183',
    kinds: { 'Serial port or USB': 'serial', 'TCP, from another device': 'tcp', UDP: 'udp', gpsd: 'gpsd' }
  }
}

const choose = async (page: Page, list: string, option: string) => {
  await page.getByRole('combobox', { name: list }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

const startHere = async (page: Page, type: string) => {
  await page.goto('#/settings/connections')
  await page.getByRole('link', { name: 'Add connection' }).click()
  await choose(page, 'Type', type)
}

/** Adds a connection here, off so that nothing tries to reach it, and returns the fields it was asked for. */
async function addHere(page: Page, id: string, type: string, kind?: string) {
  await startHere(page, type)
  await page.getByLabel(/^Name/).fill(id)
  await page.getByRole('switch', { name: 'Turned on' }).click()
  if (kind) await choose(page, 'Connection method', kind)
  const asked = []
  for (const field of FIELDS) {
    const input = page.getByLabel(field.label)
    if (!(await input.count())) continue
    await input.fill(field.value)
    asked.push(field)
  }
  await page.getByRole('button', { name: 'Add connection' }).click()
  await expect(page).toHaveURL(new RegExp(`/connections/${id}$`))
  return asked
}

/** Adds the same connection in the standard admin UI. */
async function addThere(page: Page, id: string, type: string, chosen: [string, string], fields: typeof FIELDS) {
  await page.goto('/admin/#/data/connections/-')
  // It closes an open form when its list arrives.
  await expect(page.getByRole('cell', { name: 'here', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Add' }).click()
  await page.locator('select[name="type"]').selectOption(type)
  await page.locator('[name="id"]').fill(id)
  await page.locator('label:has([name="enabled"])').click()
  await page.locator(`select[name="options.${chosen[0]}"]`).selectOption(chosen[1])
  for (const { name, value } of fields) await page.locator(`input[name="options.${name}"]`).fill(value)
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByRole('button', { name: 'Apply' })).toHaveCount(0)
}

type Saved = { id: string; options: Record<string, unknown> }

const connections = async (page: Page) => (await (await page.request.get('/skServer/providers')).json()) as Saved[]

/** How each of the two was saved. */
async function readBoth(page: Page) {
  const list = await connections(page)
  return ['here', 'there'].map((name) => {
    const { id: _, ...saved } = list.find(({ id }) => id === name)!
    return saved
  })
}

// Also after a test that failed halfway, since the next one adds the same two.
test.afterEach(async ({ page }) => {
  for (const { id } of await connections(page)) {
    if (id !== 'here' && id !== 'there') continue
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
    await startHere(page, title)
    await page.getByRole('combobox', { name: 'Connection method' }).click()
    await expect(page.getByRole('option')).toHaveText(Object.keys(kinds))
  })

  for (const [kind, value] of Object.entries(kinds))
    test(`saves ${title}, ${kind}, as the standard admin UI does`, async ({ page }) => {
      const fields = await addHere(page, 'here', title, kind)
      await addThere(page, 'there', type, ['type', value], fields)
      const [here, there] = await readBoth(page)
      const { options, ...rest } = comparable(there!)
      // It leaves this on every new connection, and only NMEA 2000 reads it.
      if (type !== 'NMEA2000') delete options.useCanName
      expect(comparable(here!)).toEqual({ ...rest, options })
    })
}

test('saves playback from a file as the standard admin UI does', async ({ page }) => {
  const fields = await addHere(page, 'here', 'Playback from a file')
  await addThere(page, 'there', 'FileStream', ['dataType', 'NMEA0183'], fields)
  const [here, there] = await readBoth(page)
  expect(comparable(here!)).toEqual(comparable(there!))
})
