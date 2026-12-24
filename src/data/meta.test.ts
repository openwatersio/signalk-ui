import { describe, expect, it } from 'vitest'
import { changesBetween, problemWith, startingMethods, toForm, type Conversion } from './meta'
import type { Meta } from './model'

/** Metres stored, feet shown. */
const feet: Conversion = { toShown: (m) => m * 3.28084, toStored: (ft) => ft / 3.28084 }
const preference = { category: 'depth', targetUnit: 'm', displayFormat: '0.0' }

describe('value settings', () => {
  it('shows alarm limits and the gauge range in the units the value is shown in', () => {
    const form = toForm(
      { zones: [{ upper: 3, state: 'alarm', message: 'Shallow' }], displayScale: { lower: 0, upper: 30 } },
      feet
    )
    expect(form.zones).toMatchObject([{ lower: '', upper: '9.84252', level: 'alarm', message: 'Shallow', delay: '' }])
    expect([form.scaleLower, form.scaleUpper]).toEqual(['0', '98.4252'])
  })

  it('keeps what the form doesn’t show of a gauge’s range, and the end nobody changed', () => {
    const displayScale = { lower: -0.5, upper: 0.5, type: 'linear', zero: 'top' as const, theirs: 1 }
    const degrees: Conversion = { toShown: (v) => (v * 180) / Math.PI, toStored: (v) => (v * Math.PI) / 180 }
    const before = toForm({ displayScale }, degrees)
    expect(changesBetween(before, { ...before, scaleUpper: '40' }, degrees)).toEqual({
      displayScale: { ...displayScale, upper: (40 * Math.PI) / 180 }
    })
    const cleared = { ...before, scaleLower: '', scaleUpper: '', scaleType: '' }
    expect(changesBetween(before, cleared, degrees)).toEqual({ displayScale: undefined })
    const power = toForm({ displayScale: { lower: 0, upper: 1, type: 'power', power: 2 } })
    expect(changesBetween(power, { ...power, scaleType: 'linear' }).displayScale).toEqual({
      lower: 0,
      upper: 1,
      type: 'linear'
    })
  })

  it('keeps a limit nobody changed as it is stored, when another is changed, added or removed', () => {
    const kept = { lower: 1 / 3, upper: 2 / 3, state: 'normal', message: 'Good', theirs: 1 }
    const other = { lower: 1, state: 'warn', message: 'High', delay: 5 }
    const before = toForm({ zones: [other, kept] }, feet)
    const zonesOf = (zones: typeof before.zones) =>
      changesBetween(before, { ...before, zones }, feet).zones as Record<string, unknown>[]
    const [first, second] = before.zones
    expect(zonesOf([{ ...first!, message: 'Too high' }, second!])).toEqual([{ ...other, message: 'Too high' }, kept])
    expect(zonesOf([second!])).toEqual([kept])
    const added = { lower: '', upper: '', level: 'alarm' as const, message: '', delay: '' }
    expect(zonesOf([first!, second!, added])).toEqual([other, kept, { state: 'alarm', message: '' }])
    // These two read the same in the form.
    const [normal, nominal] = ['normal', 'nominal'].map((state) => ({ lower: 1, state }))
    const alike = toForm({ zones: [normal!, nominal!] })
    expect(changesBetween(alike, { ...alike, zones: [alike.zones[1]!] }).zones).toEqual([nominal])
    expect(zonesOf([first!, { ...second!, upper: '3' }])[1]).toEqual({ ...kept, upper: 3 / 3.28084 })
  })

  it('saves only what changed', () => {
    const before = toForm({ description: 'Depth below transducer', displayName: 'Depth' })
    expect(changesBetween(before, { ...before, displayName: 'Depth under the keel' })).toEqual({
      displayName: 'Depth under the keel'
    })
    expect(changesBetween(before, before)).toEqual({})
  })

  it('takes a cleared field back to the default', () => {
    const before = toForm({ shortName: 'DBT' })
    expect(changesBetween(before, { ...before, shortName: ' ' })).toEqual({ shortName: undefined })
  })

  it('stores alarm limits in the units Signal K keeps', () => {
    const before = toForm({}, feet)
    const after = { ...before, zones: [{ lower: '', upper: '10', level: 'alarm' as const, message: '', delay: '5' }] }
    const { zones } = changesBetween(before, after, feet) as { zones: { upper: number; delay: number }[] }
    expect(zones[0]!.upper).toBeCloseTo(3.048)
    expect(zones[0]!.delay).toBe(5)
    expect(changesBetween(after, { ...after, zones: [] }, feet)).toEqual({ zones: undefined })
  })

  it('tells an override of the units from the server’s preference', () => {
    expect(toForm({ displayUnits: { targetUnit: 'm', displayFormat: '0.0' } }, undefined, preference)).toMatchObject({
      shownIn: '',
      decimals: ''
    })
    const before = toForm({ displayUnits: { targetUnit: 'ft', displayFormat: '0' } }, undefined, preference)
    expect(before).toMatchObject({ shownIn: 'ft', decimals: '0' })
    expect(changesBetween(before, { ...before, decimals: '2' }, undefined, preference)).toEqual({
      displayUnits: { category: 'depth', targetUnit: 'ft', displayFormat: '0.00' }
    })
    expect(changesBetween(before, { ...before, shownIn: '', decimals: '' }, undefined, preference)).toEqual({
      displayUnits: undefined
    })
  })

  it('keeps the unit and the decimals stored for a value apart, even when they match the preference', () => {
    const read = (override: object) =>
      toForm({ displayUnits: { targetUnit: 'm', displayFormat: '0.0', override } }, undefined, preference)
    const save = (before: ReturnType<typeof read>, more: object) =>
      changesBetween(before, { ...before, ...more }, undefined, preference).displayUnits
    expect(read({})).toMatchObject({ shownIn: '', decimals: '' })
    expect(read({ displayFormat: '0.0' })).toMatchObject({ shownIn: '', decimals: '1' })
    expect(save(read({}), { decimals: '1' })).toEqual({ category: 'depth', displayFormat: '0.0' })
    const both = read({ targetUnit: 'm', displayFormat: '0.0' })
    expect(both).toMatchObject({ shownIn: 'm', decimals: '1' })
    expect(save(both, { decimals: '' })).toEqual({ category: 'depth', targetUnit: 'm' })
  })

  it('keeps a conversion stored for the value when only its decimals change', () => {
    const custom = {
      category: 'custom',
      targetUnit: 'fm-x',
      formula: 'value / 1.8288',
      inverseFormula: 'value * 1.8288',
      symbol: 'fm'
    }
    const displayUnits = { ...custom, displayFormat: '0.0', override: { targetUnit: 'fm-x', displayFormat: '0.0' } }
    const own = { category: 'custom', custom: displayUnits }
    const before = toForm({ displayUnits }, undefined, own)
    expect(changesBetween(before, { ...before, decimals: '2' }, undefined, own).displayUnits).toEqual({
      ...custom,
      displayFormat: '0.00'
    })
  })

  it('opens for a value whose format makes no sense', () => {
    const displayUnits = { targetUnit: 'm', displayFormat: 1 } as unknown as Meta['displayUnits']
    expect(toForm({ displayUnits }).decimals).toBe('')
  })

  it('sets how each level alerts', () => {
    const before = toForm({ alarmMethod: ['sound'] })
    expect(before.methods.alarm).toEqual({ sound: true, visual: false })
    const after = { ...before, methods: { ...before.methods, alarm: { sound: true, visual: true } } }
    expect(changesBetween(before, after)).toEqual({ alarmMethod: ['sound', 'visual'] })
  })

  it('shows a level nobody has set as the server treats it, on screen only', () => {
    expect(toForm({}).methods.warn).toEqual({ sound: false, visual: true })
    expect(toForm({ warnMethod: null } as unknown as Meta).methods.warn).toEqual({ sound: false, visual: false })
  })

  it('starts a level with sound and on screen, unless something already says how it alerts', () => {
    const both = { sound: true, visual: true }
    const onScreen = { sound: false, visual: true }
    expect(startingMethods('emergency')).toEqual(both)
    expect(startingMethods('emergency', { zones: [{ upper: 1, state: 'warn' }] })).toEqual(both)
    // Another limit at this level is without sound today, and would get it too.
    expect(startingMethods('warn', { zones: [{ upper: 1, state: 'warn' }] })).toEqual(onScreen)
    expect(startingMethods('warn', { warnMethod: ['visual'] })).toEqual(onScreen)
    // Its level isn't known, so it is shown as an alert, and opening it changes nothing.
    expect(startingMethods('alert', { zones: [{ upper: 1, state: 'odd' }] })).toEqual(onScreen)
    expect(startingMethods('alert', { zones: [{ upper: 1, state: 'normal' }] })).toEqual(both)
    expect(startingMethods('nominal')).toEqual(onScreen)
  })

  it('keeps a healthy range healthy, whichever name Signal K has for it', () => {
    expect(toForm({ zones: [{ lower: 2, state: 'normal' }] }).zones[0]).toMatchObject({ level: 'nominal' })
  })

  it('turns sound on before the limits change, and off after', () => {
    const before = toForm({})
    const zones = [{ lower: '', upper: '3', level: 'alarm' as const, message: '', delay: '' }]
    const methods = { ...before.methods, alarm: { sound: true, visual: true } }
    const loud = { ...before, zones, methods }
    expect(Object.keys(changesBetween(before, loud))).toEqual(['alarmMethod', 'zones'])
    const quiet = { ...before, zones: [{ ...zones[0]!, upper: '2' }] }
    expect(Object.keys(changesBetween(loud, quiet))).toEqual(['zones', 'alarmMethod'])
  })

  it('sets how it updates and when it times out', () => {
    const before = toForm({})
    expect(changesBetween(before, { ...before, updates: 'event' })).toEqual({ updateContract: 'event' })
    expect(changesBetween(before, { ...before, timeout: 'never' })).toEqual({ timeout: 0 })
    expect(changesBetween(before, { ...before, timeout: 'seconds', timeoutSeconds: '120' })).toEqual({ timeout: 120 })
    expect(toForm({ timeout: 'auto' }).timeout).toBe('auto')
    expect(toForm({ timeout: 0 }).timeout).toBe('never')
  })

  it('says what stops it from saving', () => {
    const form = toForm({})
    const zone = { lower: '', upper: '', level: 'alarm' as const, message: '', delay: '' }
    expect(problemWith(form)).toBeUndefined()
    expect(problemWith({ ...form, zones: [{ ...zone, lower: '5', upper: '2' }] })).toMatch(/starts above/)
    expect(problemWith({ ...form, zones: [{ ...zone, upper: 'deep' }] })).toMatch(/numbers/)
    expect(problemWith({ ...form, timeout: 'seconds', timeoutSeconds: '0' })).toMatch(/more than 0/)
  })
})
