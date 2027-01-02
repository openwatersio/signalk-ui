import { expect, test, type Locator, type Page } from '../fixtures'

// Something open on top takes the next click outside it, which only closes it. Nothing behind it reacts.

test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** At a place on the screen, whatever is there. A locator's own click waits until nothing covers it. */
type Press = (page: Page, x: number, y: number) => Promise<void>
const middle = async (behind: Locator) => {
  const box = (await behind.boundingBox())!
  return [box.x + box.width / 2, box.y + box.height / 2] as const
}

const presses: Record<string, Press> = {
  click: (page, x, y) => page.mouse.click(x, y),
  tap: (page, x, y) => page.touchscreen.tap(x, y)
}

for (const [name, press] of Object.entries(presses)) {
  test.describe(`a ${name} outside`, () => {
    test.use({ hasTouch: name === 'tap' })
    // A list opened with a finger is placed another way than one opened with a mouse.
    const open = (what: Locator) => (name === 'tap' ? what.tap() : what.click())

    // One that can be typed in is another component, over the same sheet.
    for (const field of ['Unit', 'Name'])
      test(`the ${field} select in a sheet closes only the select`, async ({ page }) => {
        await page.goto('./')
        await page.locator('main').getByRole('button', { name: 'More' }).click()
        await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
        await page.getByRole('button', { name: 'Add', exact: true }).click()
        const gallery = page.getByRole('dialog', { name: 'Add', exact: true })
        await gallery.getByRole('button', { name: /^Number/ }).click()
        const sheet = page.getByRole('dialog', { name: 'Widget settings' })
        await sheet.getByRole('button', { name: /^Value/ }).click()
        await sheet
          .getByRole('list', { name: 'Values' })
          .getByRole('button')
          .filter({ hasText: 'navigation.speedOverGround' })
          .click()
        const advanced = sheet.getByRole('button', { name: 'Advanced' })
        await advanced.click()
        const select = sheet.getByRole('combobox', { name: field, exact: true })
        const at = await middle(advanced)
        // The section's own button, and Home beside the sheet.
        for (const [x, y] of [at, [20, 600]] as const) {
          await open(select)
          await expect(page.getByRole('listbox')).toBeVisible()
          await press(page, x, y)
          await expect(page.getByRole('listbox')).toHaveCount(0)
          await expect(sheet).toBeVisible()
          await expect(advanced).toHaveAttribute('aria-expanded', 'true')
        }
        // The next one goes through.
        await press(page, ...at)
        await expect(advanced).toHaveAttribute('aria-expanded', 'false')
        await press(page, 20, 600)
        await expect(sheet).toHaveCount(0)
      })

    test('a select on a page closes only the select', async ({ page }) => {
      await page.goto('#/settings/units')
      const back = await middle(page.getByRole('button', { name: 'Back' }))
      await open(page.getByRole('combobox').first())
      await expect(page.getByRole('listbox')).toBeVisible()
      await press(page, ...back)
      await expect(page.getByRole('listbox')).toHaveCount(0)
      await expect(page).toHaveURL(/#\/settings\/units$/)
    })

    test('a menu or popover closes only that', async ({ page }) => {
      await page.goto('#/data/navigation')
      const value = page.getByRole('link', { name: /^Speed over ground/ })
      await expect(value).toBeVisible()
      const back = await middle(page.getByRole('button', { name: 'Back' }))
      const menu = page.getByRole('menu')
      await open(page.locator('main').getByRole('button', { name: 'More' }))
      await expect(menu).toBeVisible()
      await press(page, ...back)
      await expect(menu).toHaveCount(0)
      await expect(page).toHaveURL(/#\/data\/navigation$/)

      const at = await middle(value)
      const popover = page.getByRole('dialog', { name: 'Filter by source' })
      for (const [x, y] of [at, back] as const) {
        await open(page.getByRole('button', { name: 'Filter by source' }))
        await expect(popover).toBeVisible()
        await press(page, x, y)
        await expect(popover).toHaveCount(0)
        await expect(page).toHaveURL(/#\/data\/navigation$/)
      }
    })
  })
}
