import { useMemo, useState } from 'react'
import { useVessels } from '@/server/connection'
import type { Item } from './model'
import { useBoatData } from './useBoatData'
import { SELF, type Vessel } from './vessels'

/** What is held still while Data is paused. */
interface Pause {
  /** Each vessel's data, by its context. */
  items: ReadonlyMap<string, readonly Item[]>
  vessels?: readonly Vessel[]
}

const isNotification = (path: string) => path.startsWith('notifications.')

/**
 * The held values, with what doesn't wait: metadata, so a name, limit or unit that changes shows, and notifications,
 * which Signal K also keeps among the data.
 */
export function holdValues(held: readonly Item[], live: readonly Item[]): readonly Item[] {
  const metas = new Map(live.map((item) => [item.path, item.meta]))
  return [
    ...held
      .filter((item) => !isNotification(item.path))
      .map((item) => (metas.has(item.path) ? { ...item, meta: metas.get(item.path) } : item)),
    ...live.filter((item) => isNotification(item.path))
  ]
}

/**
 * One vessel's data, your own boat's and the list of others, live or held still. All of it is held at once, so moving
 * around while paused shows one moment. Another vessel's data is only read once it's opened, so one opened while paused
 * is held from then on.
 *
 * It's kept by the page, so leaving Data ends it.
 */
export function usePausableData(context: string) {
  const own = useBoatData()
  const shown = useBoatData(context)
  const vessels = useVessels()
  const [pause, setPause] = useState<Pause>()

  // Only what is current can be held, or an old value would be held as if it were from now.
  const add = (pause: Pause): Pause => {
    const items = new Map(pause.items)
    for (const [key, { items: held, isCurrent }] of [
      [SELF, own],
      [context, shown]
    ] as const)
      if (!items.has(key) && isCurrent) items.set(key, held)
    const list = pause.vessels ?? (vessels.isCurrent ? vessels.data : undefined)
    return items.size === pause.items.size && list === pause.vessels ? pause : { ...pause, items, vessels: list }
  }
  const next = pause && add(pause)
  if (next !== pause) setPause(next)

  return {
    own: useHeld(pause, SELF, own),
    shown: useHeld(pause, context, shown),
    vessels: pause?.vessels ?? vessels.data,
    /** Whether what's shown is current, and so can be held. */
    canPause: own.isCurrent && shown.isCurrent && vessels.isCurrent,
    isPaused: !!pause,
    /** Whether a path has arrived since. */
    isNew: (path: string) => !!pause && shown.items.some((item) => item.path === path),
    pause: () => setPause(add({ items: new Map() })),
    resume: () => setPause(undefined)
  }
}

/** A vessel's data as it's held, or still being read when it was opened while paused. */
function useHeld(pause: Pause | undefined, context: string, live: ReturnType<typeof useBoatData>) {
  const held = pause?.items.get(context)
  const items = useMemo(
    () => (!pause ? live.items : held ? holdValues(held, live.items) : []),
    [pause, held, live.items]
  )
  if (!pause) return live
  return held
    ? { ...live, items, isPending: false, error: null }
    : { ...live, items, isPending: live.isPending || !live.error }
}
