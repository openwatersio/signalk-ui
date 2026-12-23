import { describe, expect, it } from 'vitest'
import { positiveSide } from './sides'

describe('positiveSide', () => {
  const read = (description: string) => positiveSide('sensors.boom.angle', { units: 'rad', description })

  it.each([
    ['Angle of a canting keel; negative to port.', 'starboard'],
    ['+ve is thrust to Starboard', 'starboard'],
    ['A number, negative values are on the port side', 'starboard'],
    ['-ve to starboard, +ve to port', 'port'],
    ['relative to Apparent wind +port -starboard', 'port'],
    ['Port is positive, starboard is negative', 'port'],
    ['Starboard positive, port negative', 'starboard'],
    ['Port is positive and starboard is negative', 'port'],
    ['Calibration change: positive to port', 'port']
  ])('reads "%s"', (description, side) => expect(read(description)).toBe(side))

  it.each([
    'Rudder drive position at the port stop.',
    'Positive to port, or positive to starboard on some boats',
    'Pitch, +ve is bow up',
    'Athwartships tilt (port-starboard)',
    '+ve is heading change to starboard',
    'A positive number. Fitted to starboard.',
    'Positive to port or starboard depending on configuration',
    'Positive to port and starboard',
    'Positive to port and/or starboard',
    'Positive clockwise from north with sensor to port',
    'Clockwise from north, positive to port',
    'positive '.repeat(10_000)
  ])('reads nothing in "%s"', (description) => expect(read(description)).toBeUndefined())

  it('leaves alone a value that isn’t an angle', () => {
    expect(positiveSide('sensors.gps.fromCenter', { units: 'm', description: 'positive to starboard' })).toBeUndefined()
  })

  it('goes by the path when the description doesn’t say, for the angles Signal K defines', () => {
    const silent = (path: string) => positiveSide(path, { units: 'rad' })
    for (const path of [
      'environment.wind.angleApparent',
      'environment.wind.angleTrueWater',
      'steering.rudderAngle',
      'navigation.attitude.roll',
      'propulsion.port.drive.thrustAngle',
      'design.keel.angle'
    ])
      expect(silent(path)).toBe('starboard')
    for (const path of [
      'sensors.wind.angleOffset',
      'sensors.rudder.angleLimit',
      'environment.wind.directionTrue',
      'steering.autopilot.target.windAngleTrue',
      'performance.targetAngle',
      'navigation.leewayAngle'
    ])
      expect(silent(path)).toBeUndefined()
  })

  it('has no side when the path and the description disagree', () => {
    for (const description of ['Calibration change: positive to port', 'Angle off the heading, positive to port'])
      expect(positiveSide('environment.wind.angleApparent', { units: 'rad', description })).toBeUndefined()
  })

  it('follows either description of an autopilot’s wind angle only where it matches what they report', () => {
    const read = (description: string) =>
      positiveSide('steering.autopilot.target.windAngleApparent', { units: 'rad', description })
    expect(read('Apparent wind angle the autopilot is set to hold, negative to port.')).toBe('starboard')
    expect(read('Target angle to steer, relative to Apparent wind +port -starboard')).toBeUndefined()
  })

  it('reads a description that isn’t text as none', () => {
    const meta = { units: 'rad', description: 42 as unknown as string }
    expect(positiveSide('environment.wind.angleApparent', meta)).toBe('starboard')
    expect(positiveSide('sensors.boom.angle', meta)).toBeUndefined()
  })
})
