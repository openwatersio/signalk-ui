import { expect, test } from '@playwright/test'

test('browses the boat’s data side by side, live', async ({ page }) => {
  await page.goto('#/extensions')
  await page.getByRole('link', { name: 'Data' }).first().click()
  // A tablet has room for the first group's values from the start.
  await expect(page.getByRole('link', { name: /^Navigation/ })).toHaveAttribute('aria-current', 'page')
  // The sample data reports speed, shown in the server's preferred units.
  const speed = page.getByRole('link', { name: /^Speed over ground/ })
  await expect(speed).toContainText(/\d kn/)

  await page.getByLabel('Search the boat’s data').fill('below transducer')
  await expect(page.getByRole('heading', { name: 'Environment' })).toBeVisible()
  await expect(speed).toHaveCount(0)
  await page.getByRole('link', { name: /^Depth › Below transducer/ }).click()

  const value = page.getByRole('region', { name: 'Value', exact: true })
  await expect(value.getByText('Depth › Below transducer')).toBeVisible()
  await expect(value.getByText('Depth below Transducer', { exact: false })).toBeVisible()
  await expect(value.getByText('nmea0183-sample-data.II')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Depth › Below transducer/ })).toHaveAttribute('aria-current', 'page')
  // The newest column slides into view, and the first one is still there to scroll back to.
  const top = page.getByRole('region', { name: 'Data', exact: true })
  await expect(top).not.toBeInViewport()
  await top.evaluate((column) => column.parentElement!.scrollTo({ left: 0 }))
  await expect(top).toBeInViewport()
  // Back steps up a level too, back to the results.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/#\/data\?q=below/)
  await expect(page.getByRole('region', { name: 'Value', exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: /^Depth › Below transducer/ }).click()
  // Only the columns scroll down, never the page.
  expect(await page.locator('main').evaluate((main) => main.scrollHeight <= main.clientHeight)).toBe(true)
  // New readings keep arriving, so "how long ago" stays recent.
  await expect(value.getByText(/just now|\d+ s ago/).first()).toBeVisible()

  // Leaving the list stops its updates without dropping the connection.
  await page.getByRole('link', { name: 'Settings' }).first().click()
  await page.waitForTimeout(1500)
  await expect(page.getByText('Signal K is back')).toHaveCount(0)
})

test('Back steps up the path, however you got there', async ({ page }) => {
  await page.goto('#/data/environment/wind/speedApparent')
  // Jump sideways to another level first, as you might by scrolling back and picking something else.
  await page.getByRole('link', { name: /^Depth/ }).click()
  await page.getByRole('link', { name: /^Below transducer/ }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/#\/data\/environment\/depth$/)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/#\/data\/environment$/)
})

test('changes a value’s name and alarm limits, and goes back to the default', async ({ page }) => {
  await page.goto('#/data/environment/depth/belowTransducer')
  const value = page.getByRole('region', { name: 'Value', exact: true })
  const section = (title: string) => value.locator('section', { has: page.getByRole('heading', { name: title }) })

  // Alarm limits sit right under the value, with an editor of their own.
  await expect(section('Alarm limits').getByText('None yet')).toBeVisible()
  await section('Alarm limits').getByRole('link', { name: 'Add' }).click()
  await expect(value.getByLabel('Name', { exact: true })).toHaveCount(0)
  await value.getByRole('button', { name: 'Add a limit' }).click()
  const limit = value.getByRole('group', { name: 'Alarm limit 1' })
  await limit.getByLabel('To').fill('3')
  await limit.getByLabel('Message').fill('Shallow water')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(page).not.toHaveURL(/edit/)
  await expect(section('Alarm limits').getByText('Shallow water')).toBeVisible()
  await expect(section('Alarm limits').getByText(/– 3\.0 m/)).toBeVisible()

  // Everything else is under Details.
  await section('Details').getByRole('link', { name: 'Edit' }).click()
  await expect(value.getByRole('button', { name: 'Add a limit' })).toHaveCount(0)
  await value.getByLabel('Name', { exact: true }).fill('Depth under the boat')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(value.getByText('Depth under the boat')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Depth under the boat/ })).toBeVisible()

  // Clearing a field takes it back to what Signal K ships.
  await section('Details').getByRole('link', { name: 'Edit' }).click()
  await value.getByLabel('Name', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toBeVisible()
  await section('Alarm limits').getByRole('link', { name: 'Edit' }).click()
  await value.getByRole('button', { name: 'Remove this limit' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(section('Alarm limits').getByText('None yet')).toBeVisible()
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
    await expect(page.getByRole('heading', { level: 1, name: 'Depth › Below transducer' })).toBeVisible()
    await expect(page).toHaveURL(/#\/data\/environment\/depth\/belowTransducer$/)
    for (const level of ['Depth', 'Environment']) {
      await page.getByRole('button', { name: 'Back' }).click()
      await expect(page.getByRole('heading', { level: 1, name: level })).toBeVisible()
    }
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page.getByLabel('Search the boat’s data')).toBeVisible()
  })
})

test('says when nothing reports a path', async ({ page }) => {
  await page.goto('#/data/navigation/nothingHere')
  await expect(page.getByText('Nothing is reporting this')).toBeVisible()
})
