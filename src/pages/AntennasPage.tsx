import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { queries, useSaveAntennas } from '@/server/queries'
import { antennaSchema, explainErrors, sourcesFor, toForm, toServer } from '@/settings/antennas'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

/** Where each GPS antenna is, so the server can tell where the boat is rather than the antenna. */
export function AntennasPage() {
  const settings = useQuery(queries.antennas)
  const reporting = useQuery(queries.positionSources)
  const save = useSaveAntennas()
  const data = settings.data
  return (
    <Page title="GPS antennas" back="/settings">
      {data && reporting.data ? (
        <Suspense fallback={<Loading />}>
          <SettingsForm
            schema={antennaSchema(sourcesFor(reporting.data, data))}
            configuration={toForm(data)}
            isSaving={save.isPending}
            isFirstTime={false}
            transformErrors={explainErrors}
            onSave={(form) =>
              save.mutate(toServer(form), {
                onSuccess: () => toast.success('Saved'),
                onError: (problem) => toast.error('Couldn’t save', { description: problem.message })
              })
            }
          />
        </Suspense>
      ) : settings.error ? (
        <Message
          title="Couldn’t load the antennas"
          action={<Button onClick={() => void settings.refetch()}>Try again</Button>}
        >
          {settings.error.message}
        </Message>
      ) : (
        <Loading />
      )}
    </Page>
  )
}
