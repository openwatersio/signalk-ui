import { expect, it } from 'vitest'
import { restoreAfter } from './queries'
import type { RestoreStatus } from './types'

const copying = { state: 'Copying Files', message: 'Copying settings.json', percentComplete: '-' }
const installing = { state: 'Installing Plugins', message: '', percentComplete: 100 }
const complete = { state: 'Complete', message: 'Please restart', percentComplete: 100 }
const failed = { state: 'error', message: 'ENOSPC: no space left on device', percentComplete: '-' }
const after = (...heard: RestoreStatus[]) => heard.reduce<RestoreStatus | null>(restoreAfter, null)

it('ends on what Signal K said last when no copy failed', () => {
  expect(after(copying, installing, complete)).toBe(complete)
})

it('keeps a copy’s error, whether it arrives before or after the end', () => {
  expect(after(copying, installing, failed, installing, complete)).toBe(failed)
  expect(after(copying, installing, complete, failed)).toBe(failed)
})

it('keeps the error of a restore of several files', () => {
  const other = { ...copying, message: 'Copying defaults.json' }
  expect(after(copying, other, installing, failed, complete)).toBe(failed)
})

it('keeps an error that Signal K gave no words for', () => {
  const silent = { state: 'error', percentComplete: '-' }
  expect(after(copying, installing, complete, silent)).toBe(silent)
})

it('keeps the first of several errors', () => {
  const second = { ...failed, message: 'EACCES: permission denied' }
  expect(after(copying, installing, failed, second, complete)).toBe(failed)
})

it('follows a restore that starts after one that failed', () => {
  expect(after(copying, installing, failed, complete, copying)).toBe(copying)
  expect(after(copying, installing, failed, complete, copying, installing, complete)).toBe(complete)
})
