import { expect, test } from '../fixtures'

// Each of these keeps its search in the address, so that Back returns to the same results.
const PAGES = {
  '#/data': 'Search the boat’s data',
  '#/plugins': 'Search installed plugins',
  '#/plugins/add': 'Search all plugins',
  '#/plugins/add/all': 'Search all plugins',
  '#/plugins/add/category/0': /^Search /,
  '#/settings': 'Search settings'
}

test('Enter right after typing opens what was typed', async ({ page }) => {
  await page.goto('#/settings')
  const search = page.getByLabel('Search settings')
  // Everything the search goes through has to be here first.
  await search.fill('backup')
  const first = page.getByRole('main').getByRole('link').first()
  await expect(first).toContainText(/back/i)
  const address = await first.getAttribute('href')
  await search.fill('')
  await search.evaluate((input: HTMLInputElement) => {
    input.focus()
    document.execCommand('insertText', false, 'backup')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  await expect.poll(() => new URL(page.url()).hash).toBe(address)
})

for (const [address, label] of Object.entries(PAGES))
  test(`keeps every letter typed at ${address} before the page has caught up`, async ({ page }) => {
    await page.goto(address)
    const search = page.getByRole('main').getByLabel(label)
    // React can draw the page twice as it opens, before the boat has answered, and the field with it.
    await expect(page.getByRole('main').getByRole('link').first()).toBeVisible()
    // Two letters in one go, so the page has had no time in between.
    await search.evaluate((input: HTMLInputElement) => {
      input.focus()
      for (const letter of 'gp') document.execCommand('insertText', false, letter)
    })
    await expect(page).toHaveURL(/\?q=gp$/)
    await expect(search).toHaveValue('gp')
  })
