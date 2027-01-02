import { useState } from 'react'
import { useParams } from 'react-router'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { LogLines } from '@/components/LogLines'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Switch } from '@/components/ui/switch'
import { addressOf } from '@/plugins/PluginList'
import { linesAbout } from '@/plugins/log'
import type { Plugin } from '@/plugins/model'
import { usePlugin } from '@/plugins/usePlugins'
import { useServerLog } from '@/server/connection'
import { useQuery } from '@tanstack/react-query'
import { queries, useSavePlugin } from '@/server/queries'

export function LogPage() {
  const id = useParams().id!
  const { plugin, isPending } = usePlugin(id)
  if (!plugin?.installed)
    return <Page back="/plugins">{isPending ? <Loading /> : <Message title="Not installed" />}</Page>
  return <Log plugin={plugin} />
}

function Log({ plugin: e }: { plugin: Plugin }) {
  const [everything, setEverything] = useState(false)
  const log = useServerLog()
  const lines = everything ? log : linesAbout(log, e)
  return (
    <Page title={`${e.name} log`} back={addressOf(e)}>
      <Card>
        <Row
          title="Show the whole server log"
          htmlFor="everything"
          end={<Switch id="everything" checked={everything} onCheckedChange={setEverything} />}
        />
        {/* The server takes no options for one that can't run, so these could only fail. */}
        {e.installed?.plugin && !e.installed.cantRun && <Recording plugin={e.installed.plugin} />}
      </Card>
      <LogLines lines={lines} className="mt-4" />
    </Page>
  )
}

/** What the server records for a plugin, beyond what it logs anyway. */
function Recording({ plugin }: { plugin: NonNullable<NonNullable<Plugin['installed']>['plugin']> }) {
  const save = useSavePlugin(plugin.id)
  // The server keeps no plugin's data log while this is off, whatever the plugin's own switch says.
  // Until it has answered, the switch waits.
  const { data: settings } = useQuery(queries.serverSettings)
  const isAllowed = settings?.options.enablePluginLogging !== false
  const set = (options: { enableDebug: boolean } | { enableLogging: boolean }) =>
    save.mutate(
      { ...plugin.data, ...options },
      { onError: (error) => toast.error('Couldn’t save', { description: error.message }) }
    )
  return (
    <>
      <Row
        title="Debug logging"
        line="Useful when reporting a problem"
        htmlFor="debug"
        end={
          <Switch
            id="debug"
            checked={!!plugin.data?.enableDebug}
            disabled={save.isPending}
            onCheckedChange={(enableDebug) => set({ enableDebug })}
          />
        }
      />
      {/* Signal K writes the data log for Node.js plugins only, in src/interfaces/plugins.ts. Its route for a WebAssembly
          plugin's options, in src/wasm/loader/plugin-routes.ts, answers that it saved and drops this one. */}
      {plugin.type !== 'wasm' && (
        <Row
          title="Keep a data log"
          line={isAllowed ? 'Hourly files that can fill the disk' : 'Disabled in Settings › Data logs'}
          htmlFor="data-log"
          end={
            <Switch
              id="data-log"
              checked={isAllowed && !!plugin.data?.enableLogging}
              disabled={save.isPending || !settings || !isAllowed}
              onCheckedChange={(enableLogging) => set({ enableLogging })}
            />
          }
        />
      )}
    </>
  )
}
