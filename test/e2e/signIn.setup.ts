import { expect, test as setup } from '@playwright/test'

setup('signs in, after a wrong password', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('User name').fill('admin')
  await page.getByLabel('Password').fill('wrong')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  // The server turns security on and restarts the first time it runs, so this can take a few tries.
  await expect(async () => {
    await page.getByLabel('Password').fill('admin')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Extensions' })).toBeVisible({ timeout: 3000 })
  }).toPass()
  await page.context().storageState({ path: 'test-results/signed-in.json' })
})
