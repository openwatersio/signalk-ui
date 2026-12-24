import { expect, it } from 'vitest'
import { defaultMeta, withDefaults } from './metadata'
import type { Meta } from './model'

it('finds the defaults for a path, with a * for one part of it', () => {
  expect(defaultMeta('steering.rudderAngle')?.displayScale?.upper).toBeCloseTo((35 * Math.PI) / 180)
  expect(defaultMeta('propulsion.port.revolutions')?.displayScale).toEqual({ lower: 0, upper: 116.6667 })
  expect(defaultMeta('propulsion.port.drive.revolutions')).toBeUndefined()
  expect(defaultMeta('navigation.headingTrue')).toBeUndefined()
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
  const meta = { units: 'rad' }
  expect(withDefaults('navigation.headingTrue', meta)).toBe(meta)
  expect(withDefaults('navigation.headingTrue', undefined)).toBeUndefined()
})
