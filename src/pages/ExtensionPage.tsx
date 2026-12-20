import { useState, type ReactNode } from 'react'
import { CircleArrowUp, Ellipsis, ExternalLink, Trash2 } from 'lucide-react'
import { useParams } from 'react-router'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loading, Message, Spinner } from '@/components/Message'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { About } from '@/extensions/About'
import { ExtensionIcon } from '@/extensions/ExtensionIcon'
import { addressOf } from '@/extensions/ExtensionList'
import type { Change, Extension } from '@/extensions/model'
import { useExtension } from '@/extensions/useExtensions'
import { useInstall, queries, useUninstall } from '@/server/queries'
import { PluginSettings } from '@/settings/PluginSettings'
import { useTurnOn } from '@/settings/useTurnOn'
import { useQuery } from '@tanstack/react-query'

/** One extension. Before it's installed this is what it offers; afterwards it's where you set it up. */
export function ExtensionPage() {
  const id = useParams().id!
  const { extension: e, isPending, catalog } = useExtension(id)
  if (!e) {
    if (isPending || catalog.isPending)
      return (
        <Page back="/extensions">
          <Loading />
        </Page>
      )
    return (
      <Page back="/extensions">
        <Message title="Can’t find this extension">
          {catalog.isOffline
            ? 'It isn’t installed, and the catalog can’t be loaded without the internet.'
            : `There’s nothing called ${id}.`}
        </Message>
      </Page>
    )
  }
  return (
    <Page
      key={e.id}
      back={e.installed ? '/extensions' : '/extensions/add'}
      actions={e.installed && <More extension={e} />}
    >
      <Heading extension={e} />
      {e.change && <ChangeNotice extension={e} change={e.change} />}
      {e.deprecated && (
        <Notice>The author no longer looks after this extension. {e.deprecated !== true && e.deprecated}</Notice>
      )}
      {e.installed ? <Installed extension={e} /> : <About extension={e} />}
    </Page>
  )
}

function Heading({ extension: e }: { extension: Extension }) {
  return (
    <div className="flex flex-col gap-5 @lg:flex-row @lg:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4 px-1">
        <ExtensionIcon extension={e} size={72} />
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-bold tracking-tight break-words">{e.name}</h1>
          <p className="mt-1 leading-snug text-muted-foreground">{e.line}</p>
        </div>
      </div>
      <MainAction extension={e} />
    </div>
  )
}

/** The one thing you most likely came to do. */
function MainAction({ extension: e }: { extension: Extension }) {
  const install = useInstall()
  const size = 'w-full px-7 @lg:w-auto'
  if (e.change && e.change.step !== 'failed') return null
  const version = e.installed ? e.installed.update : e.version
  return (
    <div className="flex flex-none flex-col gap-3 @lg:flex-row">
      {e.installed?.open && (
        <Button
          variant={e.installed.update ? 'raised' : 'default'}
          className={size}
          nativeButton={false}
          render={<a href={e.installed.open} />}
        >
          Open
        </Button>
      )}
      {version && (
        <Button className={size} disabled={install.isPending} onClick={() => install.mutate({ name: e.id, version })}>
          {install.isPending && <Spinner className="text-current" />}
          {e.installed ? 'Update' : 'Install'}
        </Button>
      )}
    </div>
  )
}

const CHANGES: Record<Change['kind'], { working: string; done: string; failed: string }> = {
  install: {
    working: 'Installing…',
    done: 'Installed. Restart Signal K to start using it.',
    failed: 'Couldn’t install it.'
  },
  update: {
    working: 'Updating…',
    done: 'Updated. Restart Signal K to use the new version.',
    failed: 'Couldn’t update it.'
  },
  uninstall: { working: 'Removing…', done: 'Removed. Restart Signal K to finish.', failed: 'Couldn’t remove it.' }
}

function ChangeNotice({ extension, change }: { extension: Extension; change: Change }) {
  const words = CHANGES[change.kind]
  if (change.step === 'failed')
    return (
      <Notice>
        <span className="text-destructive">{words.failed}</span> <InstallLog id={extension.id} />
      </Notice>
    )
  return (
    <Notice>
      <span role="status" className="flex items-center gap-3">
        {change.step !== 'done' && <Spinner />}
        {change.step === 'done'
          ? words.done
          : change.step === 'working'
            ? words.working
            : 'Waiting for other changes to finish…'}
      </span>
    </Notice>
  )
}

function InstallLog({ id }: { id: string }) {
  const { data } = useQuery(queries.installLog(id))
  if (!data?.log) return null
  return (
    <details className="mt-2">
      <summary className="min-h-8 cursor-pointer text-sm text-muted-foreground">Show what went wrong</summary>
      <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">{data.log}</pre>
    </details>
  )
}

const Notice = ({ children }: { children: ReactNode }) => <Card className="mt-5 px-4 py-3.5">{children}</Card>

function Installed({ extension: e }: { extension: Extension }) {
  const plugin = e.installed!.plugin
  return (
    <div className="mt-5 @4xl:grid @4xl:grid-cols-[minmax(0,1fr)_20rem] @4xl:gap-x-8 @[88rem]:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="@4xl:order-last">
        <Overview extension={e} />
      </div>
      <div className="min-w-0 @max-4xl:mt-6">
        {plugin ? (
          <PluginSettings key={plugin.id} plugin={plugin} />
        ) : (
          <p className="px-1 text-muted-foreground">This extension has no settings.</p>
        )}
      </div>
    </div>
  )
}

function Overview({ extension: e }: { extension: Extension }) {
  const { plugin, status, version } = e.installed!
  return (
    <Card>
      {plugin && <TurnedOn plugin={plugin} />}
      {status?.message && status.message !== 'Started' && plugin?.data?.enabled && (
        <div className="relative px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-border">
          <p className="font-medium">Status</p>
          <p
            className={`mt-0.5 text-sm break-words ${status.type === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
          >
            {status.message}
          </p>
        </div>
      )}
      {plugin && <Row title="Log" to={addressOf(e, 'log')} />}
      <Row title="About" to={addressOf(e, 'about')} end={version} />
    </Card>
  )
}

function TurnedOn({ plugin }: { plugin: NonNullable<NonNullable<Extension['installed']>['plugin']> }) {
  const { isOn, isPending, set } = useTurnOn(plugin)
  return (
    <Row
      title="Turned on"
      htmlFor="turned-on"
      end={<Switch id="turned-on" checked={isOn} disabled={isPending} onCheckedChange={set} />}
    />
  )
}

function More({ extension: e }: { extension: Extension }) {
  const [isRemoving, setIsRemoving] = useState(false)
  const install = useInstall()
  const { bundled, update } = e.installed!
  const canRemove = !bundled && e.change?.kind !== 'uninstall'
  if (!e.website && !canRemove && !update) return null
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="raised" size="icon" aria-label="More" />}>
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {update && !e.change && (
            <DropdownMenuItem onClick={() => install.mutate({ name: e.id, version: update })}>
              <CircleArrowUp /> Update to {update}
            </DropdownMenuItem>
          )}
          {e.website && (
            <DropdownMenuItem render={<a href={e.website} target="_blank" rel="noreferrer" />}>
              <ExternalLink /> Website
            </DropdownMenuItem>
          )}
          {canRemove && (
            <>
              {e.website && <DropdownMenuSeparator />}
              <DropdownMenuItem variant="destructive" onClick={() => setIsRemoving(true)}>
                <Trash2 /> Uninstall
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {isRemoving && <Uninstall extension={e} onClose={() => setIsRemoving(false)} />}
    </>
  )
}

function Uninstall({ extension: e, onClose }: { extension: Extension; onClose: () => void }) {
  const [deleteData, setDeleteData] = useState(false)
  const size = useQuery(queries.dataSize(e.id)).data
  const uninstall = useUninstall()
  return (
    <Confirm
      open
      destructive
      title={`Uninstall ${e.name}?`}
      action="Uninstall"
      onClose={onClose}
      onConfirm={() => uninstall.mutate({ name: e.id, deleteData })}
    >
      <p>
        {deleteData
          ? 'Its settings and data are deleted for good.'
          : 'Its settings are kept, in case you install it again.'}
      </p>
      {size?.hasData && (
        <label className="mt-3 flex min-h-11 items-center gap-3 text-foreground">
          <Checkbox checked={deleteData} onCheckedChange={setDeleteData} />
          Also delete its settings and data ({formatBytes(size.totalBytes)})
        </label>
      )}
    </Confirm>
  )
}

function formatBytes(bytes: number) {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte']
  const power = Math.min(units.length - 1, bytes ? Math.floor(Math.log10(bytes) / 3) : 0)
  return new Intl.NumberFormat(undefined, { style: 'unit', unit: units[power], maximumFractionDigits: 1 }).format(
    bytes / 1000 ** power
  )
}
