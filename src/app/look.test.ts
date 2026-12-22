import { describe, expect, it } from 'vitest'
import { lookFor, readConditions } from './look'

describe('lookFor', () => {
  it('follows the device when the boat says nothing', () => {
    expect(lookFor({}, false)).toBe('light')
    expect(lookFor({}, true)).toBe('dark')
  })

  it('is light by day, whatever the device prefers', () => {
    expect(lookFor({ mode: 'day' }, true)).toBe('light')
  })

  it('is dark at night when the boat is not underway', () => {
    expect(lookFor({ mode: 'night' }, false)).toBe('dark')
    for (const state of ['anchored', 'Moored', 'aground', 'not-under-way', 'Reserved for future use-11', null])
      expect(lookFor({ mode: 'night', state }, false)).toBe('dark')
  })

  it('is night at night when the boat is underway', () => {
    for (const state of ['sailing', 'motoring', 'fishing', 'not under command'])
      expect(lookFor({ mode: 'night', state }, false)).toBe('night')
  })

  it('puts the display mode before the mode outside', () => {
    expect(lookFor({ displayMode: 'day', mode: 'night', state: 'sailing' }, true)).toBe('light')
    expect(lookFor({ displayMode: 'night', mode: 'day', state: 'sailing' }, false)).toBe('night')
  })

  it('passes over a value that is neither day nor night', () => {
    expect(lookFor({ displayMode: null, mode: 'night' }, false)).toBe('dark')
    expect(lookFor({ displayMode: { mode: 'day', backlight: 5 }, mode: 'night' }, true)).toBe('light')
    expect(lookFor({ mode: 'restricted visibility' }, true)).toBe('dark')
    expect(lookFor({ mode: 'restricted visibility' }, false)).toBe('light')
  })
})

describe('readConditions', () => {
  const delta = (path: string, value: unknown) => ({ updates: [{ values: [{ path, value }] }] })

  it('picks out the paths that decide the look', () => {
    let conditions = readConditions({}, delta('environment.mode', 'night'))
    conditions = readConditions(conditions, delta('navigation.state', 'sailing'))
    conditions = readConditions(conditions, delta('environment.displayMode', 'day'))
    expect(conditions).toEqual({ displayMode: 'day', mode: 'night', state: 'sailing' })
  })

  it('returns the same object when nothing changed', () => {
    const conditions = { mode: 'night' }
    expect(readConditions(conditions, delta('environment.mode', 'night'))).toBe(conditions)
    expect(readConditions(conditions, delta('navigation.speedOverGround', 3))).toBe(conditions)
  })
})
