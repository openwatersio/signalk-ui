/* Works out which of the things in Notifications have just arrived, and so which of them a toast is still showing. */

/** Something that waits in Notifications, as far as telling a new one from an old one goes. */
export interface Waiting {
  /** Tells it from every other one in the same list. */
  key: string
  /** How urgent it is. One that becomes more urgent has arrived again. */
  urgency: number
  /** Ending and starting again is news at once. Without it, one that comes straight back isn't. */
  isNewsAgain?: boolean
  /** Listed without a toast, such as one that someone has answered. */
  isQuiet?: boolean
  /** The open page says the same, so it needs no toast, now or once that page is left. */
  isInView?: boolean
}

/** The lists things arrive in. One is undefined until Signal K has said what is in it. */
export type Lists = Readonly<Record<string, readonly Waiting[] | undefined>>

/** After Signal K was away it sends everything again, and after a restart an instrument can take a while to repeat itself. */
export const RETURN_MS = 5 * 60_000
/** A value that hovers at its limit ends and starts its notification over and over. */
export const HOVER_MS = 60_000

interface Known {
  urgency: number
  isNewsAgain?: boolean
  /** When one that is no longer listed is forgotten. Coming back before then isn't news. */
  until?: number
}

export interface Arrivals {
  /** How many times the connection had opened when this was worked out. */
  opens: number
  /** What each list has held, for the lists that have loaded. */
  known: Readonly<Record<string, ReadonlyMap<string, Known>>>
  /** What has arrived and not been closed, as `idOf` names it. Not all of it is still listed. */
  shown: ReadonlySet<string>
}

export const NONE: Arrivals = { opens: 0, known: {}, shown: new Set() }

export const idOf = (list: string, key: string) => `${list} ${key}`

interface Now {
  now: number
  /** Goes up each time the connection opens, together with the lists it empties. */
  opens: number
  /** Everything is in view already, so nothing needs a toast. */
  isInView?: boolean
}

/** Brings what has arrived up to date with the lists. The same object comes back when nothing changed. */
export function track(before: Arrivals, lists: Lists, { now, opens, isInView }: Now): Arrivals {
  const cameBack = opens !== before.opens
  const knownNow: Record<string, ReadonlyMap<string, Known>> = { ...before.known }
  const shown = new Set(isInView ? [] : before.shown)
  let changed = cameBack || shown.size !== before.shown.size

  for (const [list, items] of Object.entries(lists)) {
    const had = before.known[list]
    if (!items) {
      // Someone else may have signed in, who sees other things. What they find there isn't news either.
      if (had && cameBack) delete knownNow[list]
      continue
    }
    const has = new Map<string, Known>()
    for (const { key, urgency, isNewsAgain, isQuiet, isInView: isShown } of items) {
      const known = had?.get(key)
      const last = known?.until !== undefined && known.until <= now ? undefined : known
      has.set(key, { urgency, isNewsAgain })
      if (!last || last.until !== undefined || last.urgency !== urgency) changed = true
      // Everything in the first list was already there.
      const isNew = had && (!last || urgency > last.urgency)
      if (isShown && shown.delete(idOf(list, key))) changed = true
      if (isNew && !isQuiet && !isInView && !isShown && !shown.has(idOf(list, key))) {
        shown.add(idOf(list, key))
        changed = true
      }
    }
    for (const [key, last] of had ?? []) {
      if (has.has(key)) continue
      const until = cameBack ? now + RETURN_MS : (last.until ?? now + (last.isNewsAgain ? 0 : HOVER_MS))
      if (until > now) has.set(key, { ...last, until })
      // Only what the server is about to send again keeps its toast.
      if (until <= now || (!cameBack && last.until === undefined)) shown.delete(idOf(list, key))
      if (until <= now || until !== last.until) changed = true
    }
    knownNow[list] = has
    if (!had) changed = true
  }
  return changed ? { opens, known: knownNow, shown } : before
}

/** Closes the toasts of these. They stay in Notifications, and stay known. */
export function close(before: Arrivals, ids: readonly string[]): Arrivals {
  if (!ids.some((id) => before.shown.has(id))) return before
  const shown = new Set(before.shown)
  for (const id of ids) shown.delete(id)
  return { ...before, shown }
}
