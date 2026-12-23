import { useState } from 'react'
import { useVessels } from '@/server/connection'
import type { Item } from './model'
import { useBoatData } from './useBoatData'
import { SELF, type Vessel } from './vessels'

/** Something as it was at one moment, in milliseconds. */
interface Held<T> {
  data: T
  at: number
}

/** What is held still while Data is paused. */
interface Pause {
  at: number
  /** Each vessel's data, by its context. */
  items: ReadonlyMap<string, Held<readonly Item[]>>
  vessels?: readonly Vessel[]
}

/** Held values with today's metadata, so a name, limit or unit that changes while paused shows. Only values are held. */
export function withMeta(held: readonly Item[], live: readonly Item[]): readonly Item[] {
  const metas = new Map(live.map((item) => [item.path, item.meta]))
  let isSame = true
  const items = held.map((item) => {
    if (!metas.has(item.path) || metas.get(item.path) === item.meta) return item
    isSame = false
    return { ...item, meta: metas.get(item.path) }
  })
  return isSame ? held : items
}

/**
 * One vessel's data, your own boat's and the list of others, live or held still. All of it is held at once, so moving
 * around while paused shows one moment. Another vessel's data is only read once it's opened, so one opened while paused
 * is held from then on, and `heldAt` says when that was.
 *
 * It's kept by the page, so leaving Data ends it.
 */
export function usePausableData(context: string) {
  const own = useBoatData()
  const shown = useBoatData(context)
  const vessels = useVessels()
  const [pause, setPause] = useState<Pause>()

  // What isn't what the server says now can't be held as if it were. It is once the server has answered.
  const add = (pause: Pause): Pause => {
    // The moment it was held, kept from the first render that has it.
    // oxlint-disable-next-line react/purity
    const now = Date.now()
    const items = new Map(pause.items)
    for (const [key, { items: data, isCurrent }] of [
      [SELF, own],
      [context, shown]
    ] as const)
      if (!items.has(key) && isCurrent && data.length) items.set(key, { data, at: now })
    const list = pause.vessels ?? (vessels.isCurrent ? vessels.data : undefined)
    return items.size === pause.items.size && list === pause.vessels ? pause : { ...pause, items, vessels: list }
  }
  const next = pause && add(pause)
  if (next !== pause) setPause(next)

  const holding = (key: string, live: typeof own) => {
    if (!pause) return live
    const held = pause.items.get(key)
    if (held) return { ...live, items: withMeta(held.data, live.items), isPending: false, error: null }
    return {
      ...live,
      items: [],
      isPending: live.isPending || (!live.error && !live.isCurrent)
    }
  }
  return {
    own: holding(SELF, own),
    shown: holding(context, shown),
    vessels: pause ? pause.vessels : vessels.data,
    /** When Data was paused, if it is. */
    pausedAt: pause?.at,
    /** When what's shown of this vessel is from, which is later for one opened while paused. */
    heldAt: pause?.items.get(context)?.at,
    /** Whether a path has arrived since. */
    isNew: (path: string) => !!pause && shown.items.some((item) => item.path === path),
    pause: () => setPause(add({ at: Date.now(), items: new Map() })),
    resume: () => setPause(undefined)
  }
}
