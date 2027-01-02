import { describe, expect, it } from 'vitest'
import { between, type Scene } from './between'
import { axisOf, type Drawn } from './curve'

const STEP = 30_000
const points = (...values: [at: number, value: number][]): Drawn => [
  values.map(([at, value]) => ({ at, value, low: value, high: value }))
]
const scene = (lines: Drawn[], more: Partial<Scene> = {}): Scene => ({
  key: 'wind',
  from: 0,
  step: STEP,
  per: 1,
  isAngle: false,
  lines,
  axis: axisOf(lines),
  ...more
})
const drawn = ({ lines }: Scene) => lines[0]!.flat().map(({ at, value }) => [at, value])

describe('on the way from one reading to the next', () => {
  it('starts from what was drawn and ends at what is', () => {
    const last = scene([points([100, 1], [118, 2], [119, 4])])
    const next = scene([points([100, 1], [118, 2], [119, 8])])
    const at = between(last, next)!
    expect(drawn(at(0))).toEqual(drawn(last))
    expect(drawn(at(0.5)).at(-1)).toEqual([119, 6])
    expect(at(0.5).axis.upper).toBeCloseTo((last.axis.upper + next.axis.upper) / 2)
    expect(at(1)).toBe(next)
  })

  it('slides with the time, and keeps the newest at now', () => {
    const last = scene([points([100, 1], [118, 2], [119, 4])])
    const next = scene([points([99, 1], [117, 2], [118, 4], [119, 5])], { from: STEP })
    const at = between(last, next)!
    expect(drawn(at(0))).toEqual(drawn(last))
    expect(drawn(at(0.5))).toEqual([
      [99.5, 1],
      [117.5, 2],
      [118.5, 4],
      [119, 4.5]
    ])
  })

  it('goes the short way when an angle is counted from another turn', () => {
    const turn = 2 * Math.PI
    const last = scene([points([100, turn - 0.2], [119, turn - 0.1])], { isAngle: true })
    const next = scene([points([100, -0.2], [119, 0.1])], { isAngle: true })
    const half = between(last, next)!(0.5)
    expect(drawn(half)[0]![1]).toBeCloseTo(-0.2)
    expect(drawn(half)[1]![1]).toBeCloseTo(0)
  })

  it('keeps an axis that is the whole circle where it is when the newest crosses north', () => {
    const axis = { lower: 0, upper: 2 * Math.PI, ends: [0, 2 * Math.PI] as [number, number] }
    const last = scene([points([100, 3], [119, 6.2])], { isAngle: true, axis })
    const next = scene([[...points([100, 3]), ...points([119, 0.1])]], { isAngle: true, axis })
    const start = between(last, next)!(0)
    expect(start.axis).toEqual(axis)
    expect(drawn(start)).toEqual([
      [100, 3],
      [119, 0.1]
    ])
    // Counted on is another way to draw it, and isn't glided from.
    expect(between(scene(last.lines, { isAngle: true }), next)).toBeUndefined()
  })

  it('has no part without a point when one that stands alone hasn’t left now yet', () => {
    const last = scene([points([100, 1], [119, 4])])
    const next = scene([[...points([99, 1]), ...points([118, 4]), ...points([119, 5])]], { from: STEP })
    expect(between(last, next)!(0).lines[0]!.map((part) => part.length)).toEqual([1, 1])
  })

  it('is nothing when the next is no reading later', () => {
    const last = scene([points([100, 1], [119, 4])])
    const next = [points([100, 1], [119, 5])]
    expect(between(undefined, last)).toBeUndefined()
    expect(between(last, scene(next, { key: 'depth' }))).toBeUndefined()
    expect(between(last, scene(next, { from: 10 * STEP }))).toBeUndefined()
    // History that came from the server, and a value that is no longer heard.
    expect(between(last, scene([points([10, 1], [119, 5])]))).toBeUndefined()
    expect(between(last, scene([points([100, 1], [110, 4])]))).toBeUndefined()
    // The first history of a line that had none, which has no reading at now either.
    expect(between(scene([[]]), scene([points([10, 1], [110, 4])]))).toBeUndefined()
    expect(between(scene([last.lines[0]!, []]), scene([last.lines[0]!, points([10, 1], [110, 4])]))).toBeUndefined()
  })
})
