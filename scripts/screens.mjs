#!/usr/bin/env node
// Takes pictures of the screens you name at phone, tablet and wide widths, and puts them side by side on a sheet.
//
//   npm run screens -- '#/data' '#/settings/security'
//   npm run screens -- my.screens.ts --look night --out screens/before
//
// A file names the states that take some steps to reach. Each is an address, or a function that gets the page there and
// waits until it looks right. All screens share a server or two, so a function that changes something on the server
// returns another that puts it back, and does its own cleaning up if it fails:
//
//   export default {
//     Preferences: '#/preferences',
//     'Account menu': async (page) => {
//       await page.goto('#/')
//       await page.getByRole('button', { name: 'Account' }).click()
//     }
//   }
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve, sep } from 'node:path'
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
      out: { type: 'string', default: 'screens' },
      workers: { type: 'string', default: '2' }
    }
  })
} catch (error) {
  fail(error.message)
}
const { positionals, values } = args
if (!positionals.length) fail('Name at least one screen.')
if (!LOOKS.includes(values.look)) fail(`There is no look called ${values.look}.`)
const screens = positionals.map((name) => {
  if (name.startsWith('#/')) return { address: name }
  if (!existsSync(name)) fail(`${name} isn't a file, or an address that starts with #/.`)
  return { file: resolve(name) }
})
const out = resolve(values.out)
if (`${out}${sep}`.startsWith(resolve('test-results') + sep))
  fail('Test runs empty test-results. Choose another folder.')
mkdirSync(out, { recursive: true })

const { status, error } = spawnSync(
  'npx',
  ['playwright', 'test', '--config', 'playwright.screens.config.ts', `--workers=${values.workers}`],
  {
    stdio: 'inherit',
    env: { ...process.env, SCREENS: JSON.stringify({ screens, look: values.look, out, started: Date.now() }) }
  }
)
if (error) fail(error.message)
process.exit(status ?? 1)
