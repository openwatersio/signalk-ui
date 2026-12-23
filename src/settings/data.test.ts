import { describe, expect, it } from 'vitest'
import { pathName } from '@/lib/names'
import { describeDefaultTimeout, groupTitle, move, prioritiesToServer, timeoutsToForm, timeoutsToServer } from './data'

describe('pathName', () => {
  it('turns the last part of a path into words', () => {
    expect(pathName('navigation.speedOverGround')).toBe('Speed over ground')
    expect(pathName('navigation.position')).toBe('Position')
  })
})

describe('groupTitle', () => {
  it('names a few, and counts the rest', () => {
    expect(groupTitle(['navigation.position'])).toBe('Position')
    expect(groupTitle(['a.position', 'a.courseOverGroundTrue', 'a.speedOverGround'])).toBe(
      'Position, Course over ground true, and Speed over ground'
    )
    expect(groupTitle(['a.one', 'a.two', 'a.three', 'a.four'])).toBe('One, Two and 2 more')
  })
})

describe('move', () => {
  it('moves one place, and not past either end', () => {
    expect(move(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
    expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
  })
})

describe('prioritiesToServer', () => {
  const saved = { groups: [], overrides: { 'navigation.position': [{ sourceRef: 'x', timeout: 0 }] }, defaults: {} }
  const found = [
    { id: 'a+b', matchedSavedId: null, sources: ['b', 'a'], paths: [] },
    { id: 'c+d', matchedSavedId: null, sources: ['c', 'd'], paths: [] },
    { id: 'e+f', matchedSavedId: 'saved', sources: ['e', 'f'], paths: [] }
  ]

  it('saves the groups changed here and the ones already saved, and keeps per-value orders', () => {
    expect(prioritiesToServer(saved, found, new Set(['a+b']), 20_000)).toEqual({
      groups: [
        { id: 'a+b', sources: ['b', 'a'] },
        { id: 'saved', sources: ['e', 'f'] }
      ],
      overrides: saved.overrides,
      defaults: { fallbackMs: 20_000 }
    })
  })

  it('keeps a saved group that isn’t shown, such as before any data arrives', () => {
    const before = { ...saved, groups: [{ id: 'gps', sources: ['x', 'y'] }] }
    expect(prioritiesToServer(before, [], new Set(), 20_000).groups).toEqual([{ id: 'gps', sources: ['x', 'y'] }])
  })
})

describe('describeDefaultTimeout', () => {
  it.each([
    [{ enforceDataTimeouts: true }, 'Signal K’s default'],
    [{ enforceDataTimeouts: true, defaultTimeout: 60 }, 'Times out after 60 s (default)'],
    [{ enforceDataTimeouts: true, defaultTimeout: 5 }, 'Times out after 5 s (default)'],
    [{ enforceDataTimeouts: true, defaultTimeout: 0 }, 'Never times out (default)'],
    [{ enforceDataTimeouts: true, useDefaultTimeouts: false }, 'Never times out (default)'],
    [{ enforceDataTimeouts: false, defaultTimeout: 60 }, 'Never times out (default)'],
    [undefined, 'Never times out (default)']
  ])('says what %j does', (staleness, says) => {
    expect(describeDefaultTimeout({ options: {}, staleness })).toBe(says)
  })

  it('promises nothing before the settings load', () => {
    expect(describeDefaultTimeout(undefined)).toBe('Signal K’s default')
  })
})

describe('timeoutsToServer', () => {
  it('sends the options the server requires', () => {
    expect(timeoutsToServer({ enforceDataTimeouts: true })).toEqual({
      options: {},
      staleness: { enforceDataTimeouts: true }
    })
  })

  it('keeps when other boats are forgotten apart from the timeouts', () => {
    const settings = { options: {}, staleness: { defaultTimeout: 45 }, pruneContextsMinutes: 90 }
    expect(timeoutsToServer(timeoutsToForm(settings))).toEqual(settings)
  })
})
