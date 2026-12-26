import { describe, expect, it } from 'vitest'
import { createMemoryRouter } from 'react-router'
import { namesIn } from '@/lib/address'
import { valueParts } from './model'
import {
  byFamiliarity,
  categoryName,
  importTarget,
  isNameTaken,
  preferredUnits,
  presetId,
  presetPath,
  readPresetFile,
  uniqueName,
  unitChoices
} from './unitPresets'

describe('presetId', () => {
  it('makes an ID the server accepts from what people call it', () => {
    expect(presetId('Nautical (Metric) copy', [])).toBe('nautical-metric-copy')
    expect(presetId('Bjørn’s – feet!', [])).toBe('bj-rn-s-feet')
    expect(presetId('Cafés Über', [])).toBe('cafes-uber')
    expect(presetId('°°°', [])).toBe('preset')
  })

  it('stays clear of every ID in use, built-in or custom', () => {
    expect(presetId('Metric', ['metric'])).toBe('metric-2')
    expect(presetId('Metric', ['metric', 'metric-2'])).toBe('metric-3')
  })

  it('treats an ID in use in other case as taken', () => {
    expect(presetId('Metric', ['METRIC'])).toBe('metric-2')
  })

  it('keeps IDs within 64 characters, whatever number they need', () => {
    const long = 'a'.repeat(300)
    expect(presetId(long, [])).toHaveLength(64)
    expect(presetId(`${'a'.repeat(62)} b`, ['a'.repeat(62) + '-b'])).not.toMatch(/--/)
    const taken = [presetId(long, [])]
    for (let n = 2; n <= 1000; n++) taken.push(presetId(long, taken))
    expect(taken.at(-1)).toMatch(/-1000$/)
    expect(taken.every((id) => id.length <= 64)).toBe(true)
    expect(new Set(taken).size).toBe(taken.length)
  })
})

describe('uniqueName', () => {
  it('numbers a name another preset has', () => {
    expect(uniqueName('Mine', [])).toBe('Mine')
    expect(uniqueName('Mine', ['Mine', 'Mine 2'])).toBe('Mine 3')
  })
})

describe('importTarget', () => {
  const list = {
    builtIn: [
      { name: 'metric', displayName: 'Metric System' },
      { name: 'nautical-metric', displayName: 'Nautical (Metric)' }
    ],
    custom: [
      { name: 'feet', displayName: 'Feet' },
      { name: 'Boat_Feet', displayName: 'Boat feet' }
    ]
  }
  const preset = { name: 'Feet', categories: { depth: { baseUnit: 'm', targetUnit: 'foot' } } }

  it('gives a file whose name isn’t an ID one of its own, not a preset’s', () => {
    expect(importTarget('feet!.json', preset, list)).toMatchObject({ id: 'feet-2', replaces: false })
  })

  it('replaces the custom preset the file is named after', () => {
    expect(importTarget('feet.json', preset, list)).toEqual({
      id: 'feet',
      replaces: true,
      preset: { ...preset, version: '1.0.0' }
    })
  })

  it('gives a built-in preset’s file an ID and name of its own', () => {
    const target = importTarget('nautical-metric.json', { ...preset, name: 'Nautical (Metric)' }, list)
    expect(target).toMatchObject({ id: 'nautical-metric-2', replaces: false })
    expect(target.preset.name).toBe('Nautical (Metric) 2')
  })

  it('replaces a custom preset whatever the case of its file’s name', () => {
    expect(importTarget('Feet.JSON', preset, list)).toMatchObject({ id: 'feet', replaces: true })
    expect(importTarget('boat_feet.json', preset, list)).toMatchObject({ id: 'Boat_Feet', replaces: true })
  })

  it('keeps an ID exported from a preset the server named', () => {
    expect(importTarget('Boat_Feet.json', preset, list)).toMatchObject({ id: 'Boat_Feet', replaces: true })
    expect(importTarget('My_Units.json', { ...preset, name: 'Mine' }, list)).toMatchObject({
      id: 'My_Units',
      replaces: false
    })
  })

  it('makes any other file name into an ID the server accepts', () => {
    expect(importTarget('My units!.json', { ...preset, name: 'Mine' }, list)).toMatchObject({
      id: 'my-units',
      replaces: false
    })
  })

  it('prefers the custom preset whose ID matches exactly', () => {
    const both = { custom: [{ name: 'Feet' }, { name: 'feet' }] }
    expect(importTarget('feet.json', preset, both)).toMatchObject({ id: 'feet', replaces: true })
  })

  it('trims the name, so it can’t look like another preset’s', () => {
    expect(importTarget('new.json', { ...preset, name: 'Feet ' }, list).preset.name).toBe('Feet 2')
  })

  it('never takes a built-in preset’s ID, whatever the case', () => {
    expect(importTarget('Metric.json', { ...preset, name: 'Mine' }, list)).toMatchObject({
      id: 'metric-2',
      replaces: false
    })
  })
})

describe('isNameTaken', () => {
  const list = {
    builtIn: [{ name: 'metric', displayName: 'Metric System' }],
    custom: [{ name: 'a', displayName: 'A' }]
  }

  it('tells a name another preset has from the preset’s own', () => {
    expect(isNameTaken('Metric System', 'a', list)).toBe(true)
    expect(isNameTaken('A ', 'a', list)).toBe(false)
    expect(isNameTaken('B', 'a', list)).toBe(false)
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

  it('keeps a chosen unit the server doesn’t define', () => {
    expect(unitChoices('m/s', definitions, 'beaufort-ish')).toContainEqual(['beaufort-ish', 'beaufort-ish'])
    expect(unitChoices('furlongs', definitions, 'fathom')).toEqual([
      ['furlongs', 'furlongs'],
      ['fathom', 'fathom']
    ])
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
    for (const text of [
      '{"name":"No categories"}',
      '{"name":"Empty","categories":{}}',
      '{"name":"List","categories":[]}',
      '{"name":"Null","categories":{"depth":null}}',
      '{"name":"Half","categories":{"depth":{"baseUnit":"m"}}}',
      '{"name":" ","categories":{"depth":{"baseUnit":"m","targetUnit":"foot"}}}'
    ])
      await expect(readPresetFile(file(text)), text).rejects.toThrow('isn’t a unit preset')
  })
})

describe('a part of a value', () => {
  const baseUnits = { speed: 'm/s', distance: 'm', depth: 'm', angle: 'rad' }
  const preset = {
    speed: { targetUnit: 'kn', displayFormat: '0.0' },
    distance: { targetUnit: 'nmi', displayFormat: '0.00' },
    depth: { targetUnit: 'ft', displayFormat: '0' },
    angle: { targetUnit: 'degree', displayFormat: '0.0' }
  }
  const conversion = (formula: string, symbol: string) => ({ formula, inverseFormula: 'value', symbol })
  const definitions = {
    'm/s': { conversions: { kn: conversion('value * 1.943844', 'kn') } },
    m: { conversions: { nmi: conversion('value / 1852', 'nmi'), ft: conversion('value * 3.28084', 'ft') } },
    rad: { conversions: { degree: conversion('value * 57.29578', '°') } }
  }
  const read = (value: object, units: Record<string, string>, path: string) =>
    valueParts(
      value,
      { properties: Object.fromEntries(Object.entries(units).map(([key, unit]) => [key, { units: unit }])) },
      path,
      (unit) => preferredUnits(unit, preset, baseUnits, definitions)
    ).map(({ name, text, side }) => [name, text, side].filter(Boolean).join(' '))

  it('is shown in the unit someone prefers for its kind', () => {
    expect(read({ drift: 1.5433, setTrue: 1.0472 }, { drift: 'm/s', setTrue: 'rad' }, 'environment.current')).toEqual([
      'Drift 3.0 kn',
      'Set true 60°'
    ])
    expect(read({ drift: -0.001 }, { drift: 'm/s' }, 'environment.current')).toEqual(['Drift 0.0 kn'])
    expect(read({ range: 3704 }, { range: 'm' }, 'a.b')).toEqual(['Range 2.00 nmi'])
    expect(read({ roll: -0.2094, pitch: -0.035 }, { roll: 'rad', pitch: 'rad' }, 'navigation.attitude')).toEqual([
      'Roll 12° port',
      'Pitch -2°'
    ])
  })

  it('keeps the sign of a duration under a day', () => {
    const displayUnits = { formula: 'formatDurationDHMS(value)' }
    const text = (seconds: number) =>
      valueParts({ left: seconds }, { properties: { left: { units: 's', displayUnits } } }, 'a.b')[0]!.text
    expect(text(-3600)).toBe('-0d 01:00:00')
    expect(text(-0.4)).toBe('0d 00:00:00')
  })

  it('keeps the stored unit where nothing says another', () => {
    expect(read({ level: 1.5 }, { level: 'lx' }, 'a.b')).toEqual(['Level 1.5 lx'])
    expect(preferredUnits('m', preset, baseUnits, definitions, { m: 'depth' })).toMatchObject({ symbol: 'ft' })
    expect(preferredUnits('m/s', { speed: { targetUnit: 'm/s' } }, baseUnits)).toMatchObject({ symbol: 'm/s' })
    expect(preferredUnits('m/s', { speed: { targetUnit: 'gone' } }, baseUnits, definitions)).toBeUndefined()
  })
})

describe('presetPath', () => {
  it.each(['nautical-metric', 'my boat', 'my boat/50%', 'a%2Fb', 'é?#&'])('leads back to the preset %s', async (id) => {
    const router = createMemoryRouter([{ path: 'other' }, { path: 'settings/units/:id' }], {
      initialEntries: ['/other']
    })
    await router.navigate(presetPath(id))
    const { location, matches } = router.state
    expect(namesIn(location.pathname, matches.at(-1)!.params)).toEqual({ id })
  })
})
