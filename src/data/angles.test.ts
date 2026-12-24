import { expect, it } from 'vitest'
import { hasSides, placeIn, withinTurn } from './angles'

const degrees = (n: number) => (n * Math.PI) / 180
const range = (lower: number, upper: number) => ({ lower: degrees(lower), upper: degrees(upper) })

it('gives an angle sides when its range runs either side of zero', () => {
  const read = (displayScale?: { lower?: number; upper?: number }, units = 'rad') => hasSides({ units, displayScale })
  expect(read({ lower: -1, upper: 1 })).toBe(true)
  expect(read({ lower: 0, upper: 6 })).toBe(false)
  expect(read({ lower: -1 })).toBe(false)
  expect(read()).toBe(false)
  expect(read({ lower: -60, upper: 60 }, 'A')).toBe(false)
})

it.each([
  [350, [-180, 180], true, -10],
  [-10, [0, 360], false, 350],
  [180, [-180, 180], true, 180],
  [360, [0, 360], false, 360],
  // Past the end, on its own side of the boat.
  [-40, [-35, 35], true, -35],
  [325, [-35, 35], true, -35],
  [-150, [-30, 120], true, -30],
  // Without sides, at the nearest end.
  [300, [90, 270], false, 270],
  [20, [90, 270], false, 90]
] as const)('places %s° in %s', (angle, [lower, upper], isSided, expected) => {
  expect(placeIn(degrees(angle), range(lower, upper), isSided)).toBeCloseTo(degrees(expected))
})

it('shows no more than a turn', () => {
  const { lower, upper } = withinTurn(range(-360, 360))
  expect([lower, upper]).toEqual([degrees(-360), 0])
  expect(withinTurn(range(-35, 35))).toEqual(range(-35, 35))
})
