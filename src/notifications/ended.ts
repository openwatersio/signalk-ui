/* Remembers what ended before anyone acknowledged it, so that one that came and went isn't missed. */
import { subjectOf, type BoatNotification } from './model'

export interface EndedNotification extends BoatNotification {
  /** When it ended, by this device's clock. Missing for one that ended while the connection was away. */
  endedAt?: number
}

/** How long one stays listed. */
export const KEPT_MS = 24 * 60 * 60_000

/** The source of those raised through Signal K's API. Several about different things can share a path there. */
const API = 'notificationsApi'

/**
 * Whether one is the other raised again. Signal K has one at a path from every other source. One raised through its API
 * has a new id each time, so then its message tells. Alarms about two ships can differ in nothing else.
 */
const isSame = (a: BoatNotification, b: BoatNotification) =>
  a.source === b.source &&
  subjectOf(a) === subjectOf(b) &&
  (a.id === b.id || a.message === b.message || (a.key === b.key && a.source !== API))

/** Tells one that ended from every other. Two can have had the same path. */
export const rowOf = ({ key, id }: BoatNotification) => `${key} ${id}`

/** Adds those of `gone` that nobody had acknowledged, newest first. */
export function addEnded(
  before: readonly EndedNotification[],
  gone: readonly BoatNotification[],
  endedAt?: number
): readonly EndedNotification[] {
  let all = before
  for (const n of gone) if (!n.isAcknowledged) all = [{ ...n, endedAt }, ...without(all, [n])]
  return all
}

/** Leaves out those that are back in `listed`. The same list comes back when none are. */
export function without<T extends BoatNotification>(those: readonly T[], listed: Iterable<BoatNotification>) {
  if (those.length === 0) return those
  const back = [...listed]
  const left = those.filter((n) => !back.some((one) => isSame(one, n)))
  return left.length === those.length ? those : left
}
