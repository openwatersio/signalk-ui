import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCanChooseHistory, useHistoryProviders } from '@/addons/useHistoryProviders'
import { useChooseHistoryProvider } from '@/server/queries'

export function HistoryPage() {
  const { isKnown, providers, inUse, missing } = useHistoryProviders()
  const choose = useChooseHistoryProvider()
  const canChoose = useCanChooseHistory()
  return (
    <Page title="History" back="/settings">
      <p className="max-w-prose px-1 pb-5 text-muted-foreground">Which add-on to use for trends and past trips.</p>
      {!canChoose ? (
        <Message title="Needs a newer Signal K">Update Signal K to choose which add-on to use.</Message>
      ) : !isKnown ? (
        <Loading />
      ) : !providers.length ? (
        <Message
          title={missing?.isInstalled ? `${missing.name} isn’t running` : 'Nothing is keeping history'}
          action={<ButtonLink to="/addons/add?q=history">Find an add-on</ButtonLink>}
        >
          {missing?.isInstalled
            ? 'Turn it on to get history back. No other installed add-on keeps history.'
            : 'Add an add-on that keeps history, and turn it on.'}
        </Message>
      ) : (
        <>
          {missing && (
            <Card className="mb-5 px-4 py-3.5">
              {missing.isInstalled
                ? `${missing.name} isn’t running, so ${inUse?.name} is in use for now. ${missing.name} takes over when it’s turned on.`
                : `The chosen add-on isn’t installed, so ${inUse?.name} is in use for now. Choose one to keep.`}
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
                      onSuccess: () => toast.success('Saved'),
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
