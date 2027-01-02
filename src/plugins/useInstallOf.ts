import { ServerError } from '@/server/http'
import { toast } from 'sonner'
import { useInstall } from '@/server/queries'
import type { Plugin } from './model'
import { usePlugins } from './usePlugins'

/** Says so when the server refuses. What goes wrong later, while npm works, shows on the plugin's page. */
export function useInstallOf(e: Plugin) {
  const { mutateAsync, isPending } = useInstall()
  const { all, catalog } = usePlugins()
  const start = (version: string) =>
    void mutateAsync({ name: e.id, version }).catch((error: Error) =>
      toast.error(`Couldn’t ${e.installed ? 'update' : 'install'} ${e.name}`, {
        description: whyNot(error, catalog.isOffline)
      })
    )
  /** What the server installs first, without asking, whether this is an install or an update. */
  const comesAlong = e.requires
    .map((id) => all.find((other) => other.id === id) ?? { id, name: id, installed: undefined })
    .filter((other) => !other.installed)
  return { start, isPending, comesAlong }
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
