import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/units.json'
import { convert, formatDuration, formatNumber } from './units'

describe('convert', () => {
  it.each(contract.convert)('$name', ({ value, formula, expected, within = 0 }) => {
    const converted = convert(value, formula)
    if (expected === null) expect(converted).toBeUndefined()
    else expect(Math.abs(converted! - expected)).toBeLessThanOrEqual(within)
  })
})

describe('formatNumber', () => {
  it.each(contract.format)('$name', ({ value, displayUnits, units, expected }) => {
    expect(formatNumber(value, displayUnits, units)).toBe(expected)
  })
})

describe('formatDuration', () => {
  it.each(contract.duration)('$name', ({ seconds, style, expected }) => {
    expect(formatDuration(seconds, style) ?? null).toBe(expected)
  })
})
