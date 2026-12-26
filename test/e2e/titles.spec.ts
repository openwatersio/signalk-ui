import { expect, test } from '../fixtures'
import { TITLES } from '../titles'

// History, tabs and bookmarks go by these. A page with no name leaves them all reading "Signal K".
for (const [route, { address, name, signedOut }] of Object.entries(TITLES)) {
  test.describe(() => {
    if (signedOut) test.use({ storageState: { cookies: [], origins: [] } })
    test(`names the tab at /${route} after the page`, async ({ page }) => {
      await page.goto(address)
      await expect(page).toHaveTitle(
        name ? (name.includes('Signal K') ? name : `${name} · Signal K`) : /.+ · Signal K$/
      )
    })
  })
}
