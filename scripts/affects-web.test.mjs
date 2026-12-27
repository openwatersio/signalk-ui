// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { expect, it } from 'vitest'

const affectsWeb = (...files) =>
  execFileSync('scripts/affects-web.sh', { input: files.join('\n'), encoding: 'utf8' }).trim() === 'true'

it('skips the web tests for the native apps, their tools, the demo and the docs', () => {
  for (const file of ['ios/a.swift', 'android/b.kt', 'docs/native/PLAN.md', 'CONTRIBUTING.md', 'scripts/native.mjs'])
    expect(affectsWeb(file), file).toBe(false)
  expect(affectsWeb('scripts/ci-mac/find.sh', '.github/workflows/ios-app.yml')).toBe(false)
  expect(affectsWeb('scripts/affects-native.sh', 'scripts/affects-native.test.mjs')).toBe(false)
  expect(affectsWeb('scripts/ios-runs.mjs', 'scripts/ios-runs.test.mjs')).toBe(false)
  expect(affectsWeb('.github/workflows/older-ios-runs.yml')).toBe(false)
  expect(affectsWeb('demo/worker.mjs', '.github/workflows/demo.yml')).toBe(false)
  expect(affectsWeb('ios/a.swift', '.github/workflows/native.yml', '.github/workflows/actions.lock')).toBe(false)
})

it('runs them for anything else', () => {
  for (const file of [
    'src/a.ts',
    'design/tokens.json',
    'package.json',
    'scripts/server.mjs',
    '.github/workflows/ci.yml'
  ])
    expect(affectsWeb(file), file).toBe(true)
  expect(affectsWeb('docs/a.md', 'src/b.ts')).toBe(true)
})

it('is not fooled by a similar name, or by an empty list', () => {
  for (const file of ['iosfoo/a', 'src/CONTRIBUTING.md', 'scripts/native.mjsx', '"docs/caf\\303\\251.md"', ''])
    expect(affectsWeb(file), file).toBe(true)
})
