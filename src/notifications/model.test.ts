import { describe, expect, it } from 'vitest'
import type { Meta } from '@/data/model'
import contract from '../../test/contract/notifications.json'
import {
  applyNotifications,
  inOrder,
  limitSentence,
  mostUrgent,
  readNotification,
  subjectName,
  subjectOf,
  titleOf,
  LIMITS,
  type BoatNotification
} from './model'

const none: ReadonlyMap<string, BoatNotification> = new Map()

describe('readNotification', () => {
  it.each(contract.read)('$name', ({ path, value, timestamp, source, expected }) => {
    const notification = readNotification(path, value, timestamp, source)
    if (expected === null) expect(notification).toBeUndefined()
    else expect(notification).toMatchObject(expected)
  })
})

describe('applyNotifications', () => {
  it.each(contract.apply)('$name', ({ deltas, expected }) => {
    const listed = inOrder(deltas.reduce(applyNotifications, none).values())
    expect(listed).toHaveLength(expected.length)
    expect(listed).toMatchObject(expected)
  })

  it('gives back the same map when a delta changes nothing listed', () => {
    const delta = (path: string, value: unknown) => ({ updates: [{ values: [{ path, value }] }] })
    const one = applyNotifications(none, delta('notifications.mob', { state: 'emergency' }))
    expect(one.size).toBe(1)
    expect(applyNotifications(one, delta('navigation.speedOverGround', 3))).toBe(one)
    expect(applyNotifications(one, {})).toBe(one)
    expect(applyNotifications(one, delta('notifications.tanks.fuel.0.currentLevel', { state: 'normal' }))).toBe(one)
  })
})

describe('order', () => {
  it.each(contract.order)('$name', ({ notifications, expected, mostUrgent: urgent }) => {
    const read = (notifications as { path: string; value: unknown; timestamp?: string }[]).map((n) =>
      readNotification(n.path, n.value, n.timestamp)!
    )
    expect(inOrder(read).map((n) => n.path)).toEqual(expected)
    expect(mostUrgent(read)?.path ?? null).toBe(urgent)
  })
})

describe('limits', () => {
  it.each(contract.limits)('$name', ({ path, source, value, meta, title }) => {
    const n = readNotification(path, value, undefined, source)!
    expect(titleOf({ ...n, sentence: limitSentence(n, meta as Meta) })).toBe(title)
  })

  it('gets by without units it can’t read', () => {
    const n = readNotification('notifications.a.b', { state: 'warn', message: 'a.b at or below 2' }, undefined, LIMITS)!
    const meta = { units: 'm', displayScale: null, displayUnits: { formula: 42 }, zones: [{ state: 'warn', upper: 2 }] }
    expect(limitSentence(n, meta as unknown as Meta)).toBe('B at or below 2 m')
  })

  it('makes nothing of metadata it can’t read', () => {
    const n = readNotification('notifications.a.b', { state: 'warn', message: 'a.b at or below 2' }, undefined, LIMITS)!
    for (const zones of [undefined, null, 'low', [null], [{ state: 'warn', upper: '2' }]])
      expect(limitSentence(n, { zones } as unknown as Meta)).toBeUndefined()
    expect(limitSentence(n, null)).toBeUndefined()
  })
})

describe('names', () => {
  it.each(contract.names)('$name', ({ path, value, ...expected }) => {
    const n = readNotification(path, value)!
    expect({ subject: subjectOf(n), subjectName: subjectName(n), title: titleOf(n) }).toMatchObject({
      subject: expected.subject,
      subjectName: expected.subjectName,
      title: expected.title
    })
  })
})
