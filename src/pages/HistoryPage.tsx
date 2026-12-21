import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCanChooseHistory, useHistoryProviders } from '@/extensions/useHistoryProviders'
import { useChooseHistoryProvider } from '@/server/queries'

export function HistoryPage() {
  const { isKnown, providers, inUse, missing } = useHistoryProviders()
  const choose = useChooseHistoryProvider()
  const canChoose = useCanChooseHistory()
  return (
    <Page title="History" back="/settings">
      <p className="max-w-prose px-1 pb-5 text-muted-foreground">
        Apps that show trends and past trips ask Signal K what happened. An extension keeps that history and answers.
      </p>
      {!canChoose ? (
        <Message title="Needs a newer Signal K">
          This version of Signal K doesn’t say which extensions keep history. Update Signal K to choose one here.
        </Message>
      ) : !isKnown ? (
        <Loading />
      ) : !providers.length ? (
        <Message
          title={missing?.isInstalled ? `${missing.name} isn’t running` : 'Nothing is keeping history'}
          action={<ButtonLink to="/extensions/add?q=history">Find an extension</ButtonLink>}
        >
          {missing?.isInstalled
            ? 'It answers again when it’s turned on. No other extension here keeps history.'
            : 'Add an extension that keeps history, and turn it on.'}
        </Message>
      ) : (
        <>
          {missing && (
            <Card className="mb-5 px-4 py-3.5">
              {missing.isInstalled
                ? `${missing.name} isn’t running, so ${inUse?.name} is answering for now. ${missing.name} takes over again when it’s turned on.`
                : `The extension chosen to answer isn’t installed, so ${inUse?.name} is answering for now. Choose one to keep.`}
            </Card>
          )}
          <Card>
            <Row
              title="Answered by"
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
                  <SelectTrigger id="provider" aria-label="Answered by">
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
