import { sourceOf } from '@/data/model'
import { inCodeOrder, pathName } from '@/lib/names'

/** The levels that need someone, from least to most urgent, as Signal K names them. */
export const URGENT_LEVELS = ['alert', 'warn', 'alarm', 'emergency'] as const
export type UrgentLevel = (typeof URGENT_LEVELS)[number]

const PREFIX = 'notifications.'
/** Signal K's own business, such as someone asking for access. Admins see it from what the server tells them directly. */
const HOUSEKEEPING = ['notifications.security.', 'notifications.server.']

/** Something on the boat that needs someone, as Signal K reports it. */
export interface BoatNotification {
  /** Where Signal K keeps it, such as notifications.environment.depth.belowTransducer. */
  path: string
  /** What raised it. Several sources can each raise one at the same path, and each ends on its own. */
  source?: string
  /** Tells it from every other one. */
  key: string
  /** What answers are sent to. Missing when the server isn't managing notifications, and then it can't be answered. */
  id?: string
  level: UrgentLevel
  message: string
  /** What the value it's about is called, when someone has named it and the message doesn't say. */
  name?: string
  /** When the server last changed it: when it reached this level, or when someone silenced it. */
  timestamp?: string
  /** When it was raised. Only some carry one. */
  createdAt?: string
  /** Whether it asks for sound. Silencing takes this away. */
  hasSound: boolean
  isSilenced: boolean
  isAcknowledged: boolean
  acknowledgedAt?: string
  canSilence: boolean
  canAcknowledge: boolean
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Reads one from the value at its path. Nothing comes back for normal, nominal, a cleared one, or anything else. */
export function readNotification(
  path: string,
  value: unknown,
  timestamp?: string,
  source?: string
): BoatNotification | undefined {
  if (!path.startsWith(PREFIX) || !isObject(value)) return undefined
  if (HOUSEKEEPING.some((prefix) => path.startsWith(prefix))) return undefined
  const level = URGENT_LEVELS.find((l) => l === value.state)
  if (!level) return undefined
  const status = isObject(value.status) ? value.status : {}
  const id = typeof value.id === 'string' && value.id ? value.id : undefined
  const hasSound = Array.isArray(value.method) && value.method.includes('sound')
  const isSilenced = status.silenced === true
  const isAcknowledged = status.acknowledged === true
  return {
    path,
    source,
    key: keyOf(path, source),
    id,
    level,
    message: typeof value.message === 'string' ? value.message.trim() : '',
    timestamp,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : undefined,
    hasSound,
    isSilenced,
    isAcknowledged,
    acknowledgedAt: typeof status.acknowledgedAt === 'string' ? status.acknowledgedAt : undefined,
    // The server leaves both of its own flags on after an answer, and refuses to silence an emergency.
    canSilence:
      id !== undefined &&
      status.canSilence === true &&
      hasSound &&
      !isSilenced &&
      !isAcknowledged &&
      level !== 'emergency',
    canAcknowledge: id !== undefined && status.canAcknowledge === true && !isAcknowledged
  }
}

const keyOf = (path: string, source = '') => `${path} ${source}`

interface Delta {
  updates?: (Parameters<typeof sourceOf>[0] & {
    timestamp?: string
    values?: { path: string; value: unknown }[]
  })[]
}

/** Brings the notifications up to date with a delta. The same map comes back when nothing in it changes them. */
export function applyNotifications(current: ReadonlyMap<string, BoatNotification>, delta: Delta) {
  let next: Map<string, BoatNotification> | undefined
  for (const update of delta.updates ?? []) {
    for (const { path, value } of update.values ?? []) {
      if (!path?.startsWith(PREFIX)) continue
      const source = sourceOf(update) || undefined
      const key = keyOf(path, source)
      const notification = readNotification(path, value, update.timestamp, source)
      // Most of what arrives is a normal state for something that isn't listed.
      if (!notification && !(next ?? current).has(key)) continue
      next ??= new Map(current)
      if (notification) next.set(key, notification)
      else next.delete(key)
    }
  }
  return next ?? current
}

const urgency = (n: BoatNotification) => URGENT_LEVELS.indexOf(n.level)
const raised = (n: BoatNotification) => Date.parse(n.createdAt ?? n.timestamp ?? '') || 0

/** Those nobody has acknowledged come first, then the most urgent, then the newest. */
export const inOrder = (notifications: Iterable<BoatNotification>) =>
  [...notifications].sort(
    (a, b) =>
      Number(a.isAcknowledged) - Number(b.isAcknowledged) ||
      urgency(b) - urgency(a) ||
      raised(b) - raised(a) ||
      inCodeOrder(a.key, b.key)
  )

/** The most urgent one nobody has acknowledged, which is what the bell shows. */
export const mostUrgent = (notifications: readonly BoatNotification[]) =>
  inOrder(notifications).find((n) => !n.isAcknowledged)

/** The first one, in the order given, about the value at `path` or anything below it. */
export const about = (notifications: readonly BoatNotification[], path: string, andBelow = false) =>
  notifications.find((n) => {
    const subject = subjectOf(n)
    return subject === path || (andBelow && subject.startsWith(`${path}.`))
  })

/** The names Signal K sets aside for emergencies, in words. */
const KNOWN: Record<string, string> = {
  mob: 'Man overboard',
  fire: 'Fire',
  sinking: 'Sinking',
  flooding: 'Flooding',
  collision: 'Collision',
  grounding: 'Grounding',
  listing: 'Listing',
  adrift: 'Adrift',
  piracy: 'Piracy',
  abandon: 'Abandon ship'
}

/** The path of the value it's about, which a limit's notification mirrors: environment.depth.belowTransducer. */
export function subjectOf({ path, id }: Pick<BoatNotification, 'path' | 'id'>) {
  const parts = path.slice(PREFIX.length).split('.')
  // One raised through the server ends in its own id, which names nothing.
  if (id && parts.length > 1 && parts.at(-1) === id) parts.pop()
  return parts.join('.')
}

/** Whether its headline has to name the value it's about, since its message has only the path or nothing. */
export function needsName(notification: BoatNotification) {
  const subject = subjectOf(notification)
  return !KNOWN[subject] && (!notification.message || notification.message.startsWith(`${subject} `))
}

/** What it's about, in words: the value's own name, "Depth › Below transducer", or "Man overboard". */
export function subjectName(notification: Pick<BoatNotification, 'path' | 'id' | 'name'>) {
  const subject = subjectOf(notification)
  if (notification.name) return notification.name
  if (KNOWN[subject]) return KNOWN[subject]
  const parts = subject.split('.')
  return (parts.length > 1 ? parts.slice(1) : parts).map(pathName).join(' › ')
}

/** The headline: its message, or what it's about when it came without one. */
export function titleOf(notification: BoatNotification) {
  const { message } = notification
  const subject = subjectOf(notification)
  // The server's own message for a limit starts with the value's path when the value has no name.
  if (message.startsWith(`${subject} `)) return subjectName(notification) + message.slice(subject.length)
  return message || subjectName(notification)
}
