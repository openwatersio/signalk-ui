import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { nameUnder } from '@/app/title'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loading, Message } from '@/components/Message'
import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { addressOf } from '@/plugins/PluginList'
import type { Plugin } from '@/plugins/model'
import { usePlugin } from '@/plugins/usePlugins'
import { alongWith, useInstallOf } from '@/plugins/useInstallOf'
import { compareVersions } from '@/plugins/versions'
import { queries } from '@/server/queries'

/** Any version of a plugin, for when the newest one is the problem. */
export function VersionsPage() {
  const id = useParams().id!
  const { plugin, isPending, catalog } = usePlugin(id)
  return (
    <Page title="Versions" name={nameUnder('Versions', plugin?.name)} back={addressOf({ id })}>
      {isPending || catalog.isPending ? (
        // The catalog says whether the server holds this one back, and what else it needs.
        <Loading />
      ) : plugin?.installed?.blockedUpdate ? (
        <Message title="Updates are disabled">This server keeps {plugin.name} at the version it has.</Message>
      ) : plugin ? (
        <Versions plugin={plugin} />
      ) : (
        <Message title="Not found" />
      )}
    </Page>
  )
}

function Versions({ plugin: e }: { plugin: Plugin }) {
  const versions = useQuery(queries.versions(e.id))
  const [showsAll, setShowsAll] = useState(false)
  const [chosen, setChosen] = useState<string>()
  const install = useInstallOf(e)
  const navigate = useNavigate()
  // After an install or update Signal K runs the old version until it restarts, and the new one is what is installed.
  const waits = e.change?.step === 'done' && e.change.kind !== 'uninstall' ? e.change.version : undefined
  const installed = waits ?? e.installed?.version
  if (versions.isPending) return <Loading />
  if (versions.isSuccess && !versions.data.all.length)
    return <Message title="No versions to choose from">The author of {e.name} doesn’t offer any.</Message>
  if (versions.isError)
    return (
      <Message
        title="Couldn’t load the versions"
        action={
          <Button variant="raised" onClick={() => void versions.refetch()}>
            Try again
          </Button>
        }
      >
        This needs the internet.
      </Message>
    )
  const { recent, all, newest, tags } = versions.data
  const shown = showsAll ? all : recent
  // The version that runs is the one that saved the settings, and the one that waits is what the choice replaces.
  // Going back to the version that runs undoes a change, and its settings are its own.
  const running = e.installed?.version
  const isOlder =
    !!chosen && chosen !== running && [running, waits].some((each) => !!each && compareVersions(chosen, each) < 0)
  // Nothing else can start while npm is busy with this plugin.
  const isBusy = install.isPending || install.isFinding || e.change?.step === 'working' || e.change?.step === 'waiting'
  return (
    <>
      <Lead>
        {installed ? `${e.name} ${installed} is installed.` : `${e.name} isn’t installed.`} The newest version is
        usually the one to use.
      </Lead>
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
                  // The question says what comes along, which its details are asked for first.
                  onClick={() => void install.find().then((others) => others && setChosen(version))}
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
        title={`Install ${e.name} ${chosen}?`}
        action="Install"
        onClose={() => setChosen(undefined)}
        onConfirm={() => {
          install.start(chosen!)
          // Its own page is where the install shows its progress.
          void navigate(addressOf(e))
        }}
      >
        {isOlder
          ? 'This version is older than the one installed, and may not work with settings the newer one saved. Signal K needs a restart afterwards.'
          : 'Signal K needs a restart afterwards.'}
        {install.comesAlong.length > 0 && <p className="mt-2">{alongWith(install.comesAlong)}</p>}
      </Confirm>
    </>
  )
}
