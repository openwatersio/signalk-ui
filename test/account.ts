import type { Page } from '@playwright/test'

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' })

/** Opens Preferences the way people do. */
export async function openPreferences(page: Page) {
  await menu(page).getByRole('link', { name: 'Settings', exact: true }).click()
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Preferences/ })
    .click()
}

/** Asks to restart Signal K, which a dialog then confirms. */
export async function askToRestart(page: Page) {
  await page.goto('./#/settings/server')
  await page.getByRole('main').getByRole('button', { name: 'Restart', exact: true }).click()
}
