import { describe, expect, it } from 'vitest'
import { close, HOVER_MS, NONE, RETURN_MS, track, type Arrivals, type Lists, type Waiting } from './arrivals'

const warn = (key: string, more?: Partial<Waiting>): Waiting => ({ key, urgency: 1, ...more })
const alarm = (key: string, more?: Partial<Waiting>): Waiting => ({ key, urgency: 2, isNewsAgain: true, ...more })

interface Step {
  lists: Lists
  at?: number
  opens?: number
  isInView?: boolean
}
const isStep = (step: Lists | Step): step is Step => 'lists' in step

/** Goes through one step after another, each on top of the last. */
function run(...steps: (Lists | Step)[]) {
  let arrivals: Arrivals = NONE
  for (const step of steps) {
    const { lists, at = 0, opens = 1, isInView } = isStep(step) ? step : ({ lists: step } as Step)
    arrivals = track(arrivals, lists, { now: at, opens, isInView })
    // It runs on every draw, so looking twice must change nothing.
    expect(track(arrivals, lists, { now: at, opens, isInView })).toBe(arrivals)
  }
  return [...arrivals.shown]
}

describe('what counts as new', () => {
  it('leaves out what was there when each list first loaded', () => {
    expect(run({ boat: undefined }, { boat: [alarm('a')] })).toEqual([])
    expect(run({ boat: [], updates: undefined }, { boat: [], updates: [warn('u')] })).toEqual([])
  })

  it('takes what joins after that', () => {
    expect(run({ boat: [alarm('a')] }, { boat: [alarm('a'), warn('b')] })).toEqual(['boat b'])
  })

  it('takes one that becomes more urgent, and not one that becomes less', () => {
    expect(run({ boat: [warn('a')] }, { boat: [alarm('a')] })).toEqual(['boat a'])
    expect(run({ boat: [alarm('a')] }, { boat: [warn('a')] })).toEqual([])
  })

  it('leaves out one that is quiet, until it gets worse', () => {
    const quiet = warn('a', { isQuiet: true })
    expect(run({ boat: [] }, { boat: [quiet] })).toEqual([])
    expect(run({ boat: [] }, { boat: [quiet] }, { boat: [alarm('a')] })).toEqual(['boat a'])
  })

  it('leaves out what arrives while the list is in view', () => {
    const lists = { boat: [alarm('a')] }
    expect(run({ boat: [] }, { lists, isInView: true }, { lists })).toEqual([])
    expect(run({ boat: [] }, lists, { lists, isInView: true }, { lists })).toEqual([])
  })

  it('leaves out one that the open page shows, there and afterwards', () => {
    const shown = { updates: [warn('u', { isInView: true })] }
    expect(run({ updates: [] }, shown, { updates: [warn('u')] })).toEqual([])
    expect(run({ updates: [] }, { updates: [warn('u')] }, shown, { updates: [warn('u')] })).toEqual([])
  })

  it('keeps a list that can’t be read for now as it was', () => {
    expect(run({ updates: [warn('u')] }, { updates: undefined }, { updates: [warn('u')] })).toEqual([])
  })
})

describe('one that ends and comes back', () => {
  const back = (item: Waiting, at: number) =>
    run({ boat: [] }, { boat: [item] }, { boat: [] }, { lists: { boat: [item] }, at })

  it('is news at once when it is an alarm', () => {
    expect(back(alarm('a'), 1)).toEqual(['boat a'])
  })

  it('is not news within a minute when it isn’t', () => {
    const quiet = (at: number) => run({ boat: [warn('a')] }, { boat: [] }, { lists: { boat: [warn('a')] }, at })
    expect(quiet(HOVER_MS - 1)).toEqual([])
    expect(quiet(HOVER_MS)).toEqual(['boat a'])
    expect(back(warn('a'), HOVER_MS - 1)).toEqual([])
  })
})

describe('after the connection was lost', () => {
  const lost = (at: number, ...then: Waiting[]) =>
    run({ boat: [alarm('a')] }, { lists: { boat: [] }, opens: 2 }, { lists: { boat: then }, opens: 2, at })

  it('leaves out what is only sent again', () => {
    expect(lost(1, alarm('a'))).toEqual([])
    expect(lost(RETURN_MS - 1, alarm('a'))).toEqual([])
    expect(lost(RETURN_MS, alarm('a'))).toEqual(['boat a'])
  })

  it('takes what was raised meanwhile', () => {
    expect(lost(1, alarm('a'), alarm('b'))).toEqual(['boat b'])
  })

  it('goes on showing one that nobody had dealt with', () => {
    expect(
      run(
        { boat: [] },
        { boat: [alarm('a')] },
        { lists: { boat: [] }, opens: 2 },
        { lists: { boat: [alarm('a')] }, opens: 2 }
      )
    ).toEqual(['boat a'])
  })

  it('starts over for someone who has just signed in', () => {
    expect(
      run(
        { boat: [] },
        { boat: undefined },
        { lists: { boat: undefined }, opens: 2 },
        { lists: { boat: [alarm('a')] }, opens: 2 }
      )
    ).toEqual([])
  })

  it('takes one that ends once it is back and is raised again', () => {
    const lists = { boat: [alarm('a')] }
    expect(
      run(
        lists,
        { lists: { boat: [] }, opens: 2 },
        { lists, opens: 2 },
        { lists: { boat: [] }, opens: 2 },
        { lists, opens: 2 }
      )
    ).toEqual(['boat a'])
  })
})

it('closes some and leaves the rest', () => {
  const first = track(NONE, { boat: [] }, { now: 0, opens: 1 })
  const lists = { boat: [alarm('a'), warn('b')] }
  const both = track(first, lists, { now: 0, opens: 1 })
  const one = close(both, ['boat a'])
  expect([...one.shown]).toEqual(['boat b'])
  expect(track(one, lists, { now: 1, opens: 1 })).toBe(one)
  expect(close(one, ['boat a'])).toBe(one)
})
