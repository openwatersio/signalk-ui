import { useState } from 'react'
import { useParams } from 'react-router'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { LogLines } from '@/components/LogLines'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Switch } from '@/components/ui/switch'
import { addressOf } from '@/extensions/ExtensionList'
import { linesAbout } from '@/extensions/log'
import type { Extension } from '@/extensions/model'
import { useExtension } from '@/extensions/useExtensions'
import { useServerLog } from '@/server/connection'
import { useQuery } from '@tanstack/react-query'
import { queries, useSavePlugin } from '@/server/queries'

export function LogPage() {
  const id = useParams().id!
  const { extension, isPending } = useExtension(id)
  if (!extension?.installed)
    return (
      <Page back="/extensions">{isPending ? <Loading /> : <Message title="This extension isn’t installed" />}</Page>
    )
  return <Log extension={extension} />
}

function Log({ extension: e }: { extension: Extension }) {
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
        {e.installed?.plugin && <Recording plugin={e.installed.plugin} />}
      </Card>
      <LogLines lines={lines} className="mt-4" />
    </Page>
  )
}

/** What the server records for a plugin, beyond what it logs anyway. */
function Recording({ plugin }: { plugin: NonNullable<NonNullable<Extension['installed']>['plugin']> }) {
  const save = useSavePlugin(plugin.id)
  // The server keeps no extension's data log while this is off, whatever the extension's own switch says.
  const isAllowed = useQuery(queries.serverSettings).data?.options.enablePluginLogging !== false
  const set = (options: { enableDebug: boolean } | { enableLogging: boolean }) =>
    save.mutate(
      { ...plugin.data, ...options },
      { onError: (error) => toast.error('Couldn’t save', { description: error.message }) }
    )
  return (
    <>
      <Row
        title="Record more detail"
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
      <Row
        title="Keep a data log"
        line={isAllowed ? 'Hourly files that can fill the disk' : 'Turned off in the server’s settings'}
        htmlFor="data-log"
        end={
          <Switch
            id="data-log"
            checked={isAllowed && !!plugin.data?.enableLogging}
            disabled={save.isPending || !isAllowed}
            onCheckedChange={(enableLogging) => set({ enableLogging })}
          />
        }
      />
    </>
  )
}
