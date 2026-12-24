import { describe, expect, it } from 'vitest'
import { close, HOVER_MS, NONE, RETURN_MS, track, type Arrivals, type Lists, type Waiting } from './arrivals'

const warn = (key: string, more?: Partial<Waiting>): Waiting => ({ key, urgency: 1, ...more })
const alarm = (key: string, more?: Partial<Waiting>): Waiting => ({
  key,
  urgency: 2,
  isNewsAgain: true,
  stays: true,
  ...more
})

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
    expect(run({ boat: undefined }, { boat: [warn('a')] })).toEqual([])
    expect(run({ boat: [], updates: undefined }, { boat: [], updates: [warn('u')] })).toEqual([])
  })

  it('takes what joins after that', () => {
    expect(run({ boat: [warn('a')] }, { boat: [warn('a'), warn('b')] })).toEqual(['boat b'])
  })

  it('takes one that becomes more urgent, and not one that becomes less', () => {
    expect(run({ boat: [warn('a')] }, { boat: [alarm('a')] })).toEqual(['boat a'])
    expect(run({ boat: [warn('a')] }, { boat: [warn('a', { urgency: 0 })] })).toEqual([])
  })

  it('leaves out one that is quiet, until it gets worse', () => {
    const quiet = warn('a', { isQuiet: true })
    expect(run({ boat: [] }, { boat: [quiet] })).toEqual([])
    expect(run({ boat: [] }, { boat: [quiet] }, { boat: [alarm('a')] })).toEqual(['boat a'])
  })

  it('leaves out what arrives while the list is in view', () => {
    const lists = { boat: [warn('a')] }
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

  it('is news at once when it is an alarm, or an add-on that failed again', () => {
    expect(back(alarm('a'), 1)).toEqual(['boat a'])
    expect(back(warn('a', { isNewsAgain: true }), 1)).toEqual(['boat a'])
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
    run({ boat: [warn('a')] }, { lists: { boat: [] }, opens: 2 }, { lists: { boat: then }, opens: 2, at })

  it('leaves out what is only sent again', () => {
    expect(lost(1, warn('a'))).toEqual([])
    expect(lost(RETURN_MS - 1, warn('a'))).toEqual([])
    expect(lost(RETURN_MS, warn('a'))).toEqual(['boat a'])
  })

  it('leaves out what a restart gave another ID', () => {
    const as = (incident: string) => [warn('a', { incident })]
    const lists = { boat: as('2') }
    expect(run({ boat: as('1') }, { lists: { boat: [] }, opens: 2 }, { lists, opens: 2 })).toEqual([])
  })

  it('takes what was raised meanwhile', () => {
    expect(lost(1, warn('a'), alarm('b'))).toEqual(['boat b'])
  })

  it('goes on showing one that nobody had dealt with', () => {
    expect(
      run(
        { boat: [] },
        { boat: [warn('a')] },
        { lists: { boat: [] }, opens: 2 },
        { lists: { boat: [warn('a')] }, opens: 2 }
      )
    ).toEqual(['boat a'])
  })

  it('starts over for someone who has just signed in', () => {
    expect(
      run(
        { boat: [] },
        { boat: undefined },
        { lists: { boat: undefined }, opens: 2 },
        { lists: { boat: [warn('a')] }, opens: 2 }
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

describe('one that stays', () => {
  const lists = { boat: [alarm('a')] }
  const at = { now: 0, opens: 1 }
  const closed = close(track(NONE, lists, at), ['boat a'])
  const shown = (arrivals: Arrivals) => [...arrivals.shown]

  it('shows when the app opens, though it was there before', () => {
    expect(run({ boat: undefined }, lists)).toEqual(['boat a'])
  })

  it('comes back when Notifications is left, or a page that says the same', () => {
    expect(run(lists, { lists, isInView: true })).toEqual([])
    expect(run(lists, { lists, isInView: true }, lists)).toEqual(['boat a'])
    const inView = { boat: [alarm('a', { isInView: true })] }
    expect(run(lists, inView)).toEqual([])
    expect(run(lists, inView, lists)).toEqual(['boat a'])
  })

  it('stays closed through Notifications and a lost connection', () => {
    expect(shown(track(closed, lists, at))).toEqual([])
    expect(shown(track(track(closed, lists, { ...at, isInView: true }), lists, at))).toEqual([])
    const lost = track(closed, { boat: [] }, { now: 1, opens: 2 })
    expect(shown(track(lost, lists, { now: 2, opens: 2 }))).toEqual([])
  })

  it('comes back when it gets worse, each time, and not when it gets better', () => {
    const as = (urgency: number) => ({ boat: [alarm('a', { urgency })] })
    const better = track(closed, as(1), at)
    expect(shown(better)).toEqual([])
    expect(shown(track(better, as(2), at))).toEqual(['boat a'])
  })

  it('comes back when another took its place while the connection was away', () => {
    const as = (incident: string) => ({ boat: [alarm('a', { incident })] })
    const first = close(track(NONE, as('1'), at), ['boat a'])
    const lost = track(first, { boat: [] }, { now: 1, opens: 2 })
    expect(shown(track(lost, as('1'), { now: 2, opens: 2 }))).toEqual([])
    expect(shown(track(lost, as('2'), { now: 2, opens: 2 }))).toEqual(['boat a'])
  })

  it('counts as an alarm when it arrives or gets worse, not when it eases or is only sent again', () => {
    const as = (urgency: number) => ({ boat: [alarm('a', { urgency })] })
    let arrivals = track(NONE, { boat: [] }, at)
    const counts = [as(2), as(3), as(2), { boat: [alarm('a'), alarm('b', { urgency: -1 }), warn('c')] }].map(
      (lists) => {
        arrivals = track(arrivals, lists, at)
        return arrivals.alarms
      }
    )
    expect(counts).toEqual([1, 2, 2, 2])
    arrivals = track(arrivals, { boat: [] }, { now: 1, opens: 2 })
    expect(track(arrivals, as(2), { now: 2, opens: 2 }).alarms).toBe(2)
    expect(track(NONE, as(2), at).alarms).toBe(0)
  })

  it('comes back when it ends and is raised again', () => {
    expect(shown(track(track(closed, { boat: [] }, at), lists, at))).toEqual(['boat a'])
  })
})
