import { useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Switch } from '@/components/ui/switch'
import { addressOf } from '@/extensions/ExtensionList'
import { linesAbout, plainText } from '@/extensions/log'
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
  const list = useFollow(lines)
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
      <Card className="mt-4">
        {lines.length ? (
          <ol ref={list} className="max-h-[60dvh] min-h-40 overflow-auto p-4 font-mono text-[13px] leading-relaxed">
            {lines.map((line, i) => (
              <li key={i} className={`break-words whitespace-pre-wrap ${line.isError ? 'text-destructive' : ''}`}>
                <span className="mr-3 text-muted-foreground">{line.ts}</span>
                {plainText(line.row)}
              </li>
            ))}
          </ol>
        ) : (
          <Message title="Nothing logged lately">New messages appear here as they happen.</Message>
        )}
      </Card>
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

/** Keeps the newest line in view, unless you have scrolled up to read. */
function useFollow(lines: readonly unknown[]) {
  const list = useRef<HTMLOListElement>(null)
  const isAtEnd = useRef(true)
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    if (isAtEnd.current) element.scrollTop = element.scrollHeight
    const remember = () => (isAtEnd.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40)
    element.addEventListener('scroll', remember, { passive: true })
    return () => element.removeEventListener('scroll', remember)
  }, [lines])
  return list
}
