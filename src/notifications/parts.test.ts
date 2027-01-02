// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { readNotification } from './model'
import { standing } from './parts'

const at = Date.parse('2026-01-01T00:00:00Z')
const alarm = (status?: object, state = 'alarm') =>
  readNotification('notifications.a', { state, message: 'A', status }, '2026-01-01T00:00:00Z', 'a')!

it('says where an alarm stands', () => {
  expect(standing(alarm(), at + 120_000)).toBe('Alarm · 2 min ago')
  expect(standing(alarm({ silenced: true }), at)).toBe('Alarm · silenced')
  expect(standing(alarm({ silenced: true, acknowledged: true }), at)).toBe('Alarm · acknowledged')
  // It sounds all the same.
  expect(standing(alarm({ silenced: true }, 'emergency'), at + 120_000)).toBe('Emergency · 2 min ago')
})
