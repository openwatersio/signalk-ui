import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Spinner } from '@/components/Message'
import { ActionText } from '@/components/ActionText'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { isRestoring, queries, useCheckBackup, useRestore } from '@/server/queries'
import { BOAT_ADDRESS } from '@/settings/pages'

const describe = (name: string) => CONTENTS[name.replace(/\/$/, '')]

/** What the files at the top of a backup hold, for the ones people will recognize. */
const CONTENTS: Record<string, string> = {
  'settings.json': 'Server options and connections',
  'security.json': 'Users, devices and security',
  'security-secret.key': 'The key that keeps people signed in',
  'baseDeltas.json': 'The boat’s details',
  'defaults.json': 'The boat’s details, as older versions keep them',
  'priorities.json': 'Source priority',
  'plugin-config-data': 'Plugin settings',
  'appstore-cache': 'The plugin store’s list, saved for use offline',
  serverState: 'Things Signal K remembers between restarts',
  'package.json': 'Which plugins and apps are installed',
  node_modules: 'Plugins and apps themselves',
  applicationData: 'Apps’ saved data',
  resources: 'Routes, waypoints and other resources',
  unitpreferences: 'Unit presets and other unit settings'
}

export function BackupsPage() {
  const [withPlugins, setWithPlugins] = useState(false)
  return (
    <Page title="Backups" back={BOAT_ADDRESS}>
      <Section title="Back up" description="Keep it somewhere other than the computer Signal K runs on.">
        <Card>
          <Row
            title="Include plugins and apps"
            line="Larger, but saves reinstalling them"
            htmlFor="with-plugins"
            end={<Switch id="with-plugins" checked={withPlugins} onCheckedChange={setWithPlugins} />}
          />
          <div className="flex justify-end p-4 pt-2">
            <ButtonLink href={`/skServer/backup?includePlugins=${withPlugins}`} download>
              <Download /> Download a backup
            </ButtonLink>
          </div>
        </Card>
      </Section>
      <Restore />
    </Page>
  )
}

function Restore() {
  const input = useRef<HTMLInputElement>(null)
  const check = useCheckBackup()
  const restore = useRestore()
  const status = useQuery(queries.restore).data
  const [chosen, setChosen] = useState<string[]>([])
  const contents = check.data
  // One can go on though its answer was lost. Its end alone doesn't say so, since that can be an earlier one's.
  const [hasRun, setHasRun] = useState(false)
  if (isRestoring(status) && !hasRun) setHasRun(true)
  const isStarted = restore.isSuccess || hasRun
  const isDone = isStarted && status?.state === 'Complete'
  const isWorking = restore.isPending || isRestoring(status) || (restore.isSuccess && !status)
  const progress = isWorking && (
    <span className="mr-auto flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner /> {status?.state ?? 'Starting'}
      {typeof status?.percentComplete === 'number' && ` · ${Math.round(status.percentComplete)}%`}
    </span>
  )

  return (
    <Section title="Restore" description="Replaces what’s there now with what’s in a backup.">
      <Card className={isDone || contents || isWorking ? 'p-4' : undefined}>
        <input
          ref={input}
          type="file"
          accept=".backup,.zip"
          className="hidden"
          aria-label="Backup file"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            restore.reset()
            setHasRun(false)
            check.mutate(file, {
              onSuccess: (names) => setChosen(names),
              onError: (problem) => toast.error('Couldn’t read that backup', { description: problem.message })
            })
          }}
        />
        {isDone ? (
          <p>Restored. Restart Signal K to use it.</p>
        ) : contents ? (
          <>
            <p className="mb-2 text-sm text-muted-foreground">Choose what to restore:</p>
            <ul>
              {contents.map((name) => (
                <li key={name}>
                  <label className="flex min-h-11 items-center gap-3">
                    <Checkbox
                      checked={chosen.includes(name)}
                      disabled={isWorking}
                      onCheckedChange={(on) => setChosen(on ? [...chosen, name] : chosen.filter((n) => n !== name))}
                    />
                    <span className="min-w-0 flex-1">
                      {describe(name) ?? name}
                      {describe(name) && <span className="ml-2 text-sm text-muted-foreground">{name}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {isStarted && status?.state === 'error' && status.message && (
              <p className="mt-2 text-sm text-destructive">{status.message}</p>
            )}
            <div className="mt-4 flex items-center justify-end gap-2">
              {progress}
              <Button variant="secondary" disabled={isWorking} onClick={() => check.reset()}>
                Cancel
              </Button>
              <Button
                disabled={!chosen.length || isWorking}
                onClick={() => {
                  setHasRun(false)
                  restore.mutate(chosen, {
                    onError: (problem) => toast.error('Couldn’t restore it', { description: problem.message })
                  })
                }}
              >
                Restore
              </Button>
            </div>
          </>
        ) : isWorking ? (
          progress
        ) : (
          <ActionText
            action={
              <Button variant="secondary" disabled={check.isPending} onClick={() => input.current?.click()}>
                {check.isPending ? <Spinner className="text-current" /> : <Upload />} Choose a backup
              </Button>
            }
          >
            A backup’s name starts with “signalk-” and ends with “.backup”.
          </ActionText>
        )}
      </Card>
    </Section>
  )
}
