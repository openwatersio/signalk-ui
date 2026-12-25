import { describe, expect, it } from 'vitest'
import { keepTime, UNSTARTED, type Clock } from './ladder'
import type { UrgentLevel } from './model'
import { hear, snoozeOf, stillSnoozed, type Heard, type Snooze, type Snoozes } from './sound'

const START = Date.parse('2026-01-01T00:00:00Z')

interface Given {
  key?: string
  level: UrgentLevel
  hasSound?: boolean
  isSilenced?: boolean
  isAcknowledged?: boolean
}

const one = ({ key = 'a', level, hasSound = true, isSilenced = false, isAcknowledged = false }: Given) => ({
  key,
  level,
  hasSound,
  isSilenced,
  isAcknowledged
})

/** What a page hears as `at` seconds go by. */
function page(wasOpen = true) {
  let heard: Heard | undefined = wasOpen ? new Map() : undefined
  let clock = UNSTARTED
  return (at: number, given: Given[], snoozes: Snoozes = new Map()) => {
    const now = START + at * 1000
    const listed = given.map(one)
    clock = keepTime(clock, listed, { now, opens: 1, boatAhead: 0 })
    const hearing = hear(heard, listed, clock, snoozes, now)
    heard = hearing.heard
    return hearing
  }
}

it('chimes once for an alert, and for a warning', () => {
  const listen = page()
  expect(listen(0, [{ level: 'alert' }]).chime?.chime).toBe('alert')
  expect(listen(1, [{ level: 'alert' }]).chime).toBeUndefined()
  expect(listen(2, [{ level: 'warn' }]).chime?.chime).toBe('warning')
  expect(listen(3, [{ level: 'warn' }]).chime).toBeUndefined()
  expect(listen(4, [{ level: 'alert' }]).chime).toBeUndefined()
})

it('says nothing about what was there when the page opened, until it asks', () => {
  const opened = page(false)
  expect(opened(0, [{ level: 'warn' }]).chime).toBeUndefined()
  expect(opened(59, [{ level: 'warn' }]).chime).toBeUndefined()
  expect(opened(60, [{ level: 'warn' }]).chime?.chime).toBe('warning')
})

it('chimes closer together for a warning nobody answers, and then sounds an alarm', () => {
  const listen = page()
  const chimes: number[] = []
  let sounded: number | undefined
  for (let at = 0; at <= 300; at++) {
    const { chime, loudest } = listen(at, [{ level: 'warn' }])
    if (chime) chimes.push(at)
    if (loudest) sounded ??= at
  }
  expect(chimes).toEqual([0, 60, 90, 120, 150, 180, 195, 210, 225, 240, 255, 270, 285])
  expect(sounded).toBe(300)
})

it('sounds an alarm at once, and more urgently after a minute', () => {
  const listen = page()
  expect(listen(0, [{ level: 'alarm' }]).loudest).toEqual({ level: 'alarm', alarm: 'alarm' })
  expect(listen(60, [{ level: 'alarm' }]).loudest).toEqual({ level: 'alarm', alarm: 'urgent' })
})

it('sounds the most urgent, and doesn’t chime meanwhile', () => {
  const listen = page()
  const hearing = listen(0, [
    { key: 'a', level: 'warn' },
    { key: 'b', level: 'alarm' },
    { key: 'c', level: 'emergency' }
  ])
  expect(hearing.loudest).toEqual({ level: 'emergency', alarm: 'emergency' })
  expect(hearing.chime).toBeUndefined()
})

it('stops for an answer, and for a limit without sound, but not for an emergency', () => {
  expect(page()(0, [{ level: 'alarm', isSilenced: true }]).loudest).toBeUndefined()
  expect(page()(0, [{ level: 'alarm', isAcknowledged: true }]).loudest).toBeUndefined()
  expect(page()(0, [{ level: 'alarm', hasSound: false }])).toMatchObject({ loudest: undefined, chime: undefined })
  expect(page()(0, [{ level: 'warn', hasSound: false }]).chime).toBeUndefined()
  expect(page()(0, [{ level: 'emergency', hasSound: false, isSilenced: true }]).loudest?.alarm).toBe('emergency')
  expect(page()(0, [{ level: 'emergency', isAcknowledged: true }]).loudest).toBeUndefined()
})

it('doesn’t chime again for a value that hovers at its limit', () => {
  const listen = page()
  expect(listen(0, [{ level: 'warn' }]).chime?.chime).toBe('warning')
  listen(5, [])
  expect(listen(10, [{ level: 'warn' }]).chime).toBeUndefined()
  listen(15, [])
  expect(listen(80, [{ level: 'warn' }]).chime?.chime).toBe('warning')
})

const MINUTE = 60_000

it('sounds a snoozed one again when its time is up, and any other meanwhile', () => {
  const listen = page()
  const snoozes: Snoozes = new Map([['a', { at: START, until: START + 5 * MINUTE, level: 'alarm' }]])
  const alarm: Given = { key: 'a', level: 'alarm' }
  expect(listen(0, [alarm], snoozes)).toMatchObject({ loudest: undefined, alarming: ['a'] })
  expect(listen(100, [alarm, { key: 'b', level: 'alarm' }], snoozes).loudest?.level).toBe('alarm')
  expect(listen(299, [alarm], snoozes).loudest).toBeUndefined()
  expect(listen(300, [alarm], snoozes).loudest?.level).toBe('alarm')
})

it('doesn’t chime for a snoozed warning', () => {
  const listen = page()
  const snoozes: Snoozes = new Map([['a', { at: START, level: 'warn' }]])
  listen(0, [{ level: 'warn' }], snoozes)
  expect(listen(60, [{ level: 'warn' }], snoozes).chime).toBeUndefined()
})

it('stops snoozing one that gets more urgent', () => {
  const snoozes: Snoozes = new Map([['a', { at: START, level: 'alarm' }]])
  expect(page()(1, [{ level: 'emergency' }], snoozes).loudest?.level).toBe('emergency')
  expect(page()(1, [{ level: 'alarm' }], snoozes).loudest).toBeUndefined()
})

describe('a snooze that is kept', () => {
  const now = START + 60 * MINUTE
  const clock = (since?: number, says?: string, level: UrgentLevel = 'alarm'): Clock => ({
    opens: 1,
    climbs: new Map(since === undefined ? [] : [['a', { level, isAnswered: false, since, says }]])
  })
  const lasts = (snooze: Partial<Snooze>, before: Clock, after: Clock, at = now) =>
    stillSnoozed(new Map([['a', { at: START, level: 'alarm', ...snooze }]]), before, after, at).size === 1

  it('lasts its time, whatever becomes of the notification', () => {
    const until = now + MINUTE
    expect(lasts({ until }, clock(START), clock())).toBe(true)
    expect(lasts({ until }, clock(START), clock(now))).toBe(true)
    expect(lasts({ until }, clock(START), clock(START), until)).toBe(false)
  })

  it('until it ends goes with the climb, and not with a dip below the limit', () => {
    expect(lasts({}, clock(START), clock(START))).toBe(true)
    expect(lasts({}, clock(START), clock())).toBe(false)
  })

  it('until it ends isn’t for one raised since, while the page was closed or the boat away', () => {
    expect(lasts({}, UNSTARTED, clock(START - 1, 'then'))).toBe(true)
    expect(lasts({}, UNSTARTED, clock(START + 1, 'later'))).toBe(false)
    expect(lasts({}, clock(START - 1), clock(START + 1))).toBe(false)
  })

  it('until it ends is trusted for an hour when nothing says if it was raised since', () => {
    expect(lasts({}, UNSTARTED, clock(now))).toBe(true)
    expect(lasts({}, UNSTARTED, clock(now + 1), now + 1)).toBe(false)
  })

  it('goes for good when the notification gets more urgent, and not when it gets less', () => {
    expect(lasts({}, clock(START), clock(now, undefined, 'emergency'))).toBe(false)
    expect(lasts({ until: now + MINUTE }, clock(START), clock(now, undefined, 'emergency'))).toBe(false)
    expect(lasts({}, clock(START), clock(now, undefined, 'warn'))).toBe(true)
  })
})

it('snoozes at once on a page that drew itself a few seconds ago', () => {
  const snoozes: Snoozes = new Map([['a', { at: START + 4000, level: 'alarm' }]])
  expect(snoozeOf(snoozes, { key: 'a', level: 'alarm' }, START)).toBeDefined()
})

it('ignores a snooze from after the device’s clock was set back', () => {
  const snoozes: Snoozes = new Map([['a', { at: START, until: START + 5 * MINUTE, level: 'alarm' }]])
  expect(snoozeOf(snoozes, { key: 'a', level: 'alarm' }, START - MINUTE)).toBeUndefined()
})
