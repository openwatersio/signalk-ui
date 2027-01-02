import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { connection, useLiveData } from '@/server/connection'
import { queries } from '@/server/queries'
import { useActiveUnits } from './unitPresets'
import { formatNumber } from './units'
import { SELF } from './vessels'

/**
 * A vessel's data, your own unless it says otherwise. Reading it starts live updates; they stop when no page is reading.
 * A page that shows only some values names their `paths`, and only those are kept current. The rest of `items` is as
 * the server had it when the whole was last read, which is every half minute, so that is how soon a value the boat
 * starts to report is found. `isCurrent` is then about those paths alone.
 */
export function useBoatData(context = SELF, paths?: readonly string[]) {
  const query = queries.vesselData(context)
  const tree = useQuery({ ...query, queryFn: () => connection.feed(context).loadFrom(query.read) })
  useEffect(() => {
    if (tree.data) connection.feed(context).load(tree.data)
  }, [context, tree.data])
  const { data: items, isCurrent } = useLiveData(context, paths)
  return {
    items,
    name: tree.data?.name,
    isPending: tree.isPending && !items.length,
    /** Whether all of it has arrived and is what the server says now. */
    isCurrent,
    /** The whole of it has been read, or couldn't be. Live updates can arrive before that, with only part of it. */
    isRead: !tree.isPending,
    /** It was read since this page opened, or has been kept current, and isn't being read again. */
    isFresh: !tree.isFetching && (isCurrent || tree.isFetchedAfterMount),
    error: tree.error,
    refetch: tree.refetch
  }
}

/**
 * Keeps these paths of your own boat current while the page shows them, or all of them when none are named. Says
 * whether they are what the server says now.
 */
export const useFollowing = (paths?: readonly string[]) => useLiveData(SELF, paths).isCurrent

/** Turns meters into the unit you see distances in, once it's known. */
export function useDistance() {
  const active = useActiveUnits()
  const definitions = useQuery(queries.unitDefinitions)
  const { targetUnit, symbol } = active.categories.distance ?? {}
  const formula = targetUnit ? definitions.data?.m?.conversions[targetUnit]?.formula : undefined
  const isReady = active.isFetched && definitions.isFetched
  // Without the preference's own number of decimals, which can show everything nearby as 0.0.
  return (meters: number) => (isReady ? formatNumber(Math.round(meters), { formula, symbol }, 'm') : undefined)
}

/** The time, moved on every few seconds, so "how long ago" stays true. */
export function useNow(everyMs = 5000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(timer)
  }, [everyMs])
  return now
}
