import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { needsRestartFor } from '@/app/waiting'
import { Card, Row } from '@/components/Card'
import { LogLines } from '@/components/LogLines'
import { Loaded } from '@/components/Message'
import { Page } from '@/components/Page'
import { SearchField } from '@/components/SearchField'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { useServerLog } from '@/server/connection'
import { queries, useClearLog, useRememberDebug, useSaveServerSettings, useSetDebug } from '@/server/queries'
import { ACCESS_LOGGING } from '@/settings/server'
import { SwitchSetting } from '@/settings/SwitchSetting'
import { BOAT_ADDRESS } from '@/settings/pages'

const enabledKeys = (debugEnabled?: string) => (debugEnabled ?? '').split(',').filter(Boolean)

export function ServerLogPage() {
  const log = useServerLog()
  const clear = useClearLog()
  const settings = useQuery(queries.serverSettings).data
  const save = useSaveServerSettings()
  const count = enabledKeys(useQuery(queries.debug).data?.debugEnabled).length
  return (
    <Page
      title="Server log"
      back={BOAT_ADDRESS}
      menu={
        <DropdownMenuItem
          onClick={() => clear.mutate(undefined, { onError: (problem) => toast.error(problem.message) })}
        >
          <Trash2 /> Clear the log
        </DropdownMenuItem>
      }
    >
      <Card>
        <Row
          to="/settings/server-log/detail"
          title="Debug logging"
          line={
            count ? `For ${count} ${count === 1 ? 'part' : 'parts'} of Signal K` : 'Useful when reporting a problem'
          }
        />
        <SwitchSetting
          {...ACCESS_LOGGING}
          checked={settings?.options.accessLogging !== false}
          disabled={!settings || save.isPending}
          onChange={(accessLogging) =>
            // Awaited, because the callbacks of mutate are dropped when someone leaves the page before it has answered.
            void save.mutateAsync({ options: { accessLogging } }).then(
              () => needsRestartFor('Server log'),
              (problem: Error) => toast.error('Couldn’t change it', { description: problem.message })
            )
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
    <Page title="Debug logging" back="/settings/server-log">
      <Card>
        <Row
          title="Keep logging after a restart"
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
      <Loaded query={keys} what="the parts of Signal K">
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
