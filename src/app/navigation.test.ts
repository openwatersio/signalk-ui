import { expect, it } from 'vitest'
import { countInBar } from './navigation'

it('shows every place on a phone up to five, and then leaves room for Notifications and More', () => {
  // Home, Data and Plugins, then with a second dashboard, a third and a seventh. Notifications and Settings come after.
  expect([3, 4, 5, 9].map(countInBar)).toEqual([3, 3, 3, 3])
  // Without Plugins, as for everyone but an admin.
  expect([2, 3, 4].map(countInBar)).toEqual([2, 3, 3])
})
