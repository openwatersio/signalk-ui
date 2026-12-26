import type { Page } from '@playwright/test'

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' })

/** Opens what each person chooses, the way people do. */
export async function openSettings(page: Page) {
  await menu(page).getByRole('link', { name: 'Settings', exact: true }).click()
}

/** Asks to restart Signal K, which a dialog then confirms. */
export async function askToRestart(page: Page) {
  await page.goto('./#/settings/server')
  await page.getByRole('main').getByRole('button', { name: 'Restart', exact: true }).click()
}
