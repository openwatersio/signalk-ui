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

it('gives a gauge the range of the instruments sold for it', () => {
  const degrees = (path: string) => (defaultMeta(path)!.displayScale!.upper! * 180) / Math.PI
  expect(degrees('design.keel.angle')).toBeCloseTo(55)
  expect(degrees('navigation.attitude.roll')).toBeCloseTo(45)
  expect(degrees('propulsion.main.drive.thrustAngle')).toBeCloseTo(50)
  expect(defaultMeta('environment.outside.pressure')?.displayScale).toEqual({ lower: 94_000, upper: 106_000 })
  // How many volts are usual depends on the boat.
  expect(defaultMeta('electrical.batteries.house.voltage')).toBeUndefined()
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

describe('decimals of volts, amps and watts', () => {
  const stock = (unit: string, more: object = {}) => ({
    units: unit,
    displayUnits: { targetUnit: unit, formula: 'value', symbol: unit, displayFormat: '0.00', override: {}, ...more }
  })
  const VOLTAGE = 'electrical.batteries.house.voltage'

  it('are one, one and none where they only follow the server’s own preset', () => {
    expect(formatValue(13.16, stock('V'), VOLTAGE)).toBe('13.2 V')
    expect(formatValue(-12.1, stock('A'), 'electrical.batteries.house.current')).toBe('-12.1 A')
    expect(formatValue(12, stock('W'), 'electrical.solar.port.panelPower')).toBe('12 W')
  })
  it('are for any value in those units, whatever its path', () => {
    expect(formatValue(13.16, stock('V'), 'a.plugin.made.this')).toBe('13.2 V')
  })
  it('are what is stored for the value', () => {
    expect(formatValue(13.16, stock('V', { override: { displayFormat: '0.00' } }), VOLTAGE)).toBe('13.16 V')
  })
  it('are what someone set in the unit preferences', () => {
    expect(formatValue(13.16, stock('V', { displayFormat: '0.000' }), VOLTAGE)).toBe('13.160 V')
    expect(formatValue(13.16, stock('V', { displayFormat: '0' }), VOLTAGE)).toBe('13 V')
  })
  it('are what a server says that can’t tell where they come from', () => {
    expect(formatValue(13.16, stock('V', { override: undefined }), VOLTAGE)).toBe('13.16 V')
  })
  it('are for those units only', () => {
    const kilowatts = { targetUnit: 'kW', formula: 'value / 1000', symbol: 'kW' }
    expect(formatValue(1234, stock('W', kilowatts), 'electrical.solar.port.panelPower')).toBe('1.23 kW')
    expect(formatValue(3.5, stock('Pa'), 'environment.outside.pressure')).toBe('3.50 Pa')
  })
  it('are the server’s for the unit it also calls watt', () => {
    const watt = { targetUnit: 'watt', formula: 'value * 1', symbol: 'watt', override: { targetUnit: 'watt' } }
    expect(formatValue(12.34, stock('W', watt), 'electrical.solar.port.panelPower')).toBe('12 watt')
  })
  // Automatic in the unit preferences, or a unit picked on one widget.
  it('are worked out from the number where none are set', () => {
    expect(formatValue(0.04, stock('A', { displayFormat: undefined }), 'electrical.solar.port.current')).toBe('0.04 A')
    expect(formatValue(4.3, stock('W', { displayFormat: undefined }), 'electrical.solar.port.panelPower')).toBe(
      '4.30 W'
    )
  })
  it('aren’t looked up for a unit with the name of something every object has', () => {
    const odd = stock('W', { targetUnit: 'constructor', symbol: 'c' })
    expect(formatValue(1.5, odd, 'electrical.solar.port.panelPower')).toBe('1.50 c')
  })
  it('leave metadata alone where they change nothing', () => {
    const meta = stock('V', { displayFormat: '0.000' })
    expect(withDefaults(VOLTAGE, meta)).toBe(meta)
  })
})
