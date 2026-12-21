import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { connection, useLiveData } from '@/server/connection'
import { queries } from '@/server/queries'

/** The boat's data, kept current. Reading it starts live updates; they stop when no page is reading. */
export function useBoatData() {
  const tree = useQuery(queries.selfData)
  useEffect(() => {
    if (tree.data) connection.loadData(tree.data)
  }, [tree.data])
  const items = useLiveData()
  return { items, isPending: tree.isPending && !items.length, error: tree.error, refetch: tree.refetch }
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
