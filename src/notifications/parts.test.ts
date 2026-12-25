import { expect, it } from 'vitest'
import { readNotification } from './model'
import { standing } from './parts'

it('says how long is left of a snooze, and no more than was picked', () => {
  const at = Date.parse('2026-01-01T00:00:00Z')
  const alarm = readNotification('notifications.a', { state: 'alarm', message: 'A' }, undefined, 'a')!
  const snooze = { at, until: at + 5 * 60_000, level: 'alarm' } as const
  // Drawn 4 seconds before it was snoozed.
  expect(standing(alarm, at - 4000, snooze)).toBe('Snoozed for 5 min')
  expect(standing(alarm, at + 61_000, snooze)).toBe('Snoozed for 4 min')
  expect(standing(alarm, at, { at, level: 'alarm' })).toBe('Snoozed until it ends')
})
