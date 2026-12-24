// Takes the pictures for `npm run screens`. See screens.mjs.
import { expect, test, type Page } from '../test/server'
import { report } from '../test/report'
import { LOOKS } from './looks'

type Screen = string | ((page: Page) => Promise<unknown>)

const { screens, look, out } = JSON.parse(process.env.SCREENS!) as {
  screens: ({ address: string } | { file: string })[]
  look: keyof typeof LOOKS
  out: string
}

async function statesIn(file: string) {
  const loaded = (await import(file)).default
  // A file outside this package loads as CommonJS, which wraps the default export once more.
  const states = Object.entries((loaded?.__esModule ? loaded.default : (loaded ?? {})) as Record<string, Screen>)
  if (!states.length) throw new Error(`${file} has no screens in its default export`)
  return states
}

const named: [string, Screen][] = []
for (const screen of screens) {
  if ('address' in screen) named.push([screen.address, screen.address])
  else named.push(...(await statesIn(screen.file)))
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await report(page, LOOKS[look])
  await expect(page.locator('html')).toHaveAttribute('data-theme', look)
  // A new server takes a while to hear from its instruments.
  const depth = '/signalk/v1/api/vessels/self/environment/depth/belowTransducer'
  await expect.poll(async () => (await page.request.get(depth)).ok(), { timeout: 25_000 }).toBe(true)
  // The screen then loads as a page of its own, so waiting for the network means waiting for that screen.
  await page.goto('about:blank')
})

async function open(page: Page, address: string) {
  await page.goto(address)
  await page.waitForLoadState('networkidle')
  await expect(page.locator('#root')).not.toBeEmpty()
  await expect(page.getByRole('status', { name: /^Loading/ })).toHaveCount(0)
  // The UI sends an address it doesn't know to Home.
  expect(new URL(page.url()).hash, 'The UI went to another screen').toBe(new URL(address, page.url()).hash)
}

// The number keeps the pictures in the order they were asked for, and apart when two names come out the same.
for (const [index, [name, screen]] of named.entries())
  test(`${index + 1} ${name}`, async ({ page }, { project }) => {
    const undo = typeof screen === 'string' ? await open(page, screen) : await screen(page)
    try {
      await expect(page.locator('html')).toHaveAttribute('data-theme', look)
      await page.waitForTimeout(500)
      const slug = name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'
      const file = `${String(index + 1).padStart(3, '0')}-${slug}.${project.name}.png`
      await page.screenshot({ path: `${out}/${file}`, animations: 'disabled' })
    } finally {
      if (typeof undo === 'function') await undo()
    }
  })
