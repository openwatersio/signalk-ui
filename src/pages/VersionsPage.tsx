import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { addressOf } from '@/addons/AddonList'
import type { Addon } from '@/addons/model'
import { useAddon } from '@/addons/useAddons'
import { alongWith, useInstallOf } from '@/addons/useInstallOf'
import { compareVersions } from '@/addons/versions'
import { queries } from '@/server/queries'

/** Any version of an add-on, for when the newest one is the problem. */
export function VersionsPage() {
  const id = useParams().id!
  const { addon, isPending, catalog } = useAddon(id)
  return (
    <Page title="Choose a version" back={addressOf({ id })}>
      {isPending || catalog.isPending ? (
        // The catalog says whether the server holds this one back, and what else it needs.
        <Loading />
      ) : addon?.installed?.blockedUpdate ? (
        <Message title="Updates are turned off">This server keeps {addon.name} at the version it has.</Message>
      ) : addon ? (
        <Versions addon={addon} />
      ) : (
        <Message title="Can’t find this add-on" />
      )}
    </Page>
  )
}

function Versions({ addon: e }: { addon: Addon }) {
  const versions = useQuery(queries.versions(e.id))
  const [showsAll, setShowsAll] = useState(false)
  const [chosen, setChosen] = useState<string>()
  const install = useInstallOf(e)
  const navigate = useNavigate()
  const installed = e.installed?.version
  if (versions.isPending) return <Loading />
  if (versions.isSuccess && !versions.data.all.length)
    return <Message title="No versions to choose from">npm has none of {e.name} that its author still offers.</Message>
  if (versions.isError)
    return (
      <Message
        title="Can’t load the versions"
        action={
          <Button variant="raised" onClick={() => void versions.refetch()}>
            Try again
          </Button>
        }
      >
        The list comes from npm, which needs the internet.
      </Message>
    )
  const { recent, all, newest, tags } = versions.data
  const shown = showsAll ? all : recent
  const isOlder = !!chosen && !!installed && compareVersions(chosen, installed) < 0
  // Nothing else can start while npm is busy with this add-on.
  const isBusy = install.isPending || e.change?.step === 'working' || e.change?.step === 'waiting'
  return (
    <>
      <p className="max-w-prose px-1 pb-5 text-muted-foreground">
        {installed ? `${e.name} ${installed} is installed.` : `${e.name} isn’t installed.`} The newest version is
        usually the one to use.
      </p>
      <Card>
        {shown.map((version) => (
          <Row
            key={version}
            title={version}
            line={[version === newest && 'Newest', ...(tags[version] ?? [])].filter(Boolean).join(', ')}
            end={
              version === installed ? (
                'Installed'
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isBusy}
                  aria-label={`Install ${version}`}
                  onClick={() => setChosen(version)}
                >
                  Install
                </Button>
              )
            }
          />
        ))}
      </Card>
      {all.length > recent.length && (
        <Button variant="ghost" className="mt-3" onClick={() => setShowsAll(!showsAll)}>
          {showsAll ? 'Show recent versions' : `Show all ${all.length} versions`}
        </Button>
      )}
      <Confirm
        open={!!chosen}
        title={isOlder ? `Go back to ${e.name} ${chosen}?` : `Install ${e.name} ${chosen}?`}
        action={isOlder ? 'Go back' : 'Install'}
        onClose={() => setChosen(undefined)}
        onConfirm={() => {
          install.start(chosen!)
          // Its own page is where the install shows its progress.
          void navigate(addressOf(e))
        }}
      >
        {isOlder
          ? 'Settings saved by the newer version may not suit the older one. Signal K needs a restart afterwards.'
          : 'Signal K needs a restart afterwards.'}
        {install.comesAlong.length > 0 && <p className="mt-2">{alongWith(install.comesAlong)}</p>}
      </Confirm>
    </>
  )
}
