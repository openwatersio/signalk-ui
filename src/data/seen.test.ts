import { beforeEach, describe, expect, it } from 'vitest'
import { forget, remember, seenOf } from './seen'

const PATH = 'environment.wind.speedTrue'
const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** How many stretches of a graph going back this far, drawn in 120 of them, have something in them. */
const known = (from: number, span: number) =>
  seenOf(PATH, undefined, from, span / 120, 120).filter((each) => each.as('average') !== undefined).length

beforeEach(forget)

describe('what the page has seen', () => {
  it('is fine enough for five and fifteen minutes', () => {
    for (let at = 0; at < 15 * MINUTE; at += 2_500) remember(PATH, undefined, 8, at)
    expect(known(0, 5 * MINUTE)).toBe(120)
    expect(known(0, 15 * MINUTE)).toBe(120)
  })

  it('is kept in short stretches for an hour, and in longer ones for a week', () => {
    remember(PATH, undefined, 8, 0)
    remember(PATH, undefined, 8, HOUR)
    expect(known(0, 5 * MINUTE)).toBe(1)
    remember(PATH, undefined, 8, HOUR + MINUTE)
    expect(known(0, 5 * MINUTE)).toBe(0)
    expect(known(0, 8 * HOUR)).toBe(2)
    remember(PATH, undefined, 8, 7 * 24 * HOUR + MINUTE)
    expect(known(0, HOUR)).toBe(0)
  })
})
