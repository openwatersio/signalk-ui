import { toast } from 'sonner'
import { useInstall } from '@/server/queries'
import type { Extension } from './model'
import { useExtensions } from './useExtensions'

/** Says so when the server refuses. What goes wrong later, while npm works, shows on the extension's page. */
export function useInstallOf(e: Extension) {
  const { mutateAsync, isPending } = useInstall()
  const { all } = useExtensions()
  const start = (version: string) =>
    void mutateAsync({ name: e.id, version }).catch((error: Error) =>
      toast.error(`Couldn’t ${e.installed ? 'update' : 'install'} ${e.name}`, { description: error.message })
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
