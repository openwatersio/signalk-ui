/* Works out what to play for the notifications nobody has answered. See docs/specs/notifications.md#sound. */
import { ATTENTION, attentionFor, chimesEvery, type Clock } from './ladder'
import { URGENT_LEVELS, type BoatNotification, type UrgentLevel } from './model'

/** An alarm sound, from least to most urgent. The second is for an alarm nobody has answered. */
export type Alarm = 'alarm' | 'urgent' | 'emergency'
export type Chime = 'alert' | 'warning'

/** Someone snoozed a notification on this device, for as long as it gets no more urgent. */
export interface Snooze {
  at: number
  /** Missing when it lasts until the notification ends. */
  until?: number
  level: UrgentLevel
}
/** By the notification's key. */
export type Snoozes = ReadonlyMap<string, Snooze>

const urgency = (level: UrgentLevel) => URGENT_LEVELS.indexOf(level)

/** A page redraws every few seconds, so what it takes for now can be a little before the snooze. */
const SLACK_MS = 10_000

/** Whether time is up, or the device's clock was set back to before it started. */
const isOver = ({ at, until }: Snooze, now: number) => at > now + SLACK_MS || (until !== undefined && until <= now)

export function snoozeOf(snoozes: Snoozes, { key, level }: Pick<BoatNotification, 'key' | 'level'>, now: number) {
  const snooze = snoozes.get(key)
  return snooze && !isOver(snooze, now) && urgency(level) <= urgency(snooze.level) ? snooze : undefined
}

/** How long one until it ends is trusted by a page that just opened, when nothing says if it ended in between. */
const TRUSTED_MS = 60 * 60_000

/**
 * The snoozes that still count, now that the climbs went from `before` to `after`. One with a length outlasts what it
 * was given to. One until it ends goes with the climb, which a value that hovers at its limit doesn't end.
 */
export function stillSnoozed(snoozes: Snoozes, before: Clock, after: Clock, now: number): Snoozes {
  const counts = (key: string, snooze: Snooze) => {
    const climb = after.climbs.get(key)
    if (isOver(snooze, now) || (climb && urgency(climb.level) > urgency(snooze.level))) return false
    if (snooze.until !== undefined) return true
    if (!climb) return false
    const was = before.climbs.get(key)
    // It starts over when it gets less urgent too, and is still the same one.
    if (was && (was.since === climb.since || was.level !== climb.level)) return true
    return was || climb.says ? climb.since <= snooze.at : now - snooze.at <= TRUSTED_MS
  }
  const left = [...snoozes].filter(([key, snooze]) => counts(key, snooze))
  return left.length === snoozes.size ? snoozes : new Map(left)
}

/** What each notification last chimed for, or would have, by its key. */
export type Heard = ReadonlyMap<string, { since: number; level: UrgentLevel; at: number }>

type Listed = Pick<BoatNotification, 'key' | 'level' | 'hasSound' | 'isSilenced' | 'isAcknowledged'>

export interface Hearing {
  heard: Heard
  /** The most urgent one that sounds an alarm. */
  loudest?: { level: UrgentLevel; alarm: Alarm }
  /** A chime that is due now. None is while an alarm sounds. */
  chime?: { key: string; level: UrgentLevel; chime: Chime }
  /** Every one that has climbed as far as an alarm sound, snoozed or not. */
  alarming: readonly string[]
}

/**
 * Works out what is due. Without `before`, everything was already there when the page opened, and what is only shown
 * isn't news. The climbs are as they were at `asOf`, which is earlier than now while the boat is out of reach.
 */
export function hear(
  before: Heard | undefined,
  listed: readonly Listed[],
  { climbs }: Clock,
  snoozes: Snoozes,
  now: number,
  asOf = now
): Hearing {
  const heard = new Map<string, { since: number; level: UrgentLevel; at: number }>()
  // What went away can come back within its climb, and then it isn't new.
  for (const [key, last] of before ?? []) if (climbs.has(key)) heard.set(key, last)

  let loudest: { level: UrgentLevel; alarm: Alarm; rank: number } | undefined
  let chiming: Listed | undefined
  const alarming: string[] = []
  for (const n of listed) {
    const since = climbs.get(n.key)?.since ?? now
    const seconds = (asOf - since) / 1000
    const { attention, makesSound } = attentionFor(n, seconds)
    const isSnoozed = !!snoozeOf(snoozes, n, now)
    if (makesSound && ATTENTION.indexOf(attention) >= ATTENTION.indexOf('sounding')) {
      // So that it says nothing new if it gets less urgent.
      heard.set(n.key, { since, level: n.level, at: now })
      alarming.push(n.key)
      if (isSnoozed) continue
      const rank = ATTENTION.indexOf(attention) * URGENT_LEVELS.length + urgency(n.level)
      if (loudest && loudest.rank >= rank) continue
      const alarm = n.level === 'emergency' ? 'emergency' : attention === 'reachingOut' ? 'urgent' : 'alarm'
      loudest = { level: n.level, alarm, rank }
      continue
    }
    const last = heard.get(n.key)
    // One that got less urgent, or lost its answer without starting over, says nothing new.
    const isNew = last ? last.since !== since && urgency(n.level) >= urgency(last.level) : !!before
    const isAgain = attention === 'asking' && !!last && now - last.at >= chimesEvery(seconds) * 1000
    const isDue = makesSound && (isNew || isAgain)
    if (isDue && !isSnoozed && (!chiming || urgency(n.level) > urgency(chiming.level))) chiming = n
    if (!last || isDue || last.since !== since || last.level !== n.level)
      heard.set(n.key, { since, level: n.level, at: isDue || !last ? now : last.at })
  }
  return {
    heard,
    loudest: loudest && { level: loudest.level, alarm: loudest.alarm },
    chime:
      loudest || !chiming
        ? undefined
        : { key: chiming.key, level: chiming.level, chime: chiming.level === 'alert' ? 'alert' : 'warning' },
    alarming
  }
}
