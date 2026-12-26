import { expect, it } from 'vitest'
import { summaryOf } from './schema'

it.each([
  [{ enabled: true }, 'Enabled'],
  [{ enable: false }, 'Disabled'],
  [{ active: true }, 'On'],
  [{ on: false }, 'Off'],
  [{ enabled: 'yes' }, '']
])('sums up %o as “%s”', (value, summary) => {
  expect(summaryOf(value)).toBe(summary)
})
