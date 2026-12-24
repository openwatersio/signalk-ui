import { describe, expect, it } from 'vitest'
import { angleRange, isRelative, turnedInto, zeroOf } from './angles'

const rad = { units: 'rad' }
const degrees = (n: number) => (n * Math.PI) / 180

describe('isRelative', () => {
  it.each([
    'environment.wind.angleApparent',
    'environment.wind.angleTrueWater',
    'steering.rudderAngle',
    'steering.autopilot.target.windAngleTrueWater',
    'navigation.attitude.roll',
    'propulsion.port.drive.thrustAngle',
    'design.keel.angle'
  ])('knows %s', (path) => {
    expect(isRelative(path, rad)).toBe(true)
    // Whatever range someone gave it.
    expect(isRelative(path, { ...rad, displayScale: { lower: 0, upper: 6.28 } })).toBe(true)
  })

  it.each([
    'environment.wind.directionTrue',
    'navigation.headingMagnetic',
    'navigation.leewayAngle',
    'navigation.attitude.pitch',
    'navigation.magneticVariation'
  ])('leaves %s alone, even with a range either side of zero', (path) => {
    expect(isRelative(path, rad)).toBe(false)
    expect(isRelative(path, { ...rad, displayScale: { lower: -1, upper: 1 } })).toBe(false)
  })

  it('goes by the range of an angle it doesn’t know', () => {
    const boom = (range?: { lower: number; upper: number }) =>
      isRelative('sensors.boom.angle', { ...rad, displayScale: range })
    expect(boom()).toBe(false)
    expect(boom({ lower: 0, upper: 1.5 })).toBe(false)
    expect(boom({ lower: -1.5, upper: 1.5 })).toBe(true)
    expect(isRelative('sensors.boom.angle', rad, { lower: -1.5, upper: 1.5 })).toBe(true)
    expect(isRelative('sensors.gps.fromCenter', { units: 'm', displayScale: { lower: -2, upper: 2 } })).toBe(false)
  })
})

it('gives an angle without a range a full turn, and a rudder as far as it goes', () => {
  expect(angleRange('environment.wind.angleApparent', rad)).toEqual({ lower: -Math.PI, upper: Math.PI })
  expect(angleRange('navigation.headingTrue', rad)).toEqual({ lower: 0, upper: 2 * Math.PI })
  expect(angleRange('steering.rudderAngle', rad)!.upper).toBeCloseTo(degrees(35))
  expect(angleRange('environment.depth.belowKeel', { units: 'm' })).toBeUndefined()
  expect(zeroOf('steering.rudderAngle')).toBe('bottom')
  expect(zeroOf('environment.wind.angleApparent')).toBe('top')
})

it.each([
  [350, [-180, 180], -10],
  [-10, [0, 360], 350],
  [180, [-180, 180], 180],
  [360, [0, 360], 360],
  // Past the end of the range, it stays on the side it is on.
  [-40, [-35, 35], -40],
  [325, [-35, 35], -35]
])('turns %s° into %s', (angle, [lower, upper], expected) => {
  expect(turnedInto(degrees(angle), { lower: degrees(lower!), upper: degrees(upper!) })).toBeCloseTo(degrees(expected))
})
