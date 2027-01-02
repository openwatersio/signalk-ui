import { expect, test } from '../fixtures'
import { report } from '../report'
import { openSettings } from '../account'

// Every test signs in as the same admin, so whatever this changes goes back for the rest.
test.afterEach(async ({ page }) => {
  await page.request.post('/signalk/v1/applicationData/user/unitpreferences/1.0.0', { data: {} })
  await page.request.put('/signalk/v1/unitpreferences/config', { data: { activePreset: 'nautical-metric' } })
  const { custom = [] } = await (await page.request.get('/signalk/v1/unitpreferences/presets')).json()
  for (const { name } of custom as { name: string }[])
    await page.request.delete(`/signalk/v1/unitpreferences/presets/custom/${name}`)
})

test('chooses your own units, or the boat’s default', async ({ page }) => {
  await page.goto('#/data/environment/depth')
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toContainText(/\d m$/)

  await openSettings(page)
  const preset = page.getByRole('combobox', { name: 'Preferred units' })
  const choose = async (name: RegExp) => {
    await preset.click()
    await page.getByRole('option', { name }).click()
  }
  await expect(preset).toContainText('Default')
  await preset.click()
  await expect(page.getByRole('option', { name: /^Nautical Imperial \(US\)/ })).toContainText('kn · foot · °F · inHg')
  await page.keyboard.press('Escape')

  // Your own choice shows everywhere at once.
  await choose(/^Nautical Imperial \(US\)/)
  await expect(preset).toContainText('Nautical Imperial (US)')
  await page.goto('#/data/environment/depth')
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toContainText(/\d foot$/)

  // An admin chooses the default on the boat's page, and going back to it keeps it.
  await page.goto('#/settings/units')
  const byDefault = page.getByRole('combobox', { name: 'Default' })
  await byDefault.click()
  await page.getByRole('option', { name: /^Nautical Imperial \(US\)/ }).click()
  await expect(byDefault).toContainText('Nautical Imperial (US)')
  await page.goto('#/settings')
  await choose(/^Default/)
  await expect(preset).toContainText('Default')
  await expect
    .poll(async () => (await page.request.get('/signalk/v1/applicationData/user/unitpreferences/1.0.0')).json())
    .not.toHaveProperty('activePreset')
  await preset.click()
  await expect(page.getByRole('option', { name: /^Default/ })).toContainText('Nautical Imperial (US)')
  await page.keyboard.press('Escape')
  await page.goto('#/data/environment/depth')
  await expect(page.getByRole('link', { name: /^Below transducer/ })).toContainText(/\d foot$/)
})

test('names the units an account chose before it was made read-only', async ({ page, browser }) => {
  const users = '/skServer/security/users/lookout'
  await page.request.post(users, { data: { type: 'readwrite', password: 'lookout-password' } })
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const lookout = await context.newPage()
  try {
    await lookout.goto('./')
    await lookout.getByLabel('Username').fill('lookout')
    await lookout.getByLabel('Password').fill('lookout-password')
    await lookout.getByRole('button', { name: 'Sign in' }).click()
    await expect(lookout.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await lookout.goto('#/settings')
    const preset = lookout.getByRole('combobox', { name: 'Preferred units' })
    await preset.click()
    await lookout.getByRole('option', { name: /^Imperial \(US\)/ }).click()
    await expect(preset).toContainText('Imperial (US)')

    await page.request.put(users, { data: { type: 'readonly' } })
    await lookout.reload()
    await expect(preset).toBeDisabled()
    await expect(preset).toContainText('Imperial (US)')
    await expect(lookout.getByText('Your account can’t change settings.', { exact: true })).toBeVisible()
    await lookout.goto('#/data/environment/depth')
    await expect(lookout.getByRole('link', { name: /^Below transducer/ })).toContainText(/\d foot$/)

    // The server converts a whole value, and this UI the parts of one.
    await page.goto('#/data')
    await report(page, { 'environment.current': { drift: 1.5433, setTrue: 1.0472 } })
    await lookout.goto('#/data/environment/current')
    await expect(lookout.getByRole('region', { name: 'Value', exact: true })).toContainText(/Drift 3\.\d+ mph/)

    // When the choice can't be read, nothing says that it's the default.
    const own = '**/applicationData/user/unitpreferences/**'
    await lookout.route(own, (route) => route.fulfill({ status: 500 }))
    await lookout.goto('#/settings')
    const failed = lookout.waitForResponse(own)
    await lookout.reload()
    await failed
    await lookout.waitForTimeout(500)
    await expect(lookout.getByText('Your account can’t change settings.', { exact: true })).toBeVisible()
    await expect(preset).not.toContainText(/\w/)
  } finally {
    await context.close()
    await page.request.delete(users)
  }
})

test('leads to managing units from the end of the choice', async ({ page }) => {
  await page.goto('#/settings')
  await page.getByRole('combobox', { name: 'Preferred units' }).click()
  await page.getByRole('option', { name: 'Manage units…' }).click()
  await expect(page).toHaveURL(/#\/settings\/units$/)
  await expect(page.getByRole('combobox', { name: 'Default' })).toContainText('Nautical (Metric)')
})

test('edits a built-in preset as a new one, and changes the copy in place', async ({ page, context }) => {
  await page.goto('#/settings/units')
  await page.getByRole('link', { name: /^Nautical \(Metric\)/ }).click()
  await expect(page.getByRole('heading', { name: 'Nautical (Metric)' })).toBeVisible()
  const check = page.getByRole('button', { name: 'Save as a new preset' })
  await expect(check).toHaveCount(0)
  await expect(page.getByLabel('Name')).toHaveCount(0)

  await page.getByRole('combobox', { name: 'Depth unit' }).click()
  await page.getByRole('option', { name: 'foot', exact: true }).click()
  await check.click()
  const naming = page.getByRole('alertdialog')
  await expect(naming.getByLabel('Name')).toHaveValue('')
  await expect(naming.getByRole('button', { name: 'Save' })).toBeDisabled()
  await naming.getByLabel('Name').fill('Nautical (Metric)')
  await expect(naming).toContainText('Another preset has this name')
  await naming.getByLabel('Name').fill('Feet below')
  await naming.getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/#\/settings\/units\/feet-below$/)
  await expect(page.getByLabel('Name')).toHaveValue('Feet below')

  // The new preset took the built-in's place, so Back goes to the list.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/#\/settings\/units$/)
  const defaults = page.getByRole('combobox', { name: 'Default' })
  await defaults.click()
  await page.getByRole('option', { name: /^Feet below/ }).click()
  await expect(defaults).toContainText('Feet below')

  // A page already open follows a change to the preset it shows.
  const data = await context.newPage()
  await data.goto('#/data/environment/depth')
  const depth = data.getByRole('link', { name: /^Below transducer/ })
  await expect(depth).toContainText(/\d foot$/)
  await page.getByRole('link', { name: /^Feet below/ }).click()
  await page.getByRole('combobox', { name: 'Depth unit' }).click()
  await page.getByRole('option', { name: /^fathom/ }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(depth).toContainText(/\d fathom$/)

  // Deleting the default puts the boat back on Nautical (Metric).
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Delete preset' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('It’s the default')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(defaults).toContainText('Nautical (Metric)')
  await expect(page.getByRole('link', { name: /^Feet below/ })).toHaveCount(0)
  await expect(depth).toContainText(/\d m$/)
})

test('imports a preset, and replaces it with a file of the same name', async ({ page }) => {
  // An exported built-in preset, which keeps the built-in's file name and its name.
  const builtIn = await (await page.request.get('/signalk/v1/unitpreferences/presets/nautical-metric')).json()
  const file = (name: string, preset: object) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(preset))
  })
  await page.goto('#/settings/units')
  await expect(page.getByRole('button', { name: 'Choose file' })).toBeEnabled()
  await page.getByLabel('Preset file').setInputFiles(file('nautical-metric.json', builtIn))
  await expect(page.getByRole('link', { name: /^Nautical \(Metric\) 2/ })).toBeVisible()

  // The same file name again replaces it, once asked.
  await page.getByLabel('Preset file').setInputFiles(file('nautical-metric-2.json', { ...builtIn, name: 'Replaced' }))
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
  await expect(page.getByRole('link', { name: /^Replaced/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Nautical \(Metric\) 2/ })).toHaveCount(0)
})

test('saves a preset by what the boat has now, not by what it had when the page opened', async ({ page }) => {
  const api = '/signalk/v1/unitpreferences/presets'
  const builtIn = await (await page.request.get(`${api}/nautical-metric`)).json()
  // What another admin does, which this page isn't told.
  const elsewhere = {
    put: (id: string, name: string) => page.request.put(`${api}/custom/${id}`, { data: { ...builtIn, name } }),
    delete: (id: string) => page.request.delete(`${api}/custom/${id}`)
  }
  const ids = async () =>
    ((await (await page.request.get(api)).json()) as { custom: { name: string }[] }).custom.map((p) => p.name).sort()
  await elsewhere.put('ours', 'Ours')
  await elsewhere.put('summer', 'Summer')
  await page.goto('#/settings/units')
  await page.getByRole('link', { name: /^Ours/ }).click()
  const name = page.getByLabel('Name')
  await expect(name).toHaveValue('Ours')

  // A name that another preset has been given since is refused, and nothing is saved.
  await name.fill('Winter')
  await elsewhere.put('summer', 'Winter')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('main').getByText('Another preset has this name')).toBeVisible()
  expect((await (await page.request.get(`${api}/ours`)).json()).name).toBe('Ours')

  // The one it had before is free.
  await name.fill('Summer')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  expect((await (await page.request.get(`${api}/ours`)).json()).name).toBe('Summer')

  // A preset that was deleted stays deleted.
  await name.fill('Autumn')
  await elsewhere.delete('ours')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('[data-message]')).toContainText('There’s no such preset')
  await expect(page.getByText('It may have been deleted.')).toBeVisible()
  expect(await ids()).toEqual(['summer'])

  // A new one doesn't take the place of one made since, even when the list was asked for before that.
  await page.goto('#/settings/units/nautical-metric')
  await page.getByRole('combobox', { name: 'Depth unit' }).click()
  await page.getByRole('option', { name: 'foot', exact: true }).click()
  let release = () => {}
  let read = () => {}
  const wasRead = new Promise<void>((resolve) => (read = resolve))
  const isHeld = new Promise<void>((resolve) => (release = resolve))
  await page.route(
    '**/unitpreferences/presets',
    async (route) => {
      const response = await route.fetch()
      read()
      await isHeld
      await route.fulfill({ response }).catch(() => {})
    },
    { times: 1 }
  )
  await page.getByRole('button', { name: 'Save as a new preset' }).click()
  await wasRead
  const naming = page.getByRole('alertdialog')
  await naming.getByLabel('Name').fill('Feet below')
  await elsewhere.put('feet-below', 'Theirs')
  await naming.getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/#\/settings\/units\/feet-below-2$/)
  release()
  expect(await ids()).toEqual(['feet-below', 'feet-below-2', 'summer'])

  // Nor does one from a file, without asking.
  await page.goto('#/settings/units')
  await expect(page.getByRole('link', { name: /^Feet below/ })).toBeVisible()
  await elsewhere.put('deck', 'Deck')
  await page.getByLabel('Preset file').setInputFiles({
    name: 'deck.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...builtIn, name: 'From a file' }))
  })
  const asking = page.getByRole('alertdialog', { name: 'Replace Deck?' })
  await asking.getByRole('button', { name: 'Cancel' }).click()
  expect((await (await page.request.get(`${api}/deck`)).json()).name).toBe('Deck')
})

test('keeps saying on the page that others may still see the old units', async ({ page }) => {
  const warning = 'Pages already open may show the old units until they reload.'
  const builtIn = await (await page.request.get('/signalk/v1/unitpreferences/presets/nautical-metric')).json()
  const add = (name: string) =>
    page.getByLabel('Preset file').setInputFiles({
      name: `${name}.json`,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...builtIn, name }))
    })
  await page.route('**/unitpreferences/config', (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: 'Broken' }) : route.fallback()
  )
  await page.goto('#/settings/units')
  await expect(page.getByRole('button', { name: 'Choose file' })).toBeEnabled()
  await add('First')
  const said = page.locator('[data-message]')
  await expect(said).toHaveCount(1)
  await expect(said).toContainText('Imported First')
  await expect(said).toContainText(warning)
  await expect(said).toHaveCount(0)
  await expect(page.getByRole('main').getByText(warning)).toBeVisible()

  // Another change that reaches them ends it.
  await page.unroute('**/unitpreferences/config')
  await add('Again')
  await expect(page.getByRole('main').getByText(warning)).toHaveCount(0)

  // The default's own preset goes, and the setting that names it can't be changed.
  await page.request.put('/signalk/v1/unitpreferences/config', { data: { activePreset: 'First' } })
  await page.route('**/unitpreferences/config', (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: 'Broken' }) : route.fallback()
  )
  await page.getByRole('link', { name: /^First/ }).click()
  // The page before has a More button too, and stays a moment.
  await expect(page.getByRole('heading', { name: 'First', level: 1 })).toBeVisible()
  await page.locator('main').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Delete preset' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('main').getByText(/^Couldn’t change the default units/)).toBeVisible()

  // Pages weren't told of that either, and it says both.
  await expect(page.getByRole('main').getByText(warning)).toBeVisible()

  // Another preset doesn't put the default right, and choosing one does.
  await page.unroute('**/unitpreferences/config')
  await add('Second')
  await expect(page.getByRole('link', { name: /^Second/ })).toBeVisible()
  await expect(page.getByRole('main').getByText(/^Couldn’t change the default units/)).toBeVisible()
  await page.getByRole('combobox', { name: 'Default' }).click()
  await page.getByRole('option', { name: /^Second/ }).click()
  await expect(page.getByRole('main').getByText(/default units|old units/)).toHaveCount(0)
})
