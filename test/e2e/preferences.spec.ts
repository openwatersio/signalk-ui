import { expect, test } from '@playwright/test'

// Every test signs in as the same admin, so whatever this changes goes back for the rest.
test.afterEach(async ({ page }) => {
  await page.request.post('/signalk/v1/applicationData/user/unitpreferences/1.0.0', { data: {} })
  await page.request.put('/signalk/v1/unitpreferences/config', { data: { activePreset: 'nautical-metric' } })
  const { custom = [] } = await (await page.request.get('/signalk/v1/unitpreferences/presets')).json()
  for (const { name } of custom as { name: string }[])
    await page.request.delete(`/signalk/v1/unitpreferences/presets/custom/${name}`)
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

test('changes one kind of value in a copy of a preset', async ({ page, context }) => {
  await page.goto('#/preferences')
  await page.getByRole('link', { name: 'Units in Nautical (Metric)' }).click()
  await expect(page.getByRole('heading', { name: 'Nautical (Metric)' })).toBeVisible()
  await page.getByRole('button', { name: 'Make a copy' }).click()
  await expect(page.getByRole('heading', { name: 'Nautical (Metric) copy' })).toBeVisible()

  await page.getByRole('combobox', { name: 'Depth unit' }).click()
  await page.getByRole('option', { name: 'foot', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Back' }).click()
  const units = page.getByRole('radiogroup', { name: 'Units' })
  await units.getByRole('radio', { name: /^Nautical \(Metric\) copy/ }).click()
  await expect(units.getByRole('radio', { name: /^Nautical \(Metric\) copy/ })).toHaveAttribute('aria-checked', 'true')

  // A page already open follows a change to the preset it shows.
  const data = await context.newPage()
  await data.goto('#/data/environment/depth')
  const depth = data.getByRole('link', { name: /^Below transducer/ })
  await expect(depth).toContainText(/\d foot$/)
  await page.getByRole('link', { name: 'Units in Nautical (Metric) copy' }).click()
  await page.getByRole('combobox', { name: 'Depth unit' }).click()
  await page.getByRole('option', { name: /^fathom/ }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(depth).toContainText(/\d fathom$/)

  // Deleting it takes you back to the boat's.
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Delete preset' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(units.getByRole('radio', { name: /^Same as the boat/ })).toHaveAttribute('aria-checked', 'true')
  await expect(units.getByRole('radio', { name: /^Nautical \(Metric\) copy/ })).toHaveCount(0)
  await expect(depth).toContainText(/\d m$/)
})

test('imports a preset, and deleting the boat’s sends the boat back to the default', async ({ page }) => {
  // An exported built-in preset, which keeps the built-in's file name and its name.
  const builtIn = await (await page.request.get('/signalk/v1/unitpreferences/presets/nautical-metric')).json()
  const file = (name: string, preset: object) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(preset))
  })
  await page.goto('#/preferences')
  const units = page.getByRole('radiogroup', { name: 'Units' })
  await expect(page.getByRole('button', { name: 'Choose file' })).toBeEnabled()
  await page.getByLabel('Preset file').setInputFiles(file('nautical-metric.json', builtIn))
  await expect(page.getByText('Imported Nautical (Metric) 2')).toBeVisible()
  await expect(units.getByRole('radio', { name: /^Nautical \(Metric\) 2/ })).toBeVisible()

  // The same file name again replaces it, once asked.
  await page.getByLabel('Preset file').setInputFiles(file('nautical-metric-2.json', { ...builtIn, name: 'Replaced' }))
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
  await expect(units.getByRole('radio', { name: /^Replaced/ })).toBeVisible()

  await page.request.put('/signalk/v1/unitpreferences/config', { data: { activePreset: 'nautical-metric-2' } })
  await page.getByRole('link', { name: 'Units in Replaced' }).click()
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Delete preset' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('The boat uses it')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(units.getByRole('radio', { name: /^Same as the boat/ })).toContainText('Nautical (Metric)')
  const config = await (await page.request.get('/signalk/v1/unitpreferences/config')).json()
  expect(config.activePreset).toBe('nautical-metric')
})
