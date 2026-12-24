import type { Page } from '@playwright/test'

/** Pauses Data from the More menu. */
export async function pause(page: Page) {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Pause' }).click()
}
