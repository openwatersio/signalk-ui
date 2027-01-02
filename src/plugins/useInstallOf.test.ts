import { describe, expect, it } from 'vitest'
import { ServerError } from '@/server/http'
import { whyNot } from './useInstallOf'

describe('whyNot', () => {
  it('says an install needs the internet only for Signal K’s failed search, while the store can’t be reached', () => {
    const failed = new ServerError(500, 'fetch failed')
    expect(whyNot(failed, true)).toBe('This needs the internet.')
    expect(whyNot(failed, false)).toBe('fetch failed')
    // What else turned it away is still said.
    expect(whyNot(new ServerError(401, 'You’re signed out.'), true)).toBe('You’re signed out.')
    expect(whyNot(new ServerError(403, 'You don’t have permission.'), true)).toBe('You don’t have permission.')
    expect(whyNot(new ServerError(404, 'No such plugin: a'), true)).toBe('No such plugin: a')
    expect(whyNot(new Error('Can’t reach Signal K'), true)).toBe('Can’t reach Signal K')
  })
})
