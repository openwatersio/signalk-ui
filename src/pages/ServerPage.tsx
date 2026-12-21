import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { needsRestartFor } from '@/app/Restart'
import { Card, Row } from '@/components/Card'
import { Loaded, Loading } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { queries, useSaveServerSettings, useUpdateServer } from '@/server/queries'
import { serverSchema, toForm, toServer } from '@/settings/server'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

export function ServerPage() {
  const settings = useQuery(queries.serverSettings)
  const save = useSaveServerSettings()
  return (
    <Page title="Server" back="/settings">
      <Card>
        <Version />
        <Row to="/settings/server/log" title="Server log" line="What Signal K is doing, and its problems" />
        <Row to="/settings/server/data-logs" title="Data logs" line="Recordings of what connections receive" />
        <Row to="/settings/server/backups" title="Backups" line="Save the settings, or bring them back" />
      </Card>
      <Section title="Options" description="Changes take effect when Signal K restarts.">
        <Loaded query={settings} what="the server settings">
          {(current) => (
            <Suspense fallback={<Loading />}>
              <SettingsForm
                schema={serverSchema(current)}
                configuration={toForm(current)}
                isSaving={save.isPending}
                isFirstTime={false}
                onSave={(form) =>
                  save.mutate(toServer(current, form), {
                    onSuccess: () => {
                      needsRestartFor('Server options')
                      toast.success('Saved. Restart Signal K to use them.')
                    },
                    onError: (problem) => toast.error('Couldn’t save', { description: problem.message })
                  })
                }
              />
            </Suspense>
          )}
        </Loaded>
      </Section>
    </Page>
  )
}

/** Signal K's version, and its update when it can install one itself. */
function Version() {
  const version = useQuery(queries.version).data
  const store = useQuery(queries.store).data
  const update = useUpdateServer()
  const next = store?.serverUpdate
  const line = !next
    ? store
      ? 'Up to date'
      : undefined
    : store.canUpdateServer
      ? `Version ${next} is available`
      : store.isInDocker
        ? `Version ${next} is available. Update the Docker image to get it.`
        : `Version ${next} is available. Update it the way it was installed.`
  return (
    <Row
      title={version ? `Signal K ${version}` : 'Signal K'}
      line={line}
      end={
        next &&
        store.canUpdateServer && (
          <Button
            size="sm"
            disabled={update.isPending || update.isSuccess}
            onClick={() =>
              update.mutate(next, {
                onSuccess: () => needsRestartFor(`Signal K ${next}`),
                onError: (problem) => toast.error('Couldn’t update Signal K', { description: problem.message })
              })
            }
          >
            {update.isPending ? 'Updating…' : update.isSuccess ? 'Restart to finish' : 'Update'}
          </Button>
        )
      }
    />
  )
}
