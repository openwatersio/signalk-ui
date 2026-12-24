import { useMutationState } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useInstall } from '@/server/queries'
import { hasUpdate, type Addon } from './model'
import { useAddons } from './useAddons'

/** Add-ons with a newer version, and the way to install it. The server takes them one after another. */
export function useUpdates() {
  const { installed, catalog } = useAddons()
  const { mutateAsync: install } = useInstall()
  const starting = useMutationState({
    filters: { mutationKey: ['install'], status: 'pending' },
    select: (mutation) => (mutation.state.variables as { name: string }).name
  })
  const available = installed.filter(hasUpdate)
  /** Says once which the server refused, however many there were. */
  const start = async (addons: Addon[]) => {
    const results = await Promise.allSettled(addons.map((e) => install({ name: e.id, version: e.installed!.update! })))
    const refused = results.flatMap((result, i) =>
      result.status === 'rejected' ? [{ name: addons[i]!.name, why: (result.reason as Error).message }] : []
    )
    const [first, ...others] = refused
    if (!first) return
    toast.error(`Couldn’t update ${first.name}${others.length ? ` and ${others.length} more` : ''}`, {
      description: first.why
    })
  }
  return {
    available,
    /** Also the ones being updated, or waiting for a restart. */
    all: installed.filter((e) => hasUpdate(e) || e.change?.kind === 'update'),
    isStarting: (e: Addon) => starting.includes(e.id),
    update: (e: Addon) => void start([e]),
    updateAll: () => void start(available.filter((e) => !starting.includes(e.id))),
    catalog
  }
}
