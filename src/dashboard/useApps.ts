import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { queries } from '@/server/queries'
import { buildApps } from './model'

/** The installed apps. Undefined until the server has answered. */
export function useApps() {
  const query = useQuery(queries.webapps)
  const apps = useMemo(() => query.data && buildApps(query.data), [query.data])
  return { ...query, data: apps }
}
