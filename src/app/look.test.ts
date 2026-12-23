import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/look.json'
import { lookFor, readConditions, type Conditions } from './look'

describe('lookFor', () => {
  it.each(contract.lookFor)('$name', ({ conditions, devicePrefersDark, expected }) => {
    expect(lookFor(conditions, devicePrefersDark)).toBe(expected)
  })
})

describe('readConditions', () => {
  it.each(contract.readConditions)('$name', ({ start, deltas, expected }) => {
    expect(deltas.reduce<Conditions>(readConditions, start)).toEqual(expected)
  })

  it('returns the same object when nothing changed', () => {
    const conditions = { mode: 'night' }
    const delta = (path: string, value: unknown) => ({ updates: [{ values: [{ path, value }] }] })
    expect(readConditions(conditions, delta('environment.mode', 'night'))).toBe(conditions)
    expect(readConditions(conditions, delta('navigation.speedOverGround', 3))).toBe(conditions)
  })
})
