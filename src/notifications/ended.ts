/* Remembers what ended before anyone acknowledged it, so that one that came and went isn't missed. */
import { subjectOf, type BoatNotification } from './model'

export interface EndedNotification extends BoatNotification {
  /** When it ended, by this device's clock. Missing for one that ended while the connection was away. */
  endedAt?: number
  /** When this device found out, by its own clock. */
  noticedAt: number
}

/** How long one stays listed. */
const KEPT_MS = 24 * 60 * 60_000

/** Raised through the server, one gets a path of its own each time, so only what it says tells that it is back. */
const isSame = (a: BoatNotification, b: BoatNotification) =>
  a.key === b.key || (a.message === b.message && a.source === b.source && subjectOf(a) === subjectOf(b))

/** Adds those of `gone` that nobody had acknowledged, newest first. */
export function addEnded(
  before: readonly EndedNotification[],
  gone: readonly BoatNotification[],
  noticedAt: number,
  endedAt?: number
): readonly EndedNotification[] {
  const missed = gone.filter((n) => !n.isAcknowledged).map((n) => ({ ...n, endedAt, noticedAt }))
  return missed.length > 0 ? [...missed, ...without(before, missed)] : before
}

/** Leaves out those that are back in `listed`. The same list comes back when none are. */
export function without<T extends BoatNotification>(those: readonly T[], listed: Iterable<BoatNotification>) {
  const back = [...listed]
  const left = those.filter((n) => !back.some((one) => isSame(one, n)))
  return left.length === those.length ? those : left
}

export const stillKept = (all: readonly EndedNotification[], now: number) => {
  const kept = all.filter(({ noticedAt }) => now - noticedAt < KEPT_MS)
  return kept.length === all.length ? all : kept
}
