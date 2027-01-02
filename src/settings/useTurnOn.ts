import { toast } from 'sonner'
import { useSavePlugin } from '@/server/queries'
import type { ServerPlugin } from '@/server/types'

export function useTurnOn(plugin: ServerPlugin) {
  const save = useSavePlugin(plugin.id)
  const set = async (enabled: boolean) => {
    const options = { ...plugin.data, enabled }
    // A plugin can save null for its settings, which is none, as it is to the list's "Needs setup".
    if (enabled && options.configuration == null) {
      // Many plugins crash when started without any settings, so a first start gets the defaults.
      const { startingConfiguration } = await import('./defaults')
      const { configuration, isComplete } = startingConfiguration(plugin.schema)
      if (!isComplete) {
        toast.error('Fill in the settings first', {
          description: 'This plugin needs a few details before it can start.'
        })
        return
      }
      options.configuration = configuration
    }
    save.mutate(options, { onError: (error) => toast.error('Couldn’t save', { description: error.message }) })
  }
  return {
    isOn: save.isPending ? !!save.variables.enabled : !!plugin.data?.enabled,
    isPending: save.isPending,
    set: (enabled: boolean) => void set(enabled)
  }
}
