import { describe, expect, it } from 'vitest'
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

// As signalk-server 2.38.2 sends them.
const DEPTH = 'notifications.environment.depth.belowTransducer'
const shallow = {
  state: 'warn',
  message: 'Shallow water',
  method: ['visual', 'sound'],
  id: '62bcc57f',
  status: { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: false }
}
const silenced = { ...shallow, method: ['visual'], status: { ...shallow.status, silenced: true } }
const acknowledged = {
  ...shallow,
  method: [],
  status: { ...shallow.status, silenced: true, acknowledged: true, acknowledgedAt: '2026-12-22T04:43:59.408Z' }
}
const mob = {
  state: 'emergency',
  method: ['visual', 'sound'],
  message: 'Test MOB',
  status: { silenced: false, acknowledged: false, canSilence: false, canAcknowledge: true, canClear: true },
  createdAt: '2026-12-22T04:44:06.080Z',
  id: '8122c0ce'
}

const delta = (path: string, value: unknown, $source?: string) => ({
  updates: [{ timestamp: '2026-12-22T04:43:21.888Z', $source, values: [{ path, value }] }]
})

describe('readNotification', () => {
  it('reads what the server sends', () => {
    expect(readNotification(DEPTH, shallow, '2026-12-22T04:43:21.888Z', 'self.notificationhandler')).toEqual({
      path: DEPTH,
      source: 'self.notificationhandler',
      key: `${DEPTH} self.notificationhandler`,
      id: '62bcc57f',
      level: 'warn',
      message: 'Shallow water',
      timestamp: '2026-12-22T04:43:21.888Z',
      createdAt: undefined,
      hasSound: true,
      isSilenced: false,
      isAcknowledged: false,
      acknowledgedAt: undefined,
      canSilence: true,
      canAcknowledge: true
    })
  })

  it('offers no answer that was already given, though the server leaves its flags on', () => {
    expect(readNotification(DEPTH, silenced)).toMatchObject({
      isSilenced: true,
      canSilence: false,
      canAcknowledge: true
    })
    expect(readNotification(DEPTH, acknowledged)).toMatchObject({
      isAcknowledged: true,
      acknowledgedAt: '2026-12-22T04:43:59.408Z',
      canSilence: false,
      canAcknowledge: false
    })
  })

  it('never offers to silence an emergency, or one that makes no sound', () => {
    expect(readNotification('notifications.mob.8122c0ce', mob)).toMatchObject({
      canSilence: false,
      canAcknowledge: true
    })
    expect(readNotification(DEPTH, { ...shallow, method: ['visual'] })).toMatchObject({ canSilence: false })
  })

  it('can’t be answered without the server’s id and status', () => {
    const plain = readNotification(DEPTH, { state: 'alarm', message: 'Shallow', method: ['sound'] })
    expect(plain).toMatchObject({ level: 'alarm', canSilence: false, canAcknowledge: false, isAcknowledged: false })
  })

  it('reads nothing from normal, nominal, a cleared one or other data', () => {
    expect(readNotification(DEPTH, { state: 'normal', method: [] })).toBeUndefined()
    expect(readNotification(DEPTH, { state: 'nominal', method: [] })).toBeUndefined()
    expect(readNotification(DEPTH, null)).toBeUndefined()
    expect(readNotification('environment.depth.belowTransducer', shallow)).toBeUndefined()
  })
})

describe('applyNotifications', () => {
  it('adds, replaces and removes', () => {
    const empty = new Map<string, BoatNotification>()
    const one = applyNotifications(empty, delta(DEPTH, shallow))
    expect([...one.values()].map((n) => n.path)).toEqual([DEPTH])
    const answered = applyNotifications(one, delta(DEPTH, acknowledged))
    expect([...answered.values()].map((n) => n.isAcknowledged)).toEqual([true])
    expect(applyNotifications(answered, delta(DEPTH, { state: 'normal', method: [] })).size).toBe(0)
    expect(applyNotifications(answered, delta(DEPTH, null)).size).toBe(0)
  })

  it('gives back the same map when a delta says nothing about notifications', () => {
    const one = applyNotifications(new Map(), delta(DEPTH, shallow))
    expect(applyNotifications(one, delta('navigation.speedOverGround', 3))).toBe(one)
    expect(applyNotifications(one, {})).toBe(one)
    // Nor when it ends one that isn't listed.
    expect(applyNotifications(one, delta('notifications.tanks.fuel.0.currentLevel', { state: 'normal' }))).toBe(one)
  })

  it('keeps one from each source of a path, and ends each on its own', () => {
    const limit = applyNotifications(new Map(), delta(DEPTH, shallow, 'self.notificationhandler'))
    const both = applyNotifications(limit, delta(DEPTH, { ...shallow, id: 'other', state: 'alarm' }, 'depth-plugin'))
    expect(inOrder(both.values()).map((n) => [n.source, n.level])).toEqual([
      ['depth-plugin', 'alarm'],
      ['self.notificationhandler', 'warn']
    ])
    const left = applyNotifications(both, delta(DEPTH, { state: 'normal' }, 'self.notificationhandler'))
    expect([...left.values()].map((n) => n.id)).toEqual(['other'])
  })

  it('ends one whose source is named the older way', () => {
    const one = applyNotifications(new Map(), delta(DEPTH, shallow, 'n2k.115'))
    const ended = { updates: [{ source: { label: 'n2k', src: '115' }, values: [{ path: DEPTH, value: null }] }] }
    expect(applyNotifications(one, ended).size).toBe(0)
  })

  it('leaves Signal K’s own business out', () => {
    const asking = delta('notifications.security.accessRequest.readwrite.helm', { ...shallow, state: 'alert' })
    expect(applyNotifications(new Map(), asking).size).toBe(0)
    const history = delta('notifications.server.history.defaultProvider', shallow)
    expect(applyNotifications(new Map(), history).size).toBe(0)
  })
})

describe('order', () => {
  const read = (path: string, value: unknown, timestamp?: string) => readNotification(path, value, timestamp)!
  const warning = read(DEPTH, shallow, '2026-12-22T04:00:00Z')
  const newer = read('notifications.tanks.fuel.0.currentLevel', shallow, '2026-12-22T05:00:00Z')
  const emergency = read('notifications.mob.8122c0ce', mob)
  const answered = read('notifications.fire', { ...acknowledged, state: 'emergency' })

  it('puts the unanswered first, then the most urgent, then the newest', () => {
    expect(inOrder([answered, warning, newer, emergency])).toEqual([emergency, newer, warning, answered])
  })

  it('shows the most urgent unanswered one on the bell', () => {
    expect(mostUrgent([answered, warning, newer])).toBe(newer)
    expect(mostUrgent([answered])).toBeUndefined()
  })
})

describe('names', () => {
  it('names what a limit’s notification is about', () => {
    const n = readNotification(DEPTH, shallow)!
    expect(subjectOf(n)).toBe('environment.depth.belowTransducer')
    expect(subjectName(n)).toBe('Depth › Below transducer')
    expect(titleOf(n)).toBe('Shallow water')
  })

  it('puts a name where the server’s own message has a path', () => {
    const n = readNotification(DEPTH, { ...shallow, message: 'environment.depth.belowTransducer at or below 2' })!
    expect(titleOf(n)).toBe('Depth › Below transducer at or below 2')
  })

  it('leaves out the id the server adds, and knows the emergencies by name', () => {
    const n = readNotification('notifications.mob.8122c0ce', { ...mob, message: '' })!
    expect(subjectOf(n)).toBe('mob')
    expect(titleOf(n)).toBe('Man overboard')
  })
})
