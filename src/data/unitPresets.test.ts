import { describe, expect, it } from 'vitest'
import { byFamiliarity, categoryName, presetId, readPresetFile, unitChoices } from './unitPresets'

describe('presetId', () => {
  it('makes an ID the server accepts from what people call it', () => {
    expect(presetId('Nautical (Metric) copy', [])).toBe('nautical-metric-copy')
    expect(presetId('Bjørn’s – feet!', [])).toBe('bj-rn-s-feet')
    expect(presetId('°°°', [])).toBe('preset')
  })

  it('stays clear of every ID in use, built-in or custom', () => {
    expect(presetId('Metric', ['metric'])).toBe('metric-2')
    expect(presetId('Metric', ['metric', 'metric-2'])).toBe('metric-3')
  })
})

describe('unitChoices', () => {
  const definitions = {
    m: {
      longName: 'meter',
      conversions: {
        foot: { symbol: 'foot', formula: 'value * 3.28084', inverseFormula: 'value / 3.28084' },
        'naut-mile': { symbol: 'nmi', formula: 'value / 1852', inverseFormula: 'value * 1852' }
      }
    },
    'm/s': {
      conversions: {
        'm/s': { symbol: 'm/s', longName: 'meters per second', formula: 'value', inverseFormula: 'value' },
        kn: { symbol: 'kn', longName: 'knots', formula: 'value * 1.94384', inverseFormula: 'value / 1.94384' }
      }
    }
  }

  it('offers the stored unit itself when no conversion names it', () => {
    expect(unitChoices('m', definitions)).toEqual([
      ['m', 'meter (m)'],
      ['foot', 'foot'],
      ['naut-mile', 'nmi']
    ])
  })

  it('doesn’t offer the stored unit twice', () => {
    expect(unitChoices('m/s', definitions)).toEqual([
      ['m/s', 'meters per second (m/s)'],
      ['kn', 'knots (kn)']
    ])
  })

  it('offers only the stored unit when the server doesn’t know it', () => {
    expect(unitChoices('furlongs', definitions)).toEqual([['furlongs', 'furlongs']])
  })
})

describe('categories', () => {
  it('names the server’s categories, and spells out others', () => {
    expect(categoryName('angularVelocity')).toBe('Rate of turn')
    expect(categoryName('fuelEconomy')).toBe('Fuel Economy')
  })

  it('puts the most familiar first', () => {
    expect(['volume', 'zebra', 'depth', 'apple', 'speed'].sort(byFamiliarity)).toEqual([
      'speed',
      'depth',
      'volume',
      'apple',
      'zebra'
    ])
  })
})

describe('readPresetFile', () => {
  const file = (text: string) => new File([text], 'preset.json', { type: 'application/json' })

  it('reads a preset', async () => {
    const preset = { version: '1.0.0', name: 'Mine', categories: { depth: { baseUnit: 'm', targetUnit: 'foot' } } }
    await expect(readPresetFile(file(JSON.stringify(preset)))).resolves.toEqual(preset)
  })

  it('refuses anything else', async () => {
    await expect(readPresetFile(file('not json'))).rejects.toThrow('isn’t a unit preset')
    await expect(readPresetFile(file('{"name":"No categories"}'))).rejects.toThrow('isn’t a unit preset')
  })
})
