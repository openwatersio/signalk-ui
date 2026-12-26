import contract from '../contract/home.json' with { type: 'json' }
import { expect, SIGNED_IN, test } from '../fixtures'

const HOME = '/signalk/v1/applicationData/user/signalk-ui/1.0.0/home'
// One kind of widget that comes in each size.
const KINDS: Record<string, string> = { '1x1': 'number', '2x1': 'number', '1x2': 'bar', '2x2': 'gauge' }

// The narrowest phone that gets four columns is 408 points wide.
test.use({ viewport: { width: 430, height: 1200 }, contextOptions: { reducedMotion: 'reduce' } })

test('packs a page of Home as the native apps do', async ({ page, playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: SIGNED_IN })
  try {
    for (const { name, columns, sizes, expected } of contract.grid) {
      const items = sizes.map((size, index) => ({
        type: 'widget',
        id: `w${index}`,
        widget: KINDS[size],
        size,
        paths: { value: { path: 'navigation.speedOverGround' } }
      }))
      expect((await admin.post(`${HOME}/pages`, { data: [{ items }] })).ok()).toBe(true)
      await page.goto('./')
      const tiles = page.locator('main ul > li').filter({ has: page.locator('[data-widget]') })
      await expect(tiles).toHaveCount(items.length)
      const counted = await tiles
        .first()
        .evaluate((tile) => getComputedStyle(tile.parentElement!).gridTemplateColumns.split(' ').length)
      expect(counted, `the columns this page has, for: ${name}`).toBe(columns)
      const cells = await tiles.evaluateAll((all) => {
        const grid = all[0]!.parentElement!
        const { columnGap, rowGap, gridTemplateColumns, gridAutoRows } = getComputedStyle(grid)
        const across = parseFloat(gridTemplateColumns) + parseFloat(columnGap)
        const down = parseFloat(gridAutoRows) + parseFloat(rowGap)
        const first = all[0]!.getBoundingClientRect()
        return all.map((tile) => {
          const { left, top } = tile.getBoundingClientRect()
          return [Math.round((left - first.left) / across), Math.round((top - first.top) / down)]
        })
      })
      expect(cells, name).toEqual(expected)
    }
  } finally {
    await admin.post(HOME, { data: {} })
    await admin.dispose()
  }
})
