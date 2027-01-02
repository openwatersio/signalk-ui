import { useQuery } from '@tanstack/react-query'
import { queries } from '@/server/queries'
import { usePlugins } from './usePlugins'
import { historyOf } from './history'
import { compareVersions } from './versions'

/** The first Signal K that says which plugins keep history, test versions of it included. */
const SAYS_SINCE = '2.31.0-0'

/** False for a server too old to say. True until its version is known. */
export const canChooseHistory = (version?: string) => !version || compareVersions(version, SAYS_SINCE) >= 0

export const useCanChooseHistory = () => canChooseHistory(useQuery(queries.version).data)

/** The plugins that can answer questions about the past, by the names people know them by. */
export function useHistoryProviders() {
  const { data } = useQuery(queries.history)
  const { installed, isPending, error } = usePlugins()
  return {
    /** False until the server has said. */
    isKnown: !!data,
    ...historyOf(data, installed, !isPending && !error)
  }
}
