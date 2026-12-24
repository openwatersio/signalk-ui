/* Works out how hard to try to reach someone about a notification. See docs/specs/notifications.md#the-ladder. */
import { HOVER_MS, RETURN_MS } from './arrivals'
import { LIMITS, type BoatNotification, type UrgentLevel } from './model'

/** How hard to try, from least to most. */
export const ATTENTION = ['listed', 'shown', 'asking', 'sounding', 'reachingOut'] as const
export type Attention = (typeof ATTENTION)[number]

/** Where each priority starts and climbs to, with the seconds nobody has answered for. To be tuned on a boat. */
const LADDER: Record<UrgentLevel, readonly (readonly [seconds: number, Attention])[]> = {
  alert: [[0, 'shown']],
  warn: [
    [0, 'shown'],
    [60, 'asking'],
    [300, 'sounding']
  ],
  alarm: [
    [0, 'sounding'],
    [60, 'reachingOut']
  ],
  emergency: [[0, 'reachingOut']]
}

/** An alarm reaches full volume this many seconds after it starts, from this share of it. */
export const BUILD = { seconds: 10, from: 0.3 }

/** How often one that is asking chimes, in seconds, by the seconds nobody has answered for. */
const CHIMES: readonly (readonly [seconds: number, every: number])[] = [
  [0, 30],
  [180, 15]
]
export const chimesEvery = (seconds: number) => CHIMES.findLast(([after]) => seconds >= after)?.[1] ?? CHIMES[0]![1]

const MINUTE = 60_000
/** How long quieting a device holds back a notification of each priority. */
export const QUIET_MS: Record<UrgentLevel, number> = {
  alert: 5 * MINUTE,
  warn: 5 * MINUTE,
  alarm: 5 * MINUTE,
  emergency: MINUTE
}

type Status = Pick<BoatNotification, 'level' | 'isSilenced' | 'isAcknowledged'>

/** Signal K never lets an emergency be silenced, whatever an instrument's own status says. */
const isQuieted = (n: Status) => n.isSilenced && n.level !== 'emergency'

/** How hard to try, `seconds` after its climb started, and whether that may make a sound. */
export function attentionFor(
  n: Status & Pick<BoatNotification, 'hasSound'>,
  seconds: number
): { attention: Attention; makesSound: boolean } {
  if (n.isAcknowledged) return { attention: 'listed', makesSound: false }
  // Nothing takes the sound off an emergency but an answer.
  const makesSound = n.level === 'emergency' || (n.hasSound && !n.isSilenced)
  if (!makesSound) return { attention: 'shown', makesSound }
  const steps = LADDER[n.level]
  return { attention: (steps.findLast(([after]) => seconds >= after) ?? steps[0]!)[1], makesSound }
}

interface Climb {
  level: UrgentLevel
  isAnswered: boolean
  /** When it started, by this device's clock. */
  since: number
  /** When the server last said it was raised, by the boat's clock. */
  says?: string
  /** Set while it isn't listed: when to forget it, and whether that is only because the connection opened again. */
  gone?: { until: number; isAway: boolean }
}

export interface Clock {
  /** How many times the connection had opened when this was worked out. */
  opens: number
  /** Each notification's climb, by its key. */
  climbs: ReadonlyMap<string, Climb>
}

export const UNSTARTED: Clock = { opens: 0, climbs: new Map() }

interface Now {
  now: number
  /** Goes up each time the connection opens, together with the notifications it empties. */
  opens: number
  /** How far the boat's clock is ahead of this device's, in ms. A boat's computer can be days out until it has GPS. */
  boatAhead: number
}

/** A date and time with its zone, since `Date.parse` makes a year of "1" and takes a missing zone for this device's. */
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/

export const timeOf = (text = '') => (TIME.test(text) ? Date.parse(text) : NaN)

type Timed = Status & Pick<BoatNotification, 'key' | 'source' | 'timestamp' | 'createdAt'>

/**
 * Brings the climbs up to date with what is listed. A climb starts when the notification was raised, if the server says
 * so, and otherwise when this device first saw it. The same object comes back when nothing changed.
 */
export function keepTime(before: Clock, listed: readonly Timed[], { now, opens, boatAhead }: Now): Clock {
  const cameBack = opens !== before.opens
  const climbs = new Map<string, Climb>()
  let changed = cameBack

  for (const n of listed) {
    const found = before.climbs.get(n.key)
    const last = found?.gone && found.gone.until <= now ? undefined : found
    const isAnswered = n.isAcknowledged || isQuieted(n)
    // An answer only goes when the priority changes, it ends or the server restarts, and then nobody has been asked yet.
    const goesOn = last?.level === n.level && (isAnswered || !last.isAnswered)
    // Only a limit's timestamp says when it was raised, since a source that repeats itself sends a new one each time.
    const changedAt = n.source === LIMITS ? n.timestamp : undefined
    const says = n.createdAt ?? changedAt
    if (goesOn && last.isAnswered === isAnswered && last.says === says && !last.gone) {
      climbs.set(n.key, last)
      continue
    }
    changed = true
    // A created time says when it was first raised, and not when its priority changed or its answer was forgotten.
    const time = last && !goesOn ? changedAt : says
    // One no later than the last is from before the change, or from a boat whose clock went back when it restarted.
    const isLater = !last || timeOf(time) > timeOf(last.says)
    const raised = isLater ? timeOf(time) - boatAhead : NaN
    // While the connection was away it may have ended and been raised again, which only a later time gives away.
    const isSame = goesOn && !(last.gone?.isAway && isLater)
    const since = isSame ? last.since : raised < now ? raised : now
    climbs.set(n.key, { level: n.level, isAnswered, since, says })
  }

  for (const [key, last] of before.climbs) {
    if (climbs.has(key)) continue
    // The server is about to send everything again, and an instrument can take a while to repeat itself. One that
    // ended may only be a value that hovers at its limit.
    const gone = last.gone ?? { until: now + (cameBack ? RETURN_MS : HOVER_MS), isAway: cameBack }
    if (gone.until > now) climbs.set(key, last.gone ? last : { ...last, gone })
    if (gone !== last.gone || gone.until <= now) changed = true
  }
  return changed ? { opens, climbs } : before
}
