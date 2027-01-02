import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { needsRestartFor } from '@/app/waiting'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { queries, useSaveAntennas } from '@/server/queries'
import { antennaSchema, explainErrors, sourcesFor, toForm, toServer } from '@/settings/antennas'
import { BOAT_ADDRESS } from '@/settings/pages'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

/** Where each GPS antenna is, so the server can tell where the boat is rather than the antenna. */
export function AntennasPage() {
  const settings = useQuery(queries.antennas)
  const reporting = useQuery(queries.positionSources)
  const save = useSaveAntennas()
  const data = settings.data
  const problem = settings.error ?? reporting.error
  return (
    <Page title="GPS antennas" back={BOAT_ADDRESS}>
      {data && reporting.data ? (
        <Suspense fallback={<Loading />}>
          <SettingsForm
            schema={antennaSchema(sourcesFor(reporting.data, data))}
            configuration={toForm(data)}
            isSaving={save.isPending}
            isFirstTime={false}
            transformErrors={explainErrors}
            onSave={(form) =>
              // Awaited, because the callbacks of mutate are dropped when someone leaves the page before it has answered.
              void save.mutateAsync(toServer(form)).then(
                ({ restartRequired }) => {
                  if (restartRequired) needsRestartFor('GPS antennas')
                },
                (problem: Error) => toast.error('Couldn’t save', { description: problem.message })
              )
            }
          />
        </Suspense>
      ) : problem ? (
        <Message
          title="Couldn’t load the antennas"
          action={
            <Button
              onClick={() => {
                void settings.refetch()
                void reporting.refetch()
              }}
            >
              Try again
            </Button>
          }
        >
          {problem.message}
        </Message>
      ) : (
        <Loading />
      )}
    </Page>
  )
}
