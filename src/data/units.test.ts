import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/units.json'
import { convert, formatDuration, formatNumber, numberParts, type DisplayUnits } from './units'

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

describe('numberParts', () => {
  const knots = { formula: 'value * 1.94384', symbol: 'kn', displayFormat: '0.0' }

  it('gives the number and its unit apart', () => {
    expect(numberParts(3.2, knots, 'm/s')).toEqual({ text: '6.2', unit: 'kn' })
    expect(numberParts(3.123456789, undefined, 'm/s')).toEqual({ text: '3.12346', unit: 'm/s' })
  })

  it('reads a number whose format makes no sense', () => {
    const read = (displayFormat: unknown) =>
      formatNumber(2, { formula: 'value', symbol: 'm', displayFormat } as DisplayUnits)
    expect(read(1)).toBe('2.00 m')
    expect(read(`0.${'0'.repeat(101)}`)).toMatch(/^2\.0{100} m$/)
  })

  it('uses the decimals asked for over the preference’s', () => {
    expect(numberParts(3.2, knots, 'm/s', 0).text).toBe('6')
    expect(numberParts(3.123456789, undefined, 'm/s', 1).text).toBe('3.1')
  })

  it('has no unit for a duration', () => {
    expect(numberParts(65, { formula: 'formatDurationMS(value)', symbol: 's' })).toEqual({ text: '01:05' })
  })
})
