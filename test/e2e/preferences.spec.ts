import { expect, test } from '@playwright/test'

// Every test signs in as the same admin, so whatever this changes goes back for the rest.
test.afterEach(async ({ page }) => {
  await page.request.post('/signalk/v1/applicationData/user/unitpreferences/1.0.0', { data: {} })
  await page.request.put('/signalk/v1/unitpreferences/config', { data: { activePreset: 'nautical-metric' } })
})

test('chooses your own units, and makes them the boat’s', async ({ page }) => {
  await page.goto('#/data/environment/depth')
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toContainText(/\d m$/)

  await page.getByRole('button', { name: 'Account and appearance' }).click()
  await page.getByRole('menuitem', { name: 'Preferences' }).click()
  const units = page.getByRole('radiogroup', { name: 'Units' })
  await expect(units.getByRole('radio', { name: /^Same as the boat/ })).toHaveAttribute('aria-checked', 'true')
  await expect(units.getByRole('radio', { name: /^Nautical Imperial \(US\)/ })).toContainText('kn · foot · °F · inHg')

  // Your own choice shows everywhere at once.
  await units.getByRole('radio', { name: /^Nautical Imperial \(US\)/ }).click()
  await expect(units.getByRole('radio', { name: /^Nautical Imperial \(US\)/ })).toHaveAttribute('aria-checked', 'true')
  await page.goto('#/data/environment/depth')
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toContainText(/\d foot$/)

  // An admin can make theirs everyone's, and going back to the boat's keeps it.
  await page.goto('#/preferences')
  await page.getByRole('button', { name: 'Use for everyone' }).click()
  await expect(page.getByText('Everyone sees Nautical Imperial (US)')).toBeVisible()
  await units.getByRole('radio', { name: /^Same as the boat/ }).click()
  await expect(units.getByRole('radio', { name: /^Same as the boat/ })).toHaveAttribute('aria-checked', 'true')
  const own = await page.request.get('/signalk/v1/applicationData/user/unitpreferences/1.0.0')
  expect(await own.json()).not.toHaveProperty('activePreset')
  await expect(units.getByRole('radio', { name: /^Same as the boat/ })).toContainText('Nautical Imperial (US)')
  await expect(page.getByRole('button', { name: 'Use for everyone' })).toHaveCount(0)
  await page.goto('#/data/environment/depth')
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toContainText(/\d foot$/)
})
