import { expect, test } from '@playwright/test'

test('saves the boat, and keeps what was left empty empty', async ({ page }) => {
  await page.goto('#/settings')
  await page.getByRole('link', { name: /^Boat/ }).click()
  await page.getByLabel('Name').fill('Wren')
  await page.getByLabel('Length overall (m)').fill('11.6')
  await page.getByLabel('Draft (m)').fill('')
  await page.getByLabel('MMSI').fill('12345')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Use nine digits')).toBeVisible()

  await page.getByLabel('MMSI').fill('366123456')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Name')).toHaveValue('Wren')
  await expect(page.getByLabel('Length overall (m)')).toHaveValue('11.6')
  await expect(page.getByLabel('Draft (m)')).toHaveValue('')
  await expect(page.getByLabel('MMSI')).toHaveValue('366123456')
  const vessel = await (await page.request.get('/skServer/vessel')).json()
  expect(vessel).toMatchObject({ name: 'Wren', mmsi: '366123456', length: 11.6 })
  expect(vessel.draft).toBeUndefined()
})
