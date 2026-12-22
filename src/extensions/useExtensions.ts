import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { queries } from '@/server/queries'
import { browse } from './catalog'
import { buildExtensions } from './model'

// While npm is working the server sends events, but a missed one would leave "Installing…" up forever.
const WATCH_MS = 5000

/** Every extension the server knows about, installed or not. Installed ones arrive first and don't need the internet. */
export function useExtensions() {
  const plugins = useQuery(queries.plugins)
  const webapps = useQuery(queries.webapps)
  const store = useQuery({
    ...queries.store,
    refetchInterval: ({ state }) =>
      state.data?.installing.some((e) => e.isInstalling || e.isRemoving || e.isWaiting) ? WATCH_MS : false
  })
  const statuses = useQuery(queries.statuses)
  const all = useMemo(
    () =>
      buildExtensions({
        plugins: plugins.data,
        webapps: webapps.data,
        store: store.data,
        statuses: statuses.data
      }),
    [plugins.data, webapps.data, store.data, statuses.data]
  )
  return {
    all,
    installed: useMemo(() => all.filter((e) => e.installed), [all]),
    changed: useMemo(() => all.filter((e) => e.change), [all]),
    isPending: plugins.isPending || webapps.isPending,
    error: plugins.error ?? webapps.error,
    catalog: {
      isPending: store.isPending,
      isOffline: store.isError || store.data?.storeAvailable === false,
      retry: () => void store.refetch()
    }
  }
}

export function useExtension(id: string) {
  const { all, ...rest } = useExtensions()
  return { extension: all.find((e) => e.id === id), ...rest }
}

export function useCatalog() {
  const extensions = useExtensions()
  return { ...extensions, ...useMemo(() => browse(extensions.all), [extensions.all]) }
}
