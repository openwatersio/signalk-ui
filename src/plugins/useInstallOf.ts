import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ServerError } from '@/server/http'
import { queries, useInstall } from '@/server/queries'
import type { Named, StoreDetail } from '@/server/types'
import type { Plugin } from './model'
import { usePlugins } from './usePlugins'

const idOf = (named: Named) => (typeof named === 'string' ? named : named.name)

/**
 * The plugins this one names. Its details always say, and an install goes by them. The list of all plugins mostly
 * leaves them out, so it only stands in while the details haven't answered, or for a plugin they don't know.
 */
const namedBy = (e: Plugin, detail?: StoreDetail) => ({
  requires: detail?.requires?.map(idOf) ?? e.requires,
  recommends: detail?.recommends?.map(idOf) ?? e.recommends
})

export const useNamedBy = (e: Plugin) => namedBy(e, useQuery(queries.detail(e.id)).data)

/**
 * What the server installs first. Whether one is installed comes from the list of what is, as the server decides it:
 * the details keep what they said of it when they were made.
 */
const comingAlong = (e: Plugin, all: Plugin[], detail?: StoreDetail) =>
  namedBy(e, detail)
    .requires.map((id) => all.find((other) => other.id === id) ?? { id, name: id, installed: undefined })
    .filter((other) => !other.installed)

/** Says so when the server refuses. What goes wrong later, while npm works, shows on the plugin's page. */
export function useInstallOf(e: Plugin) {
  const { mutateAsync, isPending } = useInstall()
  const { all } = usePlugins()
  const client = useQueryClient()
  const detail = useQuery(queries.detail(e.id))
  const [isFinding, setIsFinding] = useState(false)
  const refused = (error: Error) =>
    toast.error(`Couldn’t ${e.installed ? 'update' : 'install'} ${e.name}`, { description: error.message })
  const start = (version: string) => void mutateAsync({ name: e.id, version }).catch(refused)
  /** What the server installs first, without asking, whether this is an install or an update. */
  const comesAlong = comingAlong(e, all, detail.data)
  /**
   * Asks the details again before anything is installed, since what they said a while ago can be of another version.
   * Gives nothing, and says so, when they don't answer: the server would go by them and install what nobody was told of.
   */
  const find = async () => {
    setIsFinding(true)
    try {
      return comingAlong(e, all, await client.fetchQuery({ ...queries.detail(e.id), staleTime: 0 }))
    } catch (error) {
      // They don't know a plugin that the catalog doesn't have. The server refuses to install such a one anyway.
      if (error instanceof ServerError && error.status === 404) return comingAlong(e, all)
      refused(error as Error)
      return undefined
    } finally {
      setIsFinding(false)
    }
  }
  return { start, isPending, isFinding, comesAlong, find }
}

/** For the question asked before installing. */
export const alongWith = (others: { name: string }[]) =>
  `It needs ${new Intl.ListFormat('en').format(others.map((o) => o.name))}, which ${others.length > 1 ? 'are' : 'is'} installed with it.`
