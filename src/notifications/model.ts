import { angleParts, hasSides } from '@/data/angles'
import { withDefaults } from '@/data/metadata'
import { itemName, sourceOf, type Meta } from '@/data/model'
import { decimalsOf, formatNumber, withUnit } from '@/data/units'
import { inCodeOrder } from '@/lib/names'

/** The levels that need someone, from least to most urgent, as Signal K names them. */
export const URGENT_LEVELS = ['alert', 'warn', 'alarm', 'emergency'] as const
export type UrgentLevel = (typeof URGENT_LEVELS)[number]

const PREFIX = 'notifications.'
/** What the server calls itself when a value crosses one of its limits. */
export const LIMITS = 'self.notificationhandler'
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
  /** What to say in place of a message the server made up for a limit. */
  sentence?: string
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
  /** Whether someone can end it here. Signal K allows that only for one raised through its notifications API. */
  canClear: boolean
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * How urgent a state is, or nothing when it's fine. Signal K passes on whatever a plugin sends, so one it doesn't have
 * a name for counts as a warning: something is wrong, and nobody knows how badly.
 */
function levelOf(state: unknown): UrgentLevel | undefined {
  if (typeof state !== 'string') return undefined
  const name = state.trim().toLowerCase()
  if (!name || name === 'normal' || name === 'nominal') return undefined
  return URGENT_LEVELS.find((level) => level === name) ?? 'warn'
}

/** Reads one from the value at its path. Nothing comes back for normal, nominal, a cleared one, or one without a state. */
export function readNotification(
  path: string,
  value: unknown,
  timestamp?: string,
  source?: string
): BoatNotification | undefined {
  if (!path.startsWith(PREFIX) || !isObject(value)) return undefined
  if (HOUSEKEEPING.some((prefix) => path.startsWith(prefix))) return undefined
  const level = levelOf(value.state)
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
    // The server leaves both of its own flags on after an answer, and refuses to silence an emergency. An alert chimes
    // once, so there is nothing to silence.
    canSilence:
      id !== undefined &&
      status.canSilence === true &&
      hasSound &&
      !isSilenced &&
      !isAcknowledged &&
      level !== 'emergency' &&
      level !== 'alert',
    canAcknowledge: id !== undefined && status.canAcknowledge === true && !isAcknowledged,
    // Clearing can't be undone, so one that still waits for someone has to be acknowledged first.
    canClear: id !== undefined && status.canClear === true && isAcknowledged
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

/** What a delta says is over, by key, and whether someone had acknowledged it. */
export function endedIn(delta: Delta) {
  const over = new Map<string, { isAcknowledged: boolean }>()
  for (const update of delta.updates ?? []) {
    const source = sourceOf(update) || undefined
    for (const { path, value } of update.values ?? []) {
      if (!path?.startsWith(PREFIX) || readNotification(path, value, update.timestamp, source)) continue
      const status = isObject(value) && isObject(value.status) ? value.status : {}
      over.set(keyOf(path, source), { isAcknowledged: status.acknowledged === true })
    }
  }
  return over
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

/** The most urgent one nobody has acknowledged, which gives Notifications its color in the menu. */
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

/** Whether its headline can depend on the metadata of the value it's about. */
export const needsMeta = (notification: BoatNotification) =>
  notification.message ? notification.source === LIMITS : !KNOWN[subjectOf(notification)]

/** The message the server makes up for a limit without one, letter for letter, so that nobody's own words match it. */
function serverSentence(name: string, { lower, upper }: { lower?: unknown; upper?: unknown }) {
  if (lower === undefined && upper === undefined) return name
  if (lower === undefined) return `${name} at or below ${upper}`
  if (upper === undefined) return `${name} at or above ${lower}`
  return lower === upper ? `${name} at ${lower}` : `${name} between ${lower} and ${upper}`
}

/**
 * One end of a limit, as the value's page shows it but for an angle's side. It leaves out our default of whole degrees,
 * which would misstate when the alarm sounds.
 */
function endText(end: number, meta: Meta, path: string) {
  const { displayUnits, units } = meta
  if (!hasSides(withDefaults(path, meta))) return formatNumber(end, displayUnits, units)
  const { text, unit, side } = angleParts(end, displayUnits, decimalsOf(displayUnits?.displayFormat) ?? 1)
  return [withUnit(text, unit), side].filter(Boolean).join(' ')
}

/**
 * Our own sentence for a limit, in the units its value is shown in, or nothing when the message isn't certainly the
 * server's.
 */
export function limitSentence(notification: BoatNotification, meta: Meta | null | undefined): string | undefined {
  // Signal K stores whatever it is given.
  if (notification.source !== LIMITS || !Array.isArray(meta?.zones)) return undefined
  const path = subjectOf(notification)
  const given = typeof meta.displayName === 'string' ? meta.displayName : ''
  const zones = meta.zones.filter((z) => z?.state === notification.level)
  if (zones.some((z) => typeof z.message === 'string' && z.message.trim() === notification.message)) return undefined
  // The server takes an end stored as null for zero, so only one left out is open.
  const zone = zones.find(
    (z) =>
      !z.message &&
      serverSentence(given || path, z).trim() === notification.message &&
      [z.lower, z.upper].every((end) => end === undefined || typeof end === 'number')
  )
  if (!zone) return undefined
  const name = given.trim() || itemName({ path })
  const { lower, upper } = zone
  const shown = (end: number) => endText(end, meta, path)
  if (lower === undefined) return upper === undefined ? name : `${name} at or below ${shown(upper)}`
  if (upper === undefined) return `${name} at or above ${shown(lower)}`
  return lower === upper ? `${name} at ${shown(lower)}` : `${name} between ${shown(lower)} and ${shown(upper)}`
}

/** What it's about, in words: the value's own name, "Depth below transducer", or "Man overboard". */
export function subjectName(notification: Pick<BoatNotification, 'path' | 'id' | 'name'>) {
  const subject = subjectOf(notification)
  return notification.name || KNOWN[subject] || itemName({ path: subject })
}

/** The headline: its message, or what it's about when it came without one. */
export const titleOf = (notification: BoatNotification) =>
  notification.sentence || notification.message || subjectName(notification)
