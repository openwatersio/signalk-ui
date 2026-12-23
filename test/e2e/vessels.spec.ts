import { expect, test, type Page } from '../fixtures'
import { report } from '../report'

const FERRY = 'urn:mrn:imo:mmsi:230000001'
const TUG = 'urn:mrn:imo:mmsi:230000002'
const BUOY = 'urn:mrn:imo:mmsi:992300003'

/** Two vessels and a navigation aid near the boat, with the tug closer than the ferry. */
async function hearOthers(page: Page) {
  const own = await page.request.get('/signalk/v1/api/vessels/self/navigation/position/value')
  const { latitude, longitude } = (await own.json()) as { latitude: number; longitude: number }
  const near = (minutes: number) => ({ latitude: latitude + minutes / 60, longitude })
  await report(
    page,
    {
      '': { name: 'TEST FERRY', communication: { callsignVhf: 'OJTF' } },
      'navigation.position': near(30),
      'navigation.speedOverGround': 10,
      'design.aisShipType': { id: 60, name: 'Passenger ship' }
    },
    `vessels.${FERRY}`
  )
  await report(page, { 'navigation.position': near(20), 'navigation.speedOverGround': 2 }, `vessels.${TUG}`)
  await report(page, { '': { name: 'TEST BUOY' }, 'navigation.position': near(5) }, `atons.${BUOY}`)
}

test.beforeEach(async ({ page }) => {
  await page.goto('#/data')
  await expect(page.getByRole('link', { name: /^Navigation/ })).toBeVisible()
  await hearOthers(page)
})

test('browses another vessel’s data beside the list, live and apart from your own', async ({ page }) => {
  await page.getByRole('link', { name: /^Other vessels/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Other vessels' })).toBeVisible()
  const list = page.getByRole('region', { name: 'Other vessels' })
  await expect(list.getByRole('heading', { name: 'Navigation aids' })).toBeVisible()
  // Nearest first, and one that hasn't said its name goes by its number.
  await expect(list.getByRole('link', { name: /TEST FERRY|MMSI 230000002/ })).toHaveText([
    /^MMSI 230000002/,
    /TEST FERRY.*Passenger ship · 230000001/
  ])

  await list.getByRole('link', { name: /TEST FERRY/ }).click()
  await expect(page).toHaveURL(/#\/data\/vessels\/urn:mrn:imo:mmsi:230000001$/)
  await expect(page.getByRole('heading', { level: 1, name: 'TEST FERRY' })).toBeVisible()
  await expect(list.getByRole('link', { name: /TEST FERRY/ })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('region', { name: 'TEST FERRY' }).getByRole('link', { name: 'Navigation' }).click()
  const speed = page.getByRole('link', { name: /^Speed over ground/ })
  await expect(speed).toContainText('19.4 kn')
  await report(page, { 'navigation.speedOverGround': 5 }, `vessels.${FERRY}`)
  await expect(speed).toContainText('9.7 kn')

  // Settings, limits and priority are for your own boat's data.
  await speed.click()
  const value = page.getByRole('region', { name: 'Value', exact: true })
  await expect(value.getByText('Raw data')).toBeVisible()
  await expect(value.getByText('Alarm limits')).toHaveCount(0)
  await expect(value.getByRole('link')).toHaveCount(0)

  // Your own boat's speed is still its own.
  await page.goto('#/data/navigation')
  await expect(speed).not.toContainText('9.7 kn')
})

test('finds a vessel from the top of Data and in the list', async ({ page }) => {
  await page.getByLabel('Search the boat’s data').fill('test ferry')
  await page.getByRole('link', { name: /^Other vessels/ }).click()
  const list = page.getByRole('region', { name: 'Other vessels' })
  await expect(page.getByLabel('Search other vessels')).toHaveValue('test ferry')
  await expect(list.getByRole('link')).toHaveCount(1)
  await page.getByLabel('Search other vessels').fill('ojtf')
  await list.getByRole('link', { name: /TEST FERRY/ }).click()
  // The words that found the vessel don't hide its data.
  await page.getByLabel('Search this vessel’s data').fill('speed')
  await expect(page.getByRole('region', { name: 'TEST FERRY' }).getByRole('link')).toHaveText(['Navigation'])
  await page.getByLabel('Search this vessel’s data').fill('zzz')
  await expect(page.getByText('Nothing matches')).toBeVisible()
  await expect(list).toBeAttached()
})

test('holds the list while paused, and a vessel opened then from when it was opened', async ({ page }) => {
  await page.getByRole('link', { name: /^Other vessels/ }).click()
  const list = page.getByRole('region', { name: 'Other vessels' })
  await expect(list.getByRole('link', { name: /TEST FERRY/ })).toBeVisible()
  await page.getByRole('button', { name: 'Pause' }).click()
  await report(page, { '': { name: 'TEST LATECOMER' } }, 'vessels.urn:mrn:imo:mmsi:230000009')
  // Long enough for the list to have shown it.
  await page.waitForTimeout(2500)
  await expect(list.getByRole('link', { name: /TEST LATECOMER/ })).toHaveCount(0)

  await list.getByRole('link', { name: /TEST FERRY/ }).click()
  await page.getByRole('region', { name: 'TEST FERRY' }).getByRole('link', { name: 'Navigation' }).click()
  const speed = page.getByRole('link', { name: /^Speed over ground/ })
  await expect(speed).toContainText('19.4 kn')
  await expect(page.getByText(/^TEST FERRY as of/)).toBeVisible()
  await report(page, { 'navigation.speedOverGround': 5 }, `vessels.${FERRY}`)
  await page.waitForTimeout(1000)
  await expect(speed).toContainText('19.4 kn')
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(speed).toContainText('9.7 kn')
  await page.goto('#/data/vessels')
  await expect(list.getByRole('link', { name: /TEST LATECOMER/ })).toBeVisible()
})

test('says when a vessel hasn’t been heard', async ({ page }) => {
  await page.goto('#/data/vessels/urn:mrn:imo:mmsi:200000000/navigation')
  await expect(page.getByText('Not heard lately')).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 412, height: 860 } })

  test('goes one level at a time, saying whose data it is', async ({ page }) => {
    await page.getByRole('link', { name: /^Other vessels/ }).click()
    await page.getByRole('link', { name: /TEST FERRY/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'TEST FERRY' })).toBeVisible()
    await page.getByRole('link', { name: 'Navigation' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Navigation' })).toBeVisible()
    await expect(page.getByText('TEST FERRY')).toBeVisible()
    for (const level of ['TEST FERRY', 'Other vessels', 'Data']) {
      await page.getByRole('button', { name: 'Back' }).click()
      await expect(page.getByRole('heading', { level: 1, name: level })).toBeVisible()
    }
  })
})
