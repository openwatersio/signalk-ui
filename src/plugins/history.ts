import type { HistoryProviders } from '@/server/types'
import type { Plugin } from './model'
import { addressOf } from './PluginList'

export interface HistoryProvider {
  id: string
  name: string
  isInstalled: boolean
  isDisabled: boolean
  page?: string
}

/** The plugins that can answer questions about the past, by the names people know them by. */
export function historyOf(data: HistoryProviders | undefined, installed: readonly Plugin[], isListKnown: boolean) {
  const named = (id: string): HistoryProvider => {
    const plugin = installed.find((e) => e.installed?.plugin?.id === id)
    // Without the list of what is installed, a warning about one that is beats silence about it.
    return {
      id,
      name: plugin?.name ?? id,
      isInstalled: !!plugin || !isListKnown,
      isDisabled: plugin?.installed?.state === 'off',
      page: plugin && addressOf(plugin)
    }
  }
  const isMissing = !!data?.configuredId && !data.configuredAvailable
  return {
    providers: (data?.ids ?? []).map(named),
    /** The one chosen has just started, or is about to, and the server gives it a moment before it counts as missing. */
    isStarting: !!data?.configuredId && data.configuredAvailable && !data.ids.length,
    /** The one answering now. */
    inUse: data?.defaultId ? named(data.defaultId) : undefined,
    /** The one chosen, when it isn't running. It may not be installed any more. */
    missing: isMissing ? named(data.configuredId!) : undefined
  }
}
