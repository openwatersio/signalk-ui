import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { needsRestartFor, RestartButton } from '@/app/Restart'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Spinner } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { queries, useCheckBackup, useRestore } from '@/server/queries'

const describe = (name: string) => CONTENTS[name.replace(/\/$/, '')]

/** What the files at the top of a backup hold, for the ones people will recognize. */
const CONTENTS: Record<string, string> = {
  'settings.json': 'Server options and connections',
  'security.json': 'Users, devices and security',
  'security-secret.key': 'The key that keeps people signed in',
  'baseDeltas.json': 'The boat’s details',
  'defaults.json': 'The boat’s details, as older versions keep them',
  'priorities.json': 'Data priority',
  'plugin-config-data': 'Extension settings',
  'appstore-cache': 'The extension store’s list, saved for use offline',
  serverState: 'Things Signal K remembers between restarts',
  'package.json': 'Which extensions are installed',
  node_modules: 'Extensions themselves',
  applicationData: 'Apps’ saved data',
  resources: 'Routes, waypoints and other resources',
  'unitpreferences.json': 'Unit preferences'
}

export function BackupsPage() {
  const [withExtensions, setWithExtensions] = useState(false)
  return (
    <Page title="Backups" back="/settings/server">
      <Section title="Back up" description="Keep it somewhere other than this computer.">
        <Card>
          <Row
            title="Include extensions"
            line="Not needed to bring them back: they install again from the store. Makes it much larger."
            htmlFor="with-extensions"
            end={<Switch id="with-extensions" checked={withExtensions} onCheckedChange={setWithExtensions} />}
          />
          <div className="flex justify-end p-4 pt-2">
            <ButtonLink href={`/skServer/backup?includePlugins=${withExtensions}`} download>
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
  const isDone = restore.isSuccess && status?.state === 'Complete'
  useEffect(() => {
    if (isDone) needsRestartFor('Restored backup')
  }, [isDone])
  const isWorking =
    restore.isPending || (restore.isSuccess && status?.state !== 'Complete' && status?.state !== 'error')

  return (
    <Section title="Restore" description="Replaces what’s there now with what’s in a backup.">
      <Card className="p-4">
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
            check.mutate(file, {
              onSuccess: (names) => setChosen(names),
              onError: (problem) => toast.error('Couldn’t read that backup', { description: problem.message })
            })
          }}
        />
        {isDone ? (
          <div className="flex items-center gap-4">
            <p className="flex-1">Restored. Restart Signal K to use it.</p>
            <RestartButton />
          </div>
        ) : contents ? (
          <>
            <p className="mb-2 text-sm text-muted-foreground">Choose what to bring back:</p>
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
            {restore.isSuccess && status?.state === 'error' && (
              <p className="mt-2 text-sm text-destructive">{status.message}</p>
            )}
            <div className="mt-4 flex items-center justify-end gap-2">
              {isWorking && (
                <span className="mr-auto flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner /> {status?.state ?? 'Starting'}
                  {typeof status?.percentComplete === 'number' && ` · ${Math.round(status.percentComplete)}%`}
                </span>
              )}
              <Button variant="secondary" disabled={isWorking} onClick={() => check.reset()}>
                Cancel
              </Button>
              <Button
                disabled={!chosen.length || isWorking}
                onClick={() =>
                  restore.mutate(chosen, {
                    onError: (problem) => toast.error('Couldn’t restore it', { description: problem.message })
                  })
                }
              >
                Restore
              </Button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-4">
            <p className="flex-1 text-sm text-muted-foreground">
              Choose a backup file. Its name starts with “signalk-” and ends with “.backup”.
            </p>
            <Button variant="secondary" disabled={check.isPending} onClick={() => input.current?.click()}>
              {check.isPending ? <Spinner className="text-current" /> : <Upload />} Choose a backup
            </Button>
          </div>
        )}
      </Card>
    </Section>
  )
}
