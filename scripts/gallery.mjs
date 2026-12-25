#!/usr/bin/env node
// Takes a picture of each widget in every state, from the page in gallery/. It needs no Signal K server.
//
//   npm run gallery
//   npm run gallery -- battery tank --look all --out screens/before
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

// The column names stay in view as the page scrolls, which would put them in the middle of a tall picture.
const UNSTUCK = 'thead { position: static !important }'
const LOOKS = ['light', 'dark', 'night']
const usage = `Usage: npm run gallery -- [widget]... [--look ${LOOKS.join('|')}|all] [--out folder]`

function fail(message) {
  console.error(`${message}\n${usage}`)
  process.exit(1)
}

let args
try {
  args = parseArgs({
    allowPositionals: true,
    options: { look: { type: 'string', default: 'light' }, out: { type: 'string', default: 'screens/gallery' } }
  })
} catch (error) {
  fail(error.message)
}
const { positionals: asked, values } = args
if (values.look !== 'all' && !LOOKS.includes(values.look)) fail(`There is no look called ${values.look}.`)
const looks = values.look === 'all' ? LOOKS : [values.look]
const out = resolve(values.out)
if (`${out}${sep}`.startsWith(resolve('test-results') + sep))
  fail('Test runs empty test-results. Choose another folder.')

const server = await createServer({ logLevel: 'warn', server: { open: false, hmr: false, watch: null } })
let browser
try {
  await server.listen()
  browser = await chromium.launch()
  // Twice as sharp, so small words can be read.
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
  const errors = []
  const pictures = []
  page.on('pageerror', (error) => errors.push(error.message))
  for (const look of looks) {
    await page.goto(new URL(`gallery.html?look=${look}`, server.resolvedUrls.local[0]).href)
    await page.locator('[data-type]').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    const ids = await page.locator('[data-type]').evaluateAll((all) => all.map(({ dataset }) => dataset.type))
    const unknown = asked.filter((id) => !ids.includes(id))
    if (unknown.length) throw new Error(`No widget is called ${unknown.join(' or ')}. There are ${ids.join(', ')}.`)
    for (const id of asked.length ? asked : ids) {
      const widget = page.locator(`[data-type="${id}"]`)
      for (const alert of await widget.getByRole('alert').allTextContents()) errors.push(`${id} threw: ${alert}`)
      const picture = await widget.screenshot({ animations: 'disabled', style: UNSTUCK })
      pictures.push([`${out}/${id}.${look}.png`, picture])
    }
  }
  // Written only when all of them are good, so a failure doesn't replace the pictures from before a change.
  if (errors.length) throw new Error([...new Set(errors)].join('\n'))
  mkdirSync(out, { recursive: true })
  for (const [path, picture] of pictures) {
    writeFileSync(path, picture)
    console.log(path)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
