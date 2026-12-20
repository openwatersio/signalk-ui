import { RestartButton, useNeedsRestart } from '@/app/Restart'
import { Loading, Message, Spinner } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { CheckForUpdates } from '@/extensions/CheckForUpdates'
import { ChangeMark, ExtensionList, versionsOf } from '@/extensions/ExtensionList'
import { hasUpdate, type Extension } from '@/extensions/model'
import { useUpdates } from '@/extensions/useUpdates'

export function UpdatesPage() {
  const { available, all, isStarting, update, updateAll, catalog } = useUpdates()
  const needsRestart = useNeedsRestart()
  return (
    <Page
      title="Updates"
      back="/extensions"
      menu={<CheckForUpdates />}
      aside={
        // What to do next, beside the title: start the updates, then restart for them.
        available.length > 0 ? (
          <Button disabled={available.every(isStarting)} onClick={updateAll}>
            Update all
          </Button>
        ) : (
          needsRestart && <RestartButton label="Restart to finish" />
        )
      }
    >
      {all.length > 0 ? (
        <Section title={available.length ? `${available.length} available` : 'Updated'}>
          <ExtensionList
            extensions={all}
            line={versionsOf}
            end={(e) => e.change && <ChangeMark change={e.change} />}
            action={(e) =>
              hasUpdate(e) && <UpdateButton extension={e} isStarting={isStarting(e)} onClick={() => update(e)} />
            }
          />
        </Section>
      ) : catalog.isPending ? (
        <Loading />
      ) : catalog.isOffline ? (
        <Message title="Can’t check for updates" action={<Button onClick={catalog.retry}>Try again</Button>}>
          This needs the internet.
        </Message>
      ) : (
        !needsRestart && <Message title="Everything is up to date" />
      )}
    </Page>
  )
}

function UpdateButton({
  extension,
  isStarting,
  onClick
}: {
  extension: Extension
  isStarting: boolean
  onClick: () => void
}) {
  return (
    <Button variant="secondary" aria-label={`Update ${extension.name}`} disabled={isStarting} onClick={onClick}>
      {isStarting && <Spinner className="text-current" />} {extension.change ? 'Try again' : 'Update'}
    </Button>
  )
}
