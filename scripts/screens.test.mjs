import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

const run = (...args) => spawnSync('node', ['scripts/screens.mjs', ...args], { encoding: 'utf8' })

// Each stops before any server or browser starts.
describe('npm run screens', () => {
  it.each([
    ['no screens', [], 'Name at least one screen'],
    ['an address without #/', ['/data'], "/data isn't a file, or an address that starts with #/"],
    ['a file that is not there', ['missing.screens.ts'], "missing.screens.ts isn't a file"],
    ['a look it does not have', ['#/data', '--look', 'pink'], 'There is no look called pink'],
    ['an option it does not have', ['#/data', '--wide'], "Unknown option '--wide'"],
    ['a folder that test runs empty', ['#/data', '--out', 'test-results/before'], 'Test runs empty test-results']
  ])('refuses %s', (_, args, message) => {
    const { status, stderr } = run(...args)
    expect(stderr).toContain(message)
    expect(status).toBe(1)
  })
})
