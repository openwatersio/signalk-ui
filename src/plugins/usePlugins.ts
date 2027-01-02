import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ServerError } from '@/server/http'
import { queries } from '@/server/queries'
import { browse } from './catalog'
import { SERVER_PACKAGE, isPlugin, listPlugins, withStatuses, type Plugin } from './model'
import type { ServerPlugin, Status, Store, Webapp } from '@/server/types'

// While npm is working the server sends events, but a missed one would leave "Installing…" up forever.
const WATCH_MS = 5000

/** Keeps the last answer, for everything on the page that asks with the same arguments. */
function shared<A extends unknown[], T>(make: (...args: A) => T) {
  let last: { args: A; made: T } | undefined
  return (...args: A) => {
    if (!last || args.some((arg, i) => arg !== last!.args[i])) last = { args, made: make(...args) }
    return last.made
  }
}

// Several parts of every page read these at once. The list takes a while to make, so they share one, and it is only
// made again when a package changes, not each time a plugin or connection says how it is doing.
const listOf = shared((plugins?: ServerPlugin[], webapps?: Webapp[], store?: Store, server?: string) =>
  listPlugins({ plugins, webapps, store, server })
)
const listsOf = shared((list: Plugin[], statuses?: Status[]) => {
  const all = withStatuses(list, statuses)
  return { all, installed: all.filter((e) => e.installed), changed: all.filter((e) => e.change) }
})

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
  const server = useQuery(queries.version)
  return {
    ...listsOf(listOf(plugins.data, webapps.data, store.data, server.data), statuses.data),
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
  return { plugin: all.find((e) => e.id === id && isPlugin(e)), ...rest }
}

/** How far Signal K's own update is, which the store lists among the plugins being changed. */
export const useServerChange = () => usePlugins().all.find((e) => e.id === SERVER_PACKAGE)?.change

export function useCatalog() {
  const plugins = usePlugins()
  const all = useMemo(() => plugins.all.filter(isPlugin), [plugins.all])
  return { ...plugins, all, ...useMemo(() => browse(all), [all]) }
}
