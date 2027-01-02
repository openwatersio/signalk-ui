import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { NOT_AN_ANSWER, ServerError } from '@/server/http'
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
  const { all, catalog } = usePlugins()
  const client = useQueryClient()
  const detail = useQuery(queries.detail(e.id))
  const [isFinding, setIsFinding] = useState(false)
  const refused = (why: string) =>
    toast.error(`Couldn’t ${e.installed ? 'update' : 'install'} ${e.name}`, { description: why })
  const start = (version: string) =>
    void mutateAsync({ name: e.id, version }).catch((error: Error) => refused(whyNot(error, catalog.isOffline)))
  /** What the server installs first, without asking, whether this is an install or an update. */
  const comesAlong = comingAlong(e, all, detail.data)
  /**
   * Asks the details before anything is installed, with a request of this press: one from before can be of another
   * version. Gives nothing, and says so, unless they answer for this plugin with what it requires. The server may
   * reach them when it installs, and then brings along what nobody was told of. It refuses one they don't know.
   */
  const find = async () => {
    setIsFinding(true)
    const asked = queries.detail(e.id)
    try {
      // Otherwise this would join a request that is already on its way.
      await client.cancelQueries({ queryKey: asked.queryKey })
      const answer: unknown = await client.fetchQuery({ ...asked, staleTime: 0 })
      const said = answer as Partial<StoreDetail> | null
      if (said?.name !== e.id || !Array.isArray(said.requires)) throw new ServerError(200, NOT_AN_ANSWER)
      return comingAlong(e, all, said as StoreDetail)
    } catch (error) {
      refused((error as Error).message)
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

/**
 * Why an install or update couldn't start. While Signal K can't reach the plugin store it answers a request to install
 * with the error of its own failed search, which says nothing to a person. What it says of anything else stays.
 */
export const whyNot = (error: Error, isOffline: boolean) =>
  isOffline && error instanceof ServerError && error.status === 500 ? 'This needs the internet.' : error.message
