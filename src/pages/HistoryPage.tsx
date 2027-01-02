import { Link } from 'react-router'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCanChooseHistory, useHistoryProviders } from '@/plugins/useHistoryProviders'
import { useChooseHistoryProvider } from '@/server/queries'
import { BOAT_ADDRESS } from '@/settings/pages'

/** One that is enabled can be running and still not keep history. */
const away = ({ isDisabled }: { isDisabled: boolean }) => (isDisabled ? 'isn’t running' : 'isn’t keeping history')

export function HistoryPage() {
  const { isKnown, providers, inUse, missing, isStarting } = useHistoryProviders()
  const choose = useChooseHistoryProvider()
  const canChoose = useCanChooseHistory()
  return (
    <Page title="History" back={BOAT_ADDRESS}>
      <Lead>Which plugin to use for trends and past trips.</Lead>
      {!canChoose ? (
        <Message title="Needs a newer Signal K">Update Signal K to choose which plugin to use.</Message>
      ) : !isKnown || isStarting ? (
        <Loading />
      ) : !providers.length ? (
        <Message
          title={!missing?.isInstalled ? 'Nothing is keeping history' : `${missing.name} ${away(missing)}`}
          action={
            missing?.page ? (
              <ButtonLink to={missing.page}>{missing.name}</ButtonLink>
            ) : (
              <ButtonLink to="/plugins/add?q=history">Find a plugin</ButtonLink>
            )
          }
        >
          {missing?.isInstalled
            ? `${missing.isDisabled ? 'Enable it to get history back. ' : ''}No other installed plugin keeps history.`
            : 'Install a plugin that keeps history, and enable it.'}
        </Message>
      ) : (
        <>
          {missing && (
            <Card className="mb-5 px-4 py-3.5">
              {missing.isInstalled ? (
                <>
                  {missing.page ? (
                    <Link className="font-medium text-primary" to={missing.page}>
                      {missing.name}
                    </Link>
                  ) : (
                    missing.name
                  )}{' '}
                  {away(missing)}, so {inUse?.name} is in use for now.
                  {missing.isDisabled && ` ${missing.name} takes over when it’s enabled.`}
                </>
              ) : (
                `The chosen plugin isn’t installed, so ${inUse?.name} is in use for now. Choose one to keep.`
              )}
            </Card>
          )}
          <Card>
            <Row
              title="History provider"
              htmlFor="provider"
              end={
                <Select
                  items={Object.fromEntries(providers.map(({ id, name }) => [id, name]))}
                  value={inUse?.id ?? null}
                  // With one to choose from there is nothing to change, unless it is standing in for another.
                  disabled={choose.isPending || (providers.length === 1 && !missing)}
                  onValueChange={(id) =>
                    id &&
                    choose.mutate(id, {
                      onError: (error) => toast.error('Couldn’t save', { description: error.message })
                    })
                  }
                >
                  <SelectTrigger id="provider" aria-label="History provider">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {providers.map(({ id, name }) => (
                      <SelectItem key={id} value={id}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
            />
          </Card>
        </>
      )}
    </Page>
  )
}
