import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ServerError } from '@/server/http'
import { queries } from '@/server/queries'
import { browse } from './catalog'
import { buildPlugins } from './model'

// While npm is working the server sends events, but a missed one would leave "Installing…" up forever.
const WATCH_MS = 5000

/** Every plugin the server knows about, installed or not. Installed ones arrive first and don't need the internet. */
export function usePlugins({ kept = false } = {}) {
  // `kept` goes by what the server last said about its plugins. This reader then asks only when it has said nothing yet.
  const plugins = useQuery({ ...queries.plugins, ...(kept && { staleTime: Infinity }) })
  const webapps = useQuery(queries.webapps)
  const store = useQuery({
    ...queries.store,
    refetchInterval: ({ state }) =>
      state.data?.installing.some((e) => e.isInstalling || e.isRemoving || e.isWaiting) ? WATCH_MS : false
  })
  const statuses = useQuery(queries.statuses)
  const all = useMemo(
    () =>
      buildPlugins({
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
      /**
       * Signal K couldn't say what is in the store. Without the internet it can, and with its store turned off there is
       * nothing to say.
       */
      error: store.data || (store.error instanceof ServerError && store.error.status === 404) ? null : store.error,
      isOffline: store.isError || store.data?.storeAvailable === false,
      retry: () => void store.refetch()
    }
  }
}

export function usePlugin(id: string) {
  const { all, ...rest } = usePlugins()
  return { plugin: all.find((e) => e.id === id), ...rest }
}

export function useCatalog() {
  const plugins = usePlugins()
  return { ...plugins, ...useMemo(() => browse(plugins.all), [plugins.all]) }
}
