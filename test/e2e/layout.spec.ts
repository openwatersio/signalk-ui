import { expect, test } from '@playwright/test'

const PAGES = {
  list: '#/extensions',
  add: '#/extensions/add',
  category: '#/extensions/add/category/1',
  'not installed': '#/extensions/signalk-tides',
  'long settings': '#/extensions/signalk-to-nmea2000',
  'own settings screen': '#/extensions/%40signalk%2Fapp-dock',
  log: '#/extensions/%40mxtommy%2Fkip/log'
}

for (const [name, address] of Object.entries(PAGES)) {
  test(`${name}: nothing breaks or runs off the side`, async ({ page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    await page.goto(address)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    for (const width of [320, page.viewportSize()!.width]) {
      await page.setViewportSize({ width, height: 820 })
      expect(
        await page.evaluate(
          () => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth
        )
      ).toBe(0)
    }
    expect(problems).toEqual([])
  })
}
