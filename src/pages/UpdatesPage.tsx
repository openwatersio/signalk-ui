import { Loading, Message, Spinner } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { CheckForUpdates } from '@/plugins/CheckForUpdates'
import { ChangeMark, PluginList, versionsOf } from '@/plugins/PluginList'
import { hasUpdate, type Plugin } from '@/plugins/model'
import { useUpdates } from '@/plugins/useUpdates'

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
        <Section title={titleOf(available.length, all)}>
          <PluginList
            plugins={all}
            line={versionsOf}
            whole
            end={(e) => e.change && <ChangeMark change={e.change} />}
            action={(e) =>
              hasUpdate(e) && <UpdateButton plugin={e} isStarting={isStarting(e)} onClick={() => update(e)} />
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

/** What heads the list. Nothing does while one is still being updated, waits its turn or failed. */
const titleOf = (available: number, all: Plugin[]) =>
  available ? `${available} available` : all.every((e) => e.change?.step === 'done') ? 'Updated' : undefined

function UpdateButton({ plugin, isStarting, onClick }: { plugin: Plugin; isStarting: boolean; onClick: () => void }) {
  return (
    <Button variant="secondary" aria-label={`Update ${plugin.name}`} disabled={isStarting} onClick={onClick}>
      {isStarting && <Spinner className="text-current" />} {plugin.change ? 'Try again' : 'Update'}
    </Button>
  )
}
