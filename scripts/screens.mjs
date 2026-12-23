#!/usr/bin/env node
// Takes pictures of the screens you name at phone, tablet and wide widths, and puts them side by side on a sheet.
//
//   npm run screens -- '#/data' '#/settings/security'
//   npm run screens -- my-states.local.ts --look night --out /tmp/before
//
// A file names the states that take some steps to reach. Each is an address, or a function that gets the page there:
//
//   export default {
//     Preferences: '#/preferences',
//     'Account menu': async (page) => {
//       await page.goto('#/')
//       await page.getByRole('button', { name: 'Account' }).click()
//     }
//   }
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

const LOOKS = ['light', 'dark', 'night']
const usage = `Usage: npm run screens -- <address or file>... [--look ${LOOKS.join('|')}] [--out folder] [--workers n]`

function fail(message) {
  console.error(`${message}\n${usage}`)
  process.exit(1)
}

let args
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      look: { type: 'string', default: 'light' },
      out: { type: 'string', default: 'test-results/screens' },
      workers: { type: 'string', default: '2' }
    }
  })
} catch (error) {
  fail(error.message)
}
const { positionals, values } = args
if (!positionals.length) fail('Name at least one screen.')
if (!LOOKS.includes(values.look)) fail(`There is no look called ${values.look}.`)
const screens = positionals.map((name) => (/\.[mc]?[jt]s$/.test(name) ? { file: resolve(name) } : { address: name }))

const out = resolve(values.out)

// Pictures from an earlier run would end up on this run's sheets.
mkdirSync(out, { recursive: true })
for (const file of readdirSync(out))
  if (/^(\d+-.*\.(phone|tablet|wide)|sheet-\d+)\.png$/.test(file)) rmSync(resolve(out, file))

const { status } = spawnSync(
  'npx',
  ['playwright', 'test', '--config', 'playwright.screens.config.ts', `--workers=${values.workers}`],
  {
    stdio: 'inherit',
    env: { ...process.env, SCREENS: JSON.stringify({ screens, look: values.look, out }) }
  }
)
process.exit(status ?? 1)
