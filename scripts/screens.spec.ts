// Takes the pictures for `npm run screens`. See screens.mjs.
import { expect, test, type Page } from '../test/server'
import { report } from '../test/report'
import { LOOKS, settle } from './shoot'

type Screen = string | ((page: Page) => Promise<void>)

const { screens, look, out } = JSON.parse(process.env.SCREENS!) as {
  screens: ({ address: string } | { file: string })[]
  look: keyof typeof LOOKS
  out: string
}

const named: [string, Screen][] = []
for (const screen of screens) {
  if ('address' in screen) named.push([screen.address, screen.address])
  else {
    const { default: states } = await import(screen.file)
    // A file outside this package loads as CommonJS, which wraps the default export once more.
    named.push(...Object.entries((states.default ?? states) as Record<string, Screen>))
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await report(page, LOOKS[look])
  await expect(page.locator('html')).toHaveAttribute('data-theme', look)
})

// The number keeps the pictures in the order they were asked for, and apart when two names come out the same.
for (const [index, [name, screen]] of named.entries())
  test(`${index + 1} ${name}`, async ({ page }, { project }) => {
    if (typeof screen === 'string') await page.goto(screen)
    else await screen(page)
    await settle(page)
    const slug = name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'
    await page.screenshot({ path: `${out}/${String(index + 1).padStart(2, '0')}-${slug}.${project.name}.png` })
  })
