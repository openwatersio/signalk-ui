import { useState } from 'react'
import { useParams } from 'react-router'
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
import { useSavePlugin } from '@/server/queries'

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
        {e.installed?.plugin && <MoreDetail plugin={e.installed.plugin} />}
      </Card>
      <LogLines lines={lines} className="mt-4" />
    </Page>
  )
}

function MoreDetail({ plugin }: { plugin: NonNullable<NonNullable<Extension['installed']>['plugin']> }) {
  const save = useSavePlugin(plugin.id)
  return (
    <Row
      title="Record more detail"
      line="Useful when reporting a problem"
      htmlFor="debug"
      end={
        <Switch
          id="debug"
          checked={!!plugin.data?.enableDebug}
          disabled={save.isPending}
          onCheckedChange={(enableDebug) => save.mutate({ ...plugin.data, enableDebug })}
        />
      }
    />
  )
}
