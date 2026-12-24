import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/ladder.json'
import { attentionFor, keepTime, UNSTARTED } from './ladder'
import type { BoatNotification, UrgentLevel } from './model'

type Listed = Pick<BoatNotification, 'key' | 'level' | 'source' | 'timestamp' | 'createdAt'> & Partial<BoatNotification>
interface Step {
  now: string
  boatTime?: string
  opens?: number
  notifications: Listed[]
}

const step = (clock: typeof UNSTARTED, { now, boatTime = now, opens = 1, notifications }: Step) =>
  keepTime(
    clock,
    notifications.map((n) => ({ isSilenced: false, isAcknowledged: false, ...n })),
    { now: Date.parse(now), opens, boatAhead: Date.parse(boatTime) - Date.parse(now) }
  )

describe('attentionFor', () => {
  it.each(contract.levels)('$name', ({ level, seconds, expected, ...status }) => {
    expect(attentionFor({ level: level as UrgentLevel, ...status }, seconds)).toEqual(expected)
  })
})

describe('keepTime', () => {
  it.each(contract.clock as unknown as { name: string; steps: Step[]; expected: Record<string, string> }[])(
    '$name',
    ({ steps, expected }) => {
      const { climbs } = steps.reduce(step, UNSTARTED)
      const listed = steps.at(-1)!.notifications.map(({ key }) => [key, climbs.get(key)!.since])
      expect(Object.fromEntries(listed)).toEqual(
        Object.fromEntries(Object.entries(expected).map(([key, at]) => [key, Date.parse(at)]))
      )
    }
  )

  it('gives back the same clock when nothing changed', () => {
    const at = (now: string, opens: number, ...notifications: Listed[]) => ({ now, opens, notifications })
    const warning = { key: 'a', level: 'warn' as const }
    const one = step(UNSTARTED, at('2026-12-22T04:00:00Z', 1, warning))
    expect(step(one, at('2026-12-22T04:01:00Z', 1, { ...warning, timestamp: '2026-12-22T04:01:00Z' }))).toBe(one)
    const ended = step(one, at('2026-12-22T04:01:00Z', 1))
    expect(step(ended, at('2026-12-22T04:01:59Z', 1))).toBe(ended)
    expect(step(ended, at('2026-12-22T04:02:00Z', 1)).climbs.size).toBe(0)
    const away = step(one, at('2026-12-22T04:02:00Z', 2))
    expect(step(away, at('2026-12-22T04:03:00Z', 2))).toBe(away)
    expect(step(away, at('2026-12-22T04:07:00Z', 2)).climbs.size).toBe(0)
  })
})
