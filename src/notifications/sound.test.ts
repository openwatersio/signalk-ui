import { expect, it } from 'vitest'
import { keepTime, UNSTARTED } from './ladder'
import type { UrgentLevel } from './model'
import { hear, type Heard, type Quiet } from './sound'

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
  return (at: number, given: Given[], quiet?: Quiet) => {
    const now = START + at * 1000
    const listed = given.map(one)
    clock = keepTime(clock, listed, { now, opens: 1, boatAhead: 0 })
    const hearing = hear(heard, listed, clock, quiet, now)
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

it('quiets an alarm for 5 minutes and an emergency for 1', () => {
  const quiet: Quiet = { at: START, level: 'emergency' }
  const both: Given[] = [
    { key: 'a', level: 'alarm' },
    { key: 'b', level: 'emergency' }
  ]
  const listen = page()
  expect(listen(0, both, quiet)).toMatchObject({ loudest: undefined, quietUntil: START + 60_000 })
  expect(listen(59, both, quiet).loudest).toBeUndefined()
  expect(listen(60, both, quiet).loudest?.level).toBe('emergency')
  expect(listen(299, [both[0]!], quiet).loudest).toBeUndefined()
  expect(listen(300, [both[0]!], quiet).loudest?.level).toBe('alarm')
})

it('sounds for something more urgent than what was quieted', () => {
  const quiet: Quiet = { at: START, level: 'alarm' }
  expect(page()(1, [{ level: 'emergency' }], quiet).loudest?.level).toBe('emergency')
  expect(page()(1, [{ level: 'warn' }], quiet).chime).toBeUndefined()
})

it('says nothing new for an alarm that becomes less urgent', () => {
  const listen = page()
  listen(0, [{ level: 'alarm' }])
  expect(listen(5, [{ level: 'warn' }]).chime).toBeUndefined()
})
