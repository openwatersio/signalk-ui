import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { LogLines } from '@/components/LogLines'
import { Loaded } from '@/components/Message'
import { Page } from '@/components/Page'
import { SearchField } from '@/components/SearchField'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { useServerLog } from '@/server/connection'
import { queries, useClearLog, useRememberDebug, useSetDebug } from '@/server/queries'

const enabledKeys = (debugEnabled?: string) => (debugEnabled ?? '').split(',').filter(Boolean)

export function ServerLogPage() {
  const log = useServerLog()
  const clear = useClearLog()
  const count = enabledKeys(useQuery(queries.debug).data?.debugEnabled).length
  return (
    <Page
      title="Server log"
      back="/settings/server"
      menu={
        <>
          <DropdownMenuItem
            onClick={() => clear.mutate(undefined, { onError: (problem) => toast.error(problem.message) })}
          >
            <Trash2 /> Clear the log
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      }
    >
      <Card>
        <Row
          to="/settings/server/log/detail"
          title="Record more detail"
          line={
            count ? `For ${count} ${count === 1 ? 'part' : 'parts'} of Signal K` : 'Useful when reporting a problem'
          }
        />
      </Card>
      <LogLines lines={log} className="mt-4" />
    </Page>
  )
}

/** Debug output, named the way the server names it, such as signalk-server:api:course. */
export function DebugPage() {
  const keys = useQuery(queries.debugKeys)
  const debug = useQuery(queries.debug).data
  const set = useSetDebug()
  const remember = useRememberDebug()
  const [find, setFind] = useState('')
  const enabled = enabledKeys(debug?.debugEnabled)
  const failed = (problem: Error) => toast.error('Couldn’t change it', { description: problem.message })
  return (
    <Page title="Record more detail" back="/settings/server/log">
      <Card>
        <Row
          title="Keep recording after a restart"
          htmlFor="remember"
          end={
            <Switch
              id="remember"
              checked={!!debug?.rememberDebug}
              disabled={!debug || remember.isPending}
              onCheckedChange={(value) => remember.mutate(value, { onError: failed })}
            />
          }
        />
      </Card>
      <div className="mt-6 mb-4">
        <SearchField label="Search" value={find} onChange={setFind} />
      </div>
      <Loaded query={keys} what="what can be recorded">
        {(list) => {
          // Ones turned on by hand may not be known to the server yet.
          const all = [...new Set([...enabled, ...list])].filter((k) => k.toLowerCase().includes(find.toLowerCase()))
          return (
            <Card>
              {all.toSorted().map((key, i) => (
                <Row
                  key={key}
                  title={<span className="font-mono text-sm">{key}</span>}
                  htmlFor={`debug-${i}`}
                  end={
                    <Switch
                      id={`debug-${i}`}
                      checked={enabled.includes(key)}
                      disabled={!debug || set.isPending}
                      onCheckedChange={(on) =>
                        set.mutate(on ? [...enabled, key] : enabled.filter((k) => k !== key), { onError: failed })
                      }
                    />
                  }
                />
              ))}
            </Card>
          )
        }}
      </Loaded>
    </Page>
  )
}
