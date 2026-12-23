import { expect, test } from '../fixtures'

test.use({ storageState: { cookies: [], origins: [] } })

test('signs in, after a wrong password', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('User name').fill('admin')
  await page.getByLabel('Password').fill('wrong')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Password').fill('admin')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Find an app' })).toBeVisible()
})
