import { describe, expect, it } from 'vitest'
import { convert, formatDuration, formatNumber, numberParts, parseFormula } from './units'

describe('convert', () => {
  it('runs the formulas the server ships', () => {
    expect(convert(1, 'value * 1.94384')).toBeCloseTo(1.94384)
    expect(convert(300, '(value - 273.15) * 9/5 + 32')).toBeCloseTo(80.33)
    expect(convert(8, '(value / 0.836)^(2/3)')).toBeCloseTo(4.508, 2)
    expect(convert(100, '10 * log10(value)')).toBeCloseTo(20)
    expect(convert(2, '-value ^ 2')).toBe(-4)
  })

  it('refuses anything beyond arithmetic on the value', () => {
    expect(parseFormula('alert(1)')).toBeNull()
    expect(parseFormula('value.constructor')).toBeNull()
    expect(parseFormula('zeros(3).log')).toBeNull()
    expect(parseFormula('value * ')).toBeNull()
    expect(parseFormula(`value${' + 1'.repeat(100)}`)).toBeNull()
    expect(convert(1, 'window')).toBeUndefined()
  })
})

describe('formatNumber', () => {
  const knots = { formula: 'value * 1.94384', symbol: 'kn', displayFormat: '0.0' }
  it('shows the preferred units', () => {
    expect(formatNumber(3.2, knots, 'm/s')).toBe('6.2 kn')
    expect(formatNumber(0.5, { formula: 'value * 57.2958', symbol: '°', displayFormat: '0' })).toBe('29°')
  })

  it('falls back to SI units', () => {
    expect(formatNumber(3.123456789, undefined, 'm/s')).toBe('3.12346 m/s')
    expect(formatNumber(3, { formula: 'nope()', symbol: 'kn' }, 'm/s')).toBe('3 m/s')
  })

  it('formats durations', () => {
    expect(formatNumber(3725, { formula: 'formatDurationHMS(value)' })).toBe('01:02:05')
    expect(formatDuration(90061, 'DHMS')).toBe('1d 01:01:01')
    expect(formatDuration(65, 'Verbose')).toBe('1 min 5 s')
  })
})

describe('numberParts', () => {
  const knots = { formula: 'value * 1.94384', symbol: 'kn', displayFormat: '0.0' }

  it('gives the number and its unit apart', () => {
    expect(numberParts(3.2, knots, 'm/s')).toEqual({ text: '6.2', unit: 'kn' })
    expect(numberParts(3.123456789, undefined, 'm/s')).toEqual({ text: '3.12346', unit: 'm/s' })
  })

  it('uses the decimals asked for over the preference’s', () => {
    expect(numberParts(3.2, knots, 'm/s', 0).text).toBe('6')
    expect(numberParts(3.123456789, undefined, 'm/s', 1).text).toBe('3.1')
  })

  it('has no unit for a duration', () => {
    expect(numberParts(65, { formula: 'formatDurationMS(value)', symbol: 's' })).toEqual({ text: '01:05' })
  })
})
