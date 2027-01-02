import { expect, type Page } from '@playwright/test'

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' })

/** Opens what each person chooses, the way people do. */
export async function openSettings(page: Page) {
  const settings = menu(page).getByRole('link', { name: 'Settings', exact: true })
  const more = menu(page).getByRole('button', { name: 'More' })
  await expect(settings.or(more).first()).toBeVisible()
  if (await settings.isVisible()) return settings.click()
  // A phone's bar has no room for it beside a few dashboards.
  await more.click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
}

/** Asks to restart Signal K, which a dialog then confirms. */
export async function askToRestart(page: Page) {
  await page.goto('./#/settings')
  await page.getByRole('main').getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Restart Signal K' }).click()
}
