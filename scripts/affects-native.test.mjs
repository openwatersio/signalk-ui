import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const affects = (...files) =>
  ['ios', 'android'].filter(
    (app) =>
      execFileSync('scripts/affects-native.sh', [app], { input: files.join('\n'), encoding: 'utf8' }).trim() === 'true'
  )

it('skips both apps for a web change that updates their lists of what is missing', () => {
  expect(
    affects(
      'android/parity.md',
      'docs/ROADMAP.md',
      'docs/native/web-patterns.md',
      'ios/parity.md',
      'src/notifications/Toasts.tsx',
      'src/notifications/sound.test.ts',
      'src/server/queries.ts',
      'test/e2e/toasts.spec.ts'
    )
  ).toEqual([])
})

it('skips an app for files beside its code that only people and git read', () => {
  for (const file of ['ios/README.md', 'android/README.md', 'ios/.gitignore', 'android/.gitignore'])
    expect(affects(file), file).toEqual([])
})

it('tests an app when anything else in its folder changes', () => {
  for (const file of ['ios/SignalK/a.swift', 'ios/Info.plist', 'ios/upstream.lock.json', '"ios/caf\\303\\251.swift"'])
    expect(affects(file), file).toEqual(['ios'])
  for (const file of ['android/app/a.kt', 'android/gradle.properties']) expect(affects(file), file).toEqual(['android'])
  expect(affects('ios/parity.md', 'ios/SignalK/a.swift', 'android/parity.md')).toEqual(['ios'])
})

it('tests an app when a text file that its tests or its build read changes', () => {
  for (const file of ['ios/contract/starter-set.md', 'ios/SignalK/notes.md'])
    expect(affects(file), file).toEqual(['ios'])
  expect(affects('android/contract/starter-set.md')).toEqual(['android'])
})

it('skips both apps for the cases that reach them as a copy', () => {
  expect(affects('test/contract/home.json', 'src/home/layout.ts')).toEqual([])
})

it('tests an app when what runs its tests changes', () => {
  for (const file of [
    'scripts/server.mjs',
    'test/signalk-server/package.json',
    'scripts/ci-mac/find.sh',
    '.github/workflows/ios-app.yml'
  ])
    expect(affects(file), file).toEqual(['ios'])
  for (const file of ['.github/workflows/native.yml', 'scripts/affects-native.sh', 'mise.toml'])
    expect(affects(file), file).toEqual(['ios', 'android'])
  expect(affects('scripts/test-logs/gradle.mjs')).toEqual(['android'])
  for (const file of [
    'scripts/test-logs/xcode.mjs',
    'scripts/start-simulator.sh',
    'scripts/slim-simulator.sh',
    'scripts/secure-proxy.mjs'
  ])
    expect(affects(file), file).toEqual(['ios'])
  expect(affects('scripts/test-logs/log.mjs')).toEqual(['ios', 'android'])
})

it('is not fooled by a similar name, or by an empty list', () => {
  for (const file of ['iosfoo/a', 'docs/ios/a.swift', 'scripts/server.mjsx']) expect(affects(file), file).toEqual([])
  expect(affects('')).toEqual(['ios', 'android'])
})

it('fails for an app it does not know', () => {
  expect(() => execFileSync('scripts/affects-native.sh', ['web'], { input: 'a', stdio: 'pipe' })).toThrow()
})

it('tests the app when the search itself fails', () => {
  const folder = mkdtempSync(join(tmpdir(), 'affects-native-'))
  writeFileSync(join(folder, 'grep'), '#!/bin/bash\nexit 2\n')
  chmodSync(join(folder, 'grep'), 0o755)
  const env = { ...process.env, PATH: `${folder}:${process.env.PATH}` }
  const answer = execFileSync('scripts/affects-native.sh', ['ios'], { input: 'ios/a.swift', encoding: 'utf8', env })
  rmSync(folder, { recursive: true })
  expect(answer.trim()).toBe('true')
})
