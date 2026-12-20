import { useMutationState } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useInstall } from '@/server/queries'
import { hasUpdate, type Extension } from './model'
import { useExtensions } from './useExtensions'

/** Extensions with a newer version, and the way to install it. The server takes them one after another. */
export function useUpdates() {
  const { installed, catalog } = useExtensions()
  const { mutateAsync: install } = useInstall()
  const starting = useMutationState({
    filters: { mutationKey: ['install'], status: 'pending' },
    select: (mutation) => (mutation.state.variables as { name: string }).name
  })
  const available = installed.filter(hasUpdate)
  const update = (e: Extension) =>
    void install({ name: e.id, version: e.installed!.update! }).catch((error: Error) =>
      toast.error(`Couldn’t update ${e.name}`, { description: error.message })
    )
  return {
    available,
    /** Also the ones being updated, or waiting for a restart. */
    all: installed.filter((e) => hasUpdate(e) || e.change?.kind === 'update'),
    isStarting: (e: Extension) => starting.includes(e.id),
    update,
    updateAll: () => available.filter((e) => !starting.includes(e.id)).forEach(update),
    catalog
  }
}
