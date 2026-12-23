import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/notifications.json'
import {
  applyNotifications,
  inOrder,
  mostUrgent,
  readNotification,
  subjectName,
  subjectOf,
  titleOf,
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
