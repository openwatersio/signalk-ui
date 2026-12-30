import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { queries, useSaveVessel } from '@/server/queries'
import { boatSchema, explainErrors, toForm, toServer } from '@/settings/boat'
import { BOAT_ADDRESS } from '@/settings/pages'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

export function BoatPage() {
  const { data: vessel, error, refetch } = useQuery(queries.vessel)
  const save = useSaveVessel()
  return (
    <Page title="Boat" back={BOAT_ADDRESS}>
      {vessel ? (
        <Suspense fallback={<Loading />}>
          <SettingsForm
            schema={boatSchema}
            configuration={toForm(vessel)}
            isSaving={save.isPending}
            isFirstTime={false}
            transformErrors={explainErrors}
            onSave={(form) =>
              save.mutate(toServer(form, vessel), {
                onError: (problem) => toast.error('Couldn’t save', { description: problem.message })
              })
            }
          />
        </Suspense>
      ) : error ? (
        <Message
          title="Couldn’t load the boat’s details"
          action={<Button onClick={() => void refetch()}>Try again</Button>}
        >
          {error.message}
        </Message>
      ) : (
        <Loading />
      )}
    </Page>
  )
}
