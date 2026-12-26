import { useQuery } from '@tanstack/react-query'
import { queries } from '@/server/queries'
import { addressOf } from './PluginList'
import { usePlugins } from './usePlugins'
import { compareVersions } from './versions'

/** The first Signal K that says which plugins keep history, test versions of it included. */
const SAYS_SINCE = '2.31.0-0'

/** False for a server too old to say. True until its version is known. */
export function useCanChooseHistory() {
  const version = useQuery(queries.version).data
  return !version || compareVersions(version, SAYS_SINCE) >= 0
}

/** The plugins that can answer questions about the past, by the names people know them by. */
export function useHistoryProviders() {
  const { data } = useQuery(queries.history)
  const { installed, isPending, error } = usePlugins()
  const named = (id: string) => {
    const plugin = installed.find((e) => e.installed?.plugin?.id === id)
    // Without the list of what is installed, a warning about one that is beats silence about it.
    const state = plugin?.installed?.state
    return {
      id,
      name: plugin?.name ?? id,
      isInstalled: !!plugin || isPending || !!error,
      isDisabled: state === 'off',
      page: plugin && addressOf(plugin)
    }
  }
  const isMissing = !!data?.configuredId && !data.configuredAvailable
  return {
    /** False until the server has said. */
    isKnown: !!data,
    providers: (data?.ids ?? []).map(named),
    /** The one chosen has just started, or is about to, and the server gives it a moment before it counts as missing. */
    isStarting: !!data?.configuredId && data.configuredAvailable && !data.ids.length,
    /** The one answering now. */
    inUse: data?.defaultId ? named(data.defaultId) : undefined,
    /** The one chosen, when it isn't running. It may not be installed any more. */
    missing: isMissing ? named(data.configuredId!) : undefined
  }
}
