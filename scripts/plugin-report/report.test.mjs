import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'report.mjs')

const SETS = ['never set up', 'empty', 'filled in', 'from an older version']
const schema = { type: 'object', properties: { interval: { type: 'number' } } }

/** One plugin as the steps before the report leave it: its status, its schema, its cases and the form's results. */
const plugin = (name, { status = 'read', why, results = {}, hasCases = true } = {}) => ({
  name,
  entry: { name, version: '1.0.0', status, ...(why ? { why } : {}) },
  hasCases,
  results: SETS.map((stored) => ({ package: name, stored, saved: {}, ...results[stored] }))
})

/** Runs the report over these plugins, and gives what it printed and how it ended. */
function report(plugins, ...flags) {
  const work = mkdtempSync(path.join(tmpdir(), 'plugin-report-'))
  mkdirSync(path.join(work, 'schemas'))
  mkdirSync(path.join(work, 'cases'))
  const write = (file, value) => writeFileSync(path.join(work, file), JSON.stringify(value))
  write(
    'status.json',
    plugins.map(({ entry }) => entry)
  )
  write(
    'results.json',
    plugins.flatMap(({ entry, results }) => (entry.status === 'read' ? results : []))
  )
  for (const { name, entry, hasCases } of plugins) {
    if (entry.status !== 'read') continue
    write(`schemas/${name}.json`, { package: name, version: entry.version, schema })
    if (hasCases) write(`cases/${name}.json`, { package: name, schema, stored: [] })
  }
  const { status, stdout } = spawnSync(process.execPath, [script, work, ...flags], { encoding: 'utf8' })
  return { status, stdout }
}

const fine = plugin('fine-plugin')
const inPart = plugin('part-plugin', {
  results: { 'from an older version': { saved: undefined, refused: ['root_name-error: Required'] } }
})
const wrong = plugin('wrong-plugin', { results: { 'filled in': { removed: ['.interval'] } } })

it('succeeds with --fail when every plugin is fine, checked in part or has no settings', () => {
  const { status, stdout } = report([fine, inPart], '--fail')
  expect(status).toBe(0)
  expect(stdout).toContain('1 checked in part, 1 fine.')
  expect(stdout).not.toContain('Needs a look')
})

it.each([
  ['wrong', wrong, 'wrong-plugin 1.0.0 is wrong: filled in: saving drops .interval'],
  [
    'not checked',
    plugin('unmade-plugin', { hasCases: false }),
    'unmade-plugin 1.0.0 is not checked: no stored settings'
  ],
  [
    'not loaded',
    plugin('absent-plugin', { status: 'not loaded', why: 'the server did not list it' }),
    'absent-plugin 1.0.0 is not loaded: the server did not list it'
  ],
  [
    'not installed',
    plugin('other-plugin', { status: 'not installed', why: 'npm offers another hash' }),
    'other-plugin 1.0.0 is not installed: npm offers another hash'
  ]
])('fails with --fail when a plugin is %s, and names it first', (_, faulty, line) => {
  const { status, stdout } = report([fine, faulty], '--fail')
  expect(status).toBe(1)
  expect(stdout).toContain(line)
  expect(stdout.indexOf('### Needs a look')).toBeLessThan(stdout.indexOf('| Plugin |'))
})

it('only reports without --fail, whatever it finds', () => {
  const { status, stdout } = report([fine, wrong])
  expect(status).toBe(0)
  expect(stdout).toContain('wrong-plugin 1.0.0 is wrong')
})
