import { expect, test, type WebSocketRoute } from '../fixtures'
import { pause } from '../pause'
import { report } from '../report'
import { report as given } from './boat'

test('browses the boat’s data side by side, live', async ({ page }) => {
  let drops = 0
  const sent: unknown[] = []
  page.on('websocket', (socket) => {
    socket.on('close', () => drops++)
    socket.on('framesent', ({ payload }) => sent.push(JSON.parse(String(payload))))
  })
  await page.goto('#/plugins')
  await page.getByRole('link', { name: 'Data' }).first().click()
  // A tablet has room for the first group's values from the start.
  await expect(page.getByRole('link', { name: /^Navigation/ })).toHaveAttribute('aria-current', 'page')
  // The sample data reports speed, shown in the server's preferred units.
  const speed = page.getByRole('link', { name: /^Speed over ground/ })
  await expect(speed).toContainText(/\d kn/)

  // Searching leaves only the levels with something that matches, and opens the way down to it.
  await page.getByLabel('Search the boat’s data').fill('below transducer')
  await expect(speed).toHaveCount(0)
  await expect(page.getByRole('link', { name: /^Navigation/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /^Environment/ })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: /^Depth/ }).click()
  await page.getByRole('link', { name: /^Below transducer/ }).click()
  await expect(page).toHaveURL(/#\/data\/environment\/depth\/belowTransducer\?q=below/)

  const value = page.getByRole('region', { name: 'Value', exact: true })
  await expect(value.getByText('Depth below transducer', { exact: true })).toBeVisible()
  await expect(value.getByText('Depth below Transducer.', { exact: false })).toBeVisible()
  await expect(value.getByText('Instruments', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toHaveAttribute('aria-current', 'page')
  // The newest column slides into view, and the first one is still there to scroll back to.
  const top = page.getByRole('region', { name: 'Data', exact: true })
  await expect(top).not.toBeInViewport()
  await top.evaluate((column) => column.parentElement!.scrollTo({ left: 0 }))
  await expect(top).toBeInViewport()
  // Back steps up a level too, still searching.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/#\/data\/environment\/depth\?q=below/)
  await expect(page.getByRole('region', { name: 'Value', exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: /^Below transducer/ }).click()
  // Only the columns scroll down, never the page.
  expect(await page.locator('main').evaluate((main) => main.scrollHeight <= main.clientHeight)).toBe(true)
  // New readings keep arriving, so "how long ago" stays recent.
  await expect(value.getByText(/just now|\d+ s ago/).first()).toBeVisible()

  // Leaving the list stops its updates without dropping the connection.
  await page.getByRole('link', { name: 'Settings' }).first().click()
  await page.waitForTimeout(1500)
  expect(drops).toBe(0)
  const all = sent.filter((message) => JSON.stringify(message).includes('"path":"*"'))
  expect(all.at(-1)).toHaveProperty('unsubscribe')
})

test('Back steps up the path, however you got there', async ({ page }) => {
  await page.goto('#/data/environment/wind/speedApparent')
  // The list and the value's own page call it the same.
  await expect(page.getByRole('link', { name: /^Apparent wind speed/ })).toHaveAttribute('aria-current', 'page')
  // Jump sideways to another level first, as you might by scrolling back and picking something else.
  await page.getByRole('link', { name: /^Depth/ }).click()
  await page.getByRole('link', { name: /^Below transducer/ }).click()
  // Back goes up from the page that shows, and on a busy computer the address changes before the page does.
  const value = page.getByRole('region', { name: 'Value', exact: true })
  await expect(value).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/#\/data\/environment\/depth$/)
  await expect(value).toHaveCount(0)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/#\/data\/environment$/)
})

const HEADING_META = '/signalk/v1/api/vessels/self/navigation/headingTrue/meta'
const DEPTH_META = '/signalk/v1/api/vessels/self/environment/depth/belowTransducer/meta'

/** Leaves the heading without decimals of its own, and the depth without limits or the sound setting they leave behind. */
test.afterEach(async ({ page }) => {
  await page.request.put(`${DEPTH_META}/zones`, { data: { value: [] } })
  await page.request.delete(`${DEPTH_META}/zones`)
  await page.request.delete(`${DEPTH_META}/alarmMethod`)
  await page.request.delete(`${DEPTH_META}/displayName`)
  await page.request.delete(`${HEADING_META}/displayUnits`)
})

test('names a value from its path when the name stored for it is a number', async ({ page }) => {
  // Signal K stores it as it came.
  expect((await page.request.put(`${DEPTH_META}/displayName`, { data: { value: 23 } })).ok()).toBe(true)
  await expect
    .poll(async () => (await (await page.request.get(DEPTH_META)).json()).displayName, { timeout: 15_000 })
    .toBe(23)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('#/data/environment/depth/belowTransducer')
  // The heading is made from the path until the value and what is stored for it have arrived.
  const value = page.getByRole('region', { name: 'Value', exact: true })
  await expect(value.getByText('Depth below Transducer.', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Depth below transducer')
})

test('forgets a name that was cleared on another device', async ({ page }) => {
  await page.goto('#/data/environment/depth/belowTransducer')
  const value = page.getByRole('region', { name: 'Value', exact: true })
  await page.request.put(`${DEPTH_META}/displayName`, { data: { value: 'Under the keel' } })
  await expect(value.getByText('Under the keel', { exact: true })).toBeVisible()
  await page.request.delete(`${DEPTH_META}/displayName`)
  await expect(value.getByText('Under the keel', { exact: true })).toBeHidden()
  await expect(value.getByText('Depth below transducer', { exact: true })).toBeVisible()
})

test('shows the parts of a value in the units people prefer', async ({ page }) => {
  await page.goto('#/data')
  await report(page, { 'environment.current': { drift: 1.5433, setTrue: 1.0472 } })
  await page.goto('#/data/environment/current')
  await expect(page.getByRole('region', { name: 'Value', exact: true })).toContainText('Drift 3.0 kn, Set true 60°')
  // What a part in meters is taken for.
  const primary = await page.request.get('/signalk/v1/unitpreferences/primary-categories')
  expect(await primary.json()).toMatchObject({ effectivePrimary: { m: 'distance' } })
})

test('adds, changes and removes an alarm limit, one at a time', async ({ page }) => {
  await page.goto('#/data/environment/depth/belowTransducer')
  const value = page.getByRole('region', { name: 'Value', exact: true })
  const limits = value.locator('section', { has: page.getByRole('heading', { name: 'Alarm limits' }) })

  await limits.getByRole('link', { name: 'Add alarm limit' }).click()
  // Adding it without a range says what is missing, and goes there.
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(value.getByRole('alert')).toHaveText('Enter a lowest value, a highest one, or both')
  await expect(value.getByLabel('From')).toBeFocused()
  await value.getByLabel('To').fill('3')
  await expect(value.getByRole('alert')).toBeHidden()
  await value.getByLabel('Message').fill('Shallow water')
  // Both start on, and stay on unless someone turns them off.
  await expect(value.getByRole('checkbox', { name: 'Sound' })).toBeChecked()
  await expect(value.getByRole('checkbox', { name: 'On screen' })).toBeChecked()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page).not.toHaveURL(/limit/)
  // Adding is always the last row.
  await expect(limits.getByRole('link').last()).toHaveText(/Add alarm limit/)
  const shallow = limits.getByRole('link', { name: /Shallow water/ })
  await expect(shallow).toContainText('At or below 3.0 m')
  const saved = await page.request.get(DEPTH_META)
  expect(await saved.json()).toMatchObject({ alarmMethod: ['sound', 'visual'] })

  // Each limit opens on its own.
  await shallow.click()
  await expect(value.getByLabel('Message')).toHaveValue('Shallow water')
  await expect(value.getByRole('checkbox', { name: 'Sound' })).toBeChecked()
  await value.getByLabel('Message').fill('Very shallow')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(limits.getByRole('link', { name: /Very shallow/ })).toBeVisible()

  await limits.getByRole('link', { name: /Very shallow/ }).click()
  await page.getByRole('button', { name: 'Remove alarm limit' }).click()
  await expect(limits.getByRole('link')).toHaveCount(1)
})

test('a limit whose save failed halfway is saved in full the next time', async ({ page }) => {
  await page.request.put(`${DEPTH_META}/zones`, {
    data: { value: [{ upper: 0.1, state: 'alarm', message: 'Aground' }] }
  })
  await page.goto('#/data/environment/depth/belowTransducer')
  const value = page.getByRole('region', { name: 'Value', exact: true })
  await value.getByRole('link', { name: /Aground/ }).click()
  const sound = value.getByRole('checkbox', { name: 'Sound' })
  // It has none until someone turns it on.
  await expect(sound).not.toBeChecked()
  await sound.click()
  await value.getByLabel('To').fill('0.2')
  await page.route('**/meta/zones', (route) => route.abort())
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Couldn’t save')).toBeVisible()

  // The sound was saved and the range wasn't. Turning it off again has to reach the server.
  await page.unroute('**/meta/zones')
  await sound.click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)
  expect(await (await page.request.get(DEPTH_META)).json()).toMatchObject({
    alarmMethod: ['visual'],
    zones: [{ upper: 0.2 }]
  })
})

test('changes a value’s name, and goes back to the default', async ({ page }) => {
  await page.goto('#/data/environment/depth/belowTransducer')
  const value = page.getByRole('region', { name: 'Value', exact: true })
  const settings = value.getByRole('link', { name: 'Settings', exact: true })
  await settings.click()
  await value.getByLabel('Name', { exact: true }).fill('Depth under the boat')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(value.getByText('Depth under the boat')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Depth under the boat/ })).toBeVisible()

  // Clearing a field takes it back to what Signal K ships.
  await settings.click()
  await value.getByLabel('Name', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toBeVisible()
})

test('shows a heading in whole degrees until someone stores decimals for it', async ({ page }) => {
  await page.goto('#/data')
  await report(page, { 'navigation.headingTrue': 3.7856 })
  await page.goto('#/data/navigation/headingTrue')
  const value = page.getByRole('region', { name: 'Value', exact: true })
  await expect(value.getByText('217°', { exact: true }).first()).toBeVisible()
  const choose = async (decimals: string) => {
    await value.getByRole('link', { name: 'Settings', exact: true }).click()
    await page.getByLabel('Decimal places').click()
    await page.getByRole('option', { name: decimals, exact: true }).click()
    await page.getByRole('button', { name: 'Save' }).click()
  }
  // The same number of decimals as Signal K's own presets, and still someone's choice.
  await choose('1 decimal place')
  await expect(value.getByText('216.9°', { exact: true }).first()).toBeVisible()
  await page.reload()
  await expect(value.getByText('216.9°', { exact: true }).first()).toBeVisible()
  await choose('Default')
  await expect(value.getByText('217°', { exact: true }).first()).toBeVisible()
  await page.reload()
  await expect(value.getByText('217°', { exact: true }).first()).toBeVisible()
})

test('shows what one source sends, and names it in Settings', async ({ page }) => {
  await page.goto('#/data/navigation')
  await page.getByRole('button', { name: 'Filter by source' }).click()
  // Connections come first, and each opens a list of its devices. Everything else is behind Other sources.
  await expect(page.getByRole('button', { name: 'Other sources' })).toBeVisible()
  await page.getByRole('button', { name: 'nmea0183-sample-data', exact: true }).click()
  await page.getByRole('button', { name: 'Instruments' }).click()
  await expect(page).toHaveURL(/#\/data\/navigation\?source=nmea0183-sample-data\.II/)
  // The sample's instruments send speed, but its position comes from the GPS.
  await expect(page.getByRole('link', { name: /^Speed over ground/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Position/ })).toHaveCount(0)
  // A search narrows it further, and removing the source keeps the search.
  await page.getByLabel('Search the boat’s data').fill('ground')
  await expect(page.getByRole('link', { name: /^Speed through water/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove filter: Instruments' }).click()
  await expect(page).toHaveURL(/#\/data\/navigation\?q=ground$/)
  // Backspace at the start of the search picks the source, and again removes it.
  await page.goto('#/data/navigation?source=nmea0183-sample-data.II')
  const search = page.getByLabel('Search the boat’s data')
  await search.press('Backspace')
  await expect(page).toHaveURL(/source=/)
  await search.press('Backspace')
  await expect(page).toHaveURL(/#\/data\/navigation$/)
  // A connection's whole list is one choice too, so the GPS's position comes back.
  await page.getByRole('button', { name: 'Filter by source' }).click()
  await page.getByRole('button', { name: 'nmea0183-sample-data', exact: true }).click()
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await expect(page).toHaveURL(/#\/data\/navigation\?source=nmea0183-sample-data$/)
  await expect(page.getByRole('link', { name: /^Position/ })).toBeVisible()
  await page.goto('#/data/navigation?q=ground')

  // A value's sources lead to each device's page, where it gets its name.
  await page.getByRole('link', { name: /^Speed over ground/ }).click()
  const value = page.getByRole('region', { name: 'Value', exact: true })
  await value.getByRole('link', { name: /^Instruments/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Instruments' })).toBeVisible()
  await expect(page.getByText('nmea0183-sample-data.II')).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Wind and speed')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Wind and speed' })).toBeVisible()
  // Its connection lists it under the new name. Clearing it goes back to what Signal K calls it.
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('link', { name: /^Wind and speed/ }).click()
  await page.getByLabel('Name', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Instruments' })).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: /^Data/ }).click()
  await expect(page).toHaveURL(/#\/data\?source=nmea0183-sample-data\.II$/)
})

test('asks before leaving unsaved settings', async ({ page }) => {
  await page.goto('#/data/environment/depth/belowTransducer?edit')
  await page.getByLabel('Short name').fill('DBT')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('alertdialog', { name: 'Leave without saving?' })).toBeVisible()
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page).not.toHaveURL(/edit/)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 412, height: 860 } })

  test('goes one level at a time', async ({ page }) => {
    await page.goto('#/data')
    await page.getByRole('link', { name: /^Environment/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Environment' })).toBeVisible()
    await page.getByRole('link', { name: /^Depth/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Depth' })).toBeVisible()
    await page.getByRole('link', { name: /^Below transducer/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Depth below transducer' })).toBeVisible()
    await expect(page).toHaveURL(/#\/data\/environment\/depth\/belowTransducer$/)
    for (const level of ['Depth', 'Environment']) {
      await page.getByRole('button', { name: 'Back' }).click()
      await expect(page.getByRole('heading', { level: 1, name: level, exact: true })).toBeVisible()
    }
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page.getByLabel('Search the boat’s data')).toBeVisible()
  })

  test('keeps searching while going down a level at a time', async ({ page }) => {
    await page.goto('#/data')
    await page.getByLabel('Search the boat’s data').fill('below transducer')
    await page.getByRole('link', { name: /^Environment/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Environment' })).toBeVisible()
    await expect(page.getByLabel('Search the boat’s data')).toHaveValue('below transducer')
    await expect(page.getByRole('link', { name: /^Wind/ })).toHaveCount(0)
    await page.getByRole('link', { name: /^Depth/ }).click()
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(page.getByRole('link', { name: /^Below keel|^Below transducer/ }).first()).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Depth' })).toBeVisible()
  })

  test('keeps the search when a level is tapped before the page has caught up', async ({ page }) => {
    await page.goto('#/data')
    const search = page.getByLabel('Search the boat’s data')
    await expect(page.getByRole('link', { name: /^Environment/ })).toBeVisible()
    // Both in one go, so the page has had no time in between.
    await search.evaluate((input: HTMLInputElement) => {
      input.focus()
      document.execCommand('insertText', false, 'below transducer')
      document.querySelector<HTMLElement>('main a[href^="#/data/environment"]')!.click()
    })
    await expect(page.getByRole('heading', { level: 1, name: 'Environment' })).toBeVisible()
    await expect(page).toHaveURL(/#\/data\/environment\?q=below\+transducer$/)
    await expect(search).toHaveValue('below transducer')
  })
})

test('opens at the value when an alarm on another page leads to it', async ({ page }) => {
  const alarm = 'notifications.electrical.openTest.bank.voltage'
  const value = page.getByRole('region', { name: 'Value', exact: true })
  const level = page.getByRole('region', { name: 'Bank', exact: true })
  await page.goto('#/data/electrical/openTest/bank')
  await report(page, {
    [alarm]: { state: 'warn', method: ['visual'], message: 'Test bank is low' },
    'electrical.openTest.bank.voltage': 11
  })
  try {
    // The page has to know the value already. One that arrives later scrolls the columns again.
    await expect(level.getByRole('link', { name: /^Voltage/ })).toBeVisible()
    for (const width of [1100, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('#/notifications')
      await page.locator('main').getByRole('link', { name: 'Test bank is low' }).click()
      await expect(page).toHaveURL(/#\/data\/electrical\/openTest\/bank\/voltage$/)
      await expect(level).toBeVisible()
      // A column's edge can fall within a pixel.
      await expect(value).toBeInViewport({ ratio: 0.99 })
    }
    // A phone shows only the value. Turned on its side, a big one has room for the levels before it too.
    await page.setViewportSize({ width: 393, height: 851 })
    await expect(level).toHaveCount(0)
    await expect(value).toBeInViewport()
    await page.setViewportSize({ width: 1100, height: 800 })
    await expect(level).toBeVisible()
    await expect(value).toBeInViewport({ ratio: 0.99 })
  } finally {
    await report(page, { [alarm]: null })
  }
})

test('says when nothing reports a path', async ({ page }) => {
  await page.goto('#/data/navigation/nothingHere')
  await expect(page.getByText('Nothing is reporting this')).toBeVisible()
})

test('pauses the values everywhere in Data, but not what needs someone', async ({ page }) => {
  await page.goto('#/data')
  await report(page, { 'environment.inside.pauseTest': 11, 'notifications.environment.inside.pauseTest': null })
  await page.goto('#/data/environment/inside')
  const row = page.getByRole('link', { name: /^Pause test/ })
  await expect(row).toContainText('11')
  // The columns slide into place first.
  await expect(row).toBeInViewport({ ratio: 1 })
  await page.waitForTimeout(1000)
  const before = await row.boundingBox()
  await pause(page)
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()
  // Someone who wants things to stop moving doesn't want the page to move either.
  expect(await row.boundingBox()).toEqual(before)
  await report(page, {
    'environment.inside.pauseTest': 22,
    'environment.inside.pauseLater': 33,
    'notifications.environment.inside.pauseTest': { state: 'alarm', method: ['visual'], message: 'Too warm' }
  })
  // The alarm shows at once. The value and what is new wait.
  await expect(row.getByRole('img')).toBeVisible()
  await expect(row).toContainText('11')
  await expect(page.getByRole('link', { name: /^Pause later/ })).toHaveCount(0)

  // Its own page, search and going up a level all show the same moment.
  await row.click()
  const value = page.getByRole('region', { name: 'Value', exact: true })
  await expect(value.getByText('Too warm')).toBeVisible()
  await expect(value.getByText('11', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()
  await page.getByLabel('Search the boat’s data').fill('pause')
  await expect(row).toContainText('11')
  await expect(page.getByRole('link', { name: /^Pause later/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(row).toContainText('11')

  // Its bar would cover the page's own once the value is out of sight.
  await report(page, { 'notifications.environment.inside.pauseTest': { state: 'normal', method: [], message: '' } })
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(row).toContainText('22')
  await expect(page.getByRole('link', { name: /^Pause later/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0)

  // Leaving Data resumes, so nobody comes back to old values.
  await pause(page)
  await page.getByRole('link', { name: 'Settings' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await report(page, { 'environment.inside.pauseTest': 44, 'notifications.environment.inside.pauseTest': null })
  await page.goBack()
  await expect(row).toContainText('44')
  await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0)
})

test('the mark on a level opens its notification, even when nothing reports what it’s about', async ({ page }) => {
  const raise = (message: string) => ({ state: 'warn', method: ['visual'], message })
  const raised = {
    'notifications.electrical.markTest.vecan': raise('No CAN traffic'),
    'notifications.performance.markTest': raise('Too slow')
  }
  await page.goto('#/data')
  await report(page, { ...raised, 'electrical.markTest.voltage': 12 })
  const mark = page.getByRole('link', { name: 'Warning: No CAN traffic' })
  const value = page.getByRole('region', { name: 'Value', exact: true })
  try {
    // From the top, from further down, and from a search that doesn't find it.
    for (const start of ['#/data', '#/data/electrical', '#/data?q=voltage']) {
      await page.goto(start)
      await mark.last().click()
      await expect(page).toHaveURL(/#\/data\/electrical\/markTest\/vecan$/)
      await expect(value.getByText('No CAN traffic')).toBeVisible()
    }
    // The rest of the row still opens the level.
    await page.goto('#/data')
    await page.getByRole('link', { name: 'Electrical', exact: true }).click()
    await expect(page).toHaveURL(/#\/data\/electrical$/)
    await page.goto('#/data')
    await page.getByRole('link', { name: 'Warning: Too slow' }).click()
    await expect(value.getByText('Too slow')).toBeVisible()
    // Another vessel's page for the same path says nothing about your boat.
    await report(page, { 'performance.markTest': 3 }, 'vessels.urn:mrn:imo:mmsi:230099321')
    await page.goto('#/data/vessels/urn:mrn:imo:mmsi:230099321/performance/markTest')
    await expect(value.getByText('Raw data')).toBeVisible()
    await expect(value.getByText('Too slow')).toHaveCount(0)
    // One that ends doesn't take the focus off the level.
    await page.goto('#/data')
    await expect(mark).toBeVisible()
    const level = page.getByRole('link', { name: 'Electrical', exact: true })
    await level.focus()
    await report(page, { 'notifications.electrical.markTest.vecan': null })
    await expect(mark).toHaveCount(0)
    await expect(level).toBeFocused()
  } finally {
    await report(page, Object.fromEntries(Object.keys(raised).map((path) => [path, null])))
  }
  await expect(mark).toHaveCount(0)
})

test('stays paused through a lost connection', async ({ page }) => {
  let isReachable = true
  let stream: WebSocketRoute | undefined
  await page.routeWebSocket(/\/signalk\/v1\/stream.*serverevents=all/, (socket) => {
    if (!isReachable) return void socket.close()
    stream = socket
    socket.connectToServer()
  })
  await page.goto('#/data')
  await report(page, { 'environment.inside.lostTest': 11 })
  await page.goto('#/data/environment/inside')
  const row = page.getByRole('link', { name: /^Lost test/ })
  await expect(row).toContainText('11')
  await pause(page)
  isReachable = false
  await stream!.close()
  await expect(page.getByText('Can’t reach Signal K')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()
  await expect(row).toContainText('11')
  // Nothing new can come, so there is nothing to pause.
  await page.getByRole('button', { name: 'Resume' }).click()
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Pause' })).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Escape')

  isReachable = true
  await pause(page)
  await report(page, { 'environment.inside.lostTest': 22 })
  isReachable = false
  await stream!.close()
  await expect(page.getByText('Can’t reach Signal K')).toBeVisible()
  isReachable = true
  await expect(page.getByText('Can’t reach Signal K')).toHaveCount(0)
  await expect(row).toContainText('11')
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(row).toContainText('22')
})

test('opens a device that has its connection’s name apart from a source with no device', async ({ page }) => {
  const reading = (value: number, $source: string) => ({ value, $source, timestamp: new Date().toISOString() })
  // For this page only, so the server keeps no source of this name.
  await given(page, {
    navigation: { speedThroughWater: reading(2.1, 'II.II') },
    environment: { depth: { belowKeel: reading(4.2, 'II.SD') } },
    electrical: { batteries: { house: { voltage: reading(12.8, 'II') } } }
  })
  await page.goto('#/data/navigation/speedThroughWater')
  const main = page.getByRole('main')
  // The value's own source leads to that device.
  await main.locator('a[href$="/connections/II/devices/II?device"]').click()
  await expect(page).toHaveURL(/#\/settings\/connections\/II\/devices\/II\?device$/)
  await expect(main).toContainText('SourceII.II')
  // Only what that device sends.
  const data = main.getByRole('link', { name: /^Data/ })
  await expect(data).toHaveAttribute('href', /source=II\.II$/)
  await expect(data).toHaveText(/^Data\s*1$/)

  // The address without the mark is the source with no device, as it was before, with all the connection's data.
  await page.goto('#/settings/connections/II/devices/II')
  await expect(main).toContainText('SourceIILast heard')
  await expect(data).toHaveAttribute('href', /source=II$/)
  await expect(data).toHaveText(/^Data\s*3$/)
})
