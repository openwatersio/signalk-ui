import { describe, expect, it } from 'vitest'
import { axisOf, bandOf, pathOf, pointsOf, shapeOf, type Series } from './curve'

const STEP = 30_000
const degrees = (value: number) => (value * Math.PI) / 180
const inDegrees = (value: number) => Math.round((value * 180) / Math.PI)
const values = (parts: ReturnType<typeof pointsOf>) => parts.map((part) => part.map(({ value }) => value))
const angles = (past: Series, isSided = true) =>
  shapeOf([{ average: past }], { from: 0, step: STEP, per: 1, isAngle: true, isSided })

describe('the points of a line', () => {
  it('puts stretches together by the time they are at, so a line keeps its shape as it moves along', () => {
    const past = [1, 3, 5, 7, 9, 11, 13]
    expect(values(pointsOf({ average: past }, 0, STEP, 2))).toEqual([[2, 6, 10, 13]])
    // A stretch later, the pairs are the same ones.
    expect(values(pointsOf({ average: past.slice(1) }, STEP, STEP, 2))).toEqual([[3, 6, 10, 13]])
  })

  it('has the least and the most of the stretches it is made of, which hold its own number', () => {
    const [[point]] = pointsOf({ average: [4, 6], min: [1, 5], max: [undefined, 9] }, 0, STEP, 2) as [[object]]
    expect(point).toMatchObject({ low: 1, high: 9 })
  })

  it('ends at the newest number', () => {
    const newest = pointsOf({ average: [1, 2, 3, 40] }, 0, STEP, 4)
      .at(-1)!
      .at(-1)!
    expect(newest).toMatchObject({ at: 3, value: 40 })
  })

  it('crosses a short time with nothing known, and not a long one', () => {
    const none = (count: number): Series => Array.from({ length: count })
    // One reading, a gap, and another at the newest end of a graph's 120 stretches.
    const across = (gap: number, step: number) =>
      values(pointsOf({ average: [...none(118 - gap), 1, ...none(gap), 2] }, 0, step, 1)).length
    expect([across(10, STEP), across(11, STEP)]).toEqual([1, 2])
    // A stretch of a day's graph is longer than that, and only one that is no wider than a point is crossed.
    expect([across(1, 720_000), across(2, 720_000)]).toEqual([1, 2])
    // Of five minutes it is a quarter, so a sensor that reports every minute still has a line.
    expect([across(30, 2_500), across(31, 2_500)]).toEqual([1, 2])
  })
})

describe('an angle', () => {
  it('goes through astern without a jump, with port on the left', () => {
    const { lines, axis } = angles([150, 170, -170, -150].map(degrees))
    expect(lines).toHaveLength(1)
    expect(lines[0]!.map((part) => part.map(({ value }) => inDegrees(value)))).toEqual([[150, 170, 190, 210]])
    expect(inDegrees(axis.middle!)).toBe(180)
    expect(axis.isTurned).toBe(true)
    expect(axis.ends.map(inDegrees)).toEqual([150, 210])
  })

  it('goes through ahead with the bow in the middle', () => {
    const { axis } = angles([-20, 10, 40].map(degrees))
    expect(axis).toMatchObject({ middle: 0, isTurned: false })
    expect(axis.ends.map(inDegrees)).toEqual([-40, 40])
  })

  it('has no middle while it stays on one side', () => {
    expect(angles([30, 60].map(degrees)).axis.middle).toBeUndefined()
  })

  it('goes through north without a jump', () => {
    const { lines } = angles([350, 10].map(degrees), false)
    expect(lines[0]![0]!.map(({ value }) => inDegrees(value))).toEqual([350, 370])
  })

  it('has the whole circle once it has been around by more than a turn, and breaks where the numbers start again', () => {
    const { lines, axis } = angles([0, 100, 200, 300, 400].map(degrees))
    expect(axis.ends.map(inDegrees)).toEqual([-180, 180])
    expect(lines[0]!.map((part) => part.map(({ value }) => inDegrees(value)))).toEqual([
      [0, 100],
      [-160, -60, 40]
    ])
  })

  it('has no range for a stretch whose least and most are on both sides of where the numbers start again', () => {
    const { lines } = shapeOf([{ average: [degrees(179)], min: [degrees(-179)], max: [degrees(178)] }], {
      from: 0,
      step: STEP,
      per: 1,
      isAngle: true,
      isSided: true
    })
    const [point] = lines[0]![0]!
    expect(point!.low).toBe(point!.value)
    expect(point!.high).toBe(point!.value)
  })

  it('counts a further line from the same turn as the first', () => {
    const { lines } = shapeOf([{ average: [170, -170].map(degrees) }, { average: [-175, -160].map(degrees) }], {
      from: 0,
      step: STEP,
      per: 1,
      isAngle: true,
      isSided: true
    })
    expect(lines[1]![0]!.map(({ value }) => inDegrees(value))).toEqual([185, 200])
  })
})

describe('the curve', () => {
  const place = (at: number, value: number) => [at, value] as const
  const numbers = (path: string) => path.match(/-?[\d.]+/g)!.map(Number)

  it('never goes past the readings it joins', () => {
    const drawn = pointsOf({ average: [0, 10, 10, 2, 9, 0] }, 0, STEP, 1)
    const heights = numbers(pathOf(drawn, place)).filter((_, index) => index % 2)
    expect(Math.max(...heights)).toBe(10)
    expect(Math.min(...heights)).toBe(0)
  })

  it('has a dot for a point alone, and no range around it', () => {
    const drawn = pointsOf({ average: [5] }, 0, STEP, 1)
    expect(pathOf(drawn, place)).toBe('M0.0 5.0h0.01')
    expect(bandOf(drawn, place)).toBe('')
  })

  it('closes the range from the most back along the least', () => {
    const drawn = pointsOf({ average: [5, 5], min: [1, 2], max: [8, 9] }, 0, STEP, 1)
    const path = bandOf(drawn, place)
    expect(path.startsWith('M0.0 8.0C')).toBe(true)
    expect(path).toContain('L1.0 2.0C')
    expect(path.endsWith('0.0 1.0Z')).toBe(true)
  })

  it('has an axis when nothing is known, and room around a line that never moves', () => {
    expect(axisOf([[]])).toMatchObject({ lower: 0, upper: 1 })
    const { lower, upper } = axisOf([pointsOf({ average: [5, 5] }, 0, STEP, 1)])
    expect(lower).toBeLessThan(5)
    expect(upper).toBeGreaterThan(5)
  })
})
