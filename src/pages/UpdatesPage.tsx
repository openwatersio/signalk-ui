import { Loading, Message, Spinner } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { CheckForUpdates } from '@/addons/CheckForUpdates'
import { ChangeMark, AddonList, versionsOf } from '@/addons/AddonList'
import { hasUpdate, type Addon } from '@/addons/model'
import { useUpdates } from '@/addons/useUpdates'

export function UpdatesPage() {
  const { available, all, isStarting, update, updateAll, catalog } = useUpdates()
  return (
    <Page
      wide
      title="Updates"
      back="/plugins"
      menu={<CheckForUpdates />}
      aside={
        available.length > 0 && (
          <Button disabled={available.every(isStarting)} onClick={updateAll}>
            Update all
          </Button>
        )
      }
    >
      {all.length > 0 ? (
        <Section title={available.length ? `${available.length} available` : 'Updated'}>
          <AddonList
            addons={all}
            line={versionsOf}
            end={(e) => e.change && <ChangeMark change={e.change} />}
            action={(e) =>
              hasUpdate(e) && <UpdateButton addon={e} isStarting={isStarting(e)} onClick={() => update(e)} />
            }
          />
        </Section>
      ) : catalog.isPending ? (
        <Loading />
      ) : catalog.isOffline ? (
        <Message title="Couldn’t check for updates" action={<Button onClick={catalog.retry}>Try again</Button>}>
          This needs the internet.
        </Message>
      ) : (
        <Message title="Everything is up to date" />
      )}
    </Page>
  )
}

function UpdateButton({ addon, isStarting, onClick }: { addon: Addon; isStarting: boolean; onClick: () => void }) {
  return (
    <Button variant="secondary" aria-label={`Update ${addon.name}`} disabled={isStarting} onClick={onClick}>
      {isStarting && <Spinner className="text-current" />} {addon.change ? 'Try again' : 'Update'}
    </Button>
  )
}
