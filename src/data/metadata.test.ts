import { describe, expect, it } from 'vitest'
import { defaultMeta, withDefaults } from './metadata'
import { formatValue, type Meta } from './model'

it('finds the defaults for a path, with a * for one part of it', () => {
  expect(defaultMeta('steering.rudderAngle')?.displayScale?.upper).toBeCloseTo((35 * Math.PI) / 180)
  expect(defaultMeta('propulsion.port.revolutions')?.displayScale).toEqual({ lower: 0, upper: 116.6667 })
  expect(defaultMeta('propulsion.port.drive.revolutions')).toBeUndefined()
  expect(defaultMeta('navigation.speedOverGround')).toBeUndefined()
})

it('lets Signal K win over a default, field by field', () => {
  const read = (displayScale: object) => withDefaults<Meta>('steering.rudderAngle', { units: 'rad', displayScale })
  expect(read({ lower: -0.8, upper: 0.8 })).toEqual({
    units: 'rad',
    displayScale: { lower: -0.8, upper: 0.8, zero: 'bottom' }
  })
  // The server sends an end nobody set as null.
  expect(read({ lower: null, upper: null })?.displayScale?.upper).toBeCloseTo(0.6109)
})

it('leaves metadata alone where there is no default', () => {
  const meta = { units: 'm/s' }
  expect(withDefaults('navigation.speedOverGround', meta)).toBe(meta)
  expect(withDefaults('navigation.speedOverGround', undefined)).toBeUndefined()
})

describe('decimals', () => {
  const read = (path: string, displayUnits: object, value = 3.7856) =>
    formatValue(
      value,
      {
        units: 'rad',
        displayUnits: { targetUnit: 'degree', formula: 'value * 57.29578', symbol: '°', ...displayUnits }
      },
      path
    )
  const HEADING = 'navigation.headingTrue'

  it('are none for a heading that only follows the server’s own preset', () => {
    expect(read(HEADING, { displayFormat: '0.0', override: {} })).toBe('217°')
    expect(read('navigation.magneticVariation', { displayFormat: '0.0', override: {} })).toBe('216.9°')
  })
  it('are what is stored for the value, whatever the default', () => {
    expect(read(HEADING, { displayFormat: '0.0', override: { displayFormat: '0.0' } })).toBe('216.9°')
    expect(read(HEADING, { displayFormat: '0.00', override: { displayFormat: '0.00' } })).toBe('216.90°')
    const wind = 'environment.wind.angleApparent'
    expect(read(wind, { displayFormat: '0.0', override: {} }, 0.5)).toBe('29° starboard')
    expect(read(wind, { displayFormat: '0.0', override: { displayFormat: '0.0' } }, 0.5)).toBe('28.6° starboard')
  })
  it('are what someone set in the unit preferences', () => {
    expect(read(HEADING, { displayFormat: '0.00', override: {} })).toBe('216.90°')
  })
  it('are what a server says that can’t tell where they come from', () => {
    expect(read(HEADING, { displayFormat: '0.0' })).toBe('216.9°')
  })
  it('are for degrees only', () => {
    const radians = { targetUnit: 'rad', formula: 'value', symbol: 'rad', displayFormat: '0.0' }
    expect(read(HEADING, { ...radians, override: { targetUnit: 'rad' } })).toBe('3.8 rad')
  })
})
