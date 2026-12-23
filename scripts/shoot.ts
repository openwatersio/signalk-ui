import { expect, type Page } from '@playwright/test'

/** What the boat reports for each look, so that a run always starts from the same colors. */
export const LOOKS = {
  light: { 'environment.displayMode': null, 'environment.mode': 'day', 'navigation.state': 'sailing' },
  dark: { 'environment.displayMode': null, 'environment.mode': 'night', 'navigation.state': 'anchored' },
  night: { 'environment.displayMode': null, 'environment.mode': 'night', 'navigation.state': 'sailing' }
}

/** Waits until the page has what it asked for, and nothing is still moving into place. */
export async function settle(page: Page) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
}
