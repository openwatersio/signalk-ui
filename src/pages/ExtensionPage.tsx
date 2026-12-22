import { useRef, useState, type ReactNode } from 'react'
import { CircleArrowUp, Copy, Download, ExternalLink, History, Trash2 } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loading, Message, Spinner } from '@/components/Message'
import { Page } from '@/components/Page'
import { ButtonLink } from '@/components/ButtonLink'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { About } from '@/extensions/About'
import { ExtensionIcon } from '@/extensions/ExtensionIcon'
import { addressOf } from '@/extensions/ExtensionList'
import type { Change, Extension } from '@/extensions/model'
import { useExtension } from '@/extensions/useExtensions'
import { alongWith, useInstallOf } from '@/extensions/useInstallOf'
import { queries, useUninstall } from '@/server/queries'
import { RestartButton, useCanRestart } from '@/app/Restart'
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
  return <Details key={e.id} extension={e} />
}

function Details({ extension: e }: { extension: Extension }) {
  const [isRemoving, setIsRemoving] = useState(false)
  return (
    <Page
      title={e.name}
      heading={<Heading extension={e} />}
      back={e.installed ? '/extensions' : '/extensions/add'}
      menu={<MenuItems extension={e} onUninstall={() => setIsRemoving(true)} />}
    >
      {e.change && <ChangeNotice extension={e} change={e.change} />}
      {e.installed?.cantRun && (
        <Notice>
          This extension can’t run, because WebAssembly is turned off on this server.{' '}
          <Link className="font-medium text-primary" to="/settings/server">
            Open the server’s settings
          </Link>
        </Notice>
      )}
      {e.deprecated && (
        <Notice>The author no longer looks after this extension. {e.deprecated !== true && e.deprecated}</Notice>
      )}
      {e.installed ? <Installed extension={e} /> : <About extension={e} />}
      {isRemoving && <Uninstall extension={e} onClose={() => setIsRemoving(false)} />}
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
  const install = useInstallOf(e)
  const size = 'w-full px-7 @lg:w-auto'
  const canRestart = useCanRestart()
  const [isAsking, setIsAsking] = useState(false)
  const { comesAlong } = install
  if (e.change?.step === 'done') return canRestart ? <RestartButton label="Restart to finish" /> : null
  const version = e.installed ? e.installed.update : e.version
  // While it's happening, the button stays where it was pressed and says so.
  const step = e.change?.step === 'working' || e.change?.step === 'waiting' ? e.change : undefined
  return (
    <div className="flex flex-none flex-col gap-3 @lg:flex-row">
      {e.installed?.open && (
        <ButtonLink variant={e.installed.update ? 'raised' : 'default'} className={size} href={e.installed.open}>
          Open
        </ButtonLink>
      )}
      {step ? (
        <Button className={size} disabled aria-live="polite">
          <Spinner className="text-current" />
          {step.step === 'waiting' ? 'Waiting…' : CHANGES[step.kind].working}
        </Button>
      ) : (
        version && (
          <Button
            className={size}
            disabled={install.isPending}
            onClick={() => (comesAlong.length ? setIsAsking(true) : install.start(version))}
          >
            {install.isPending && <Spinner className="text-current" />}
            {e.installed ? 'Update' : 'Install'}
          </Button>
        )
      )}
      {version && (
        <Confirm
          open={isAsking}
          title={`${e.installed ? 'Update' : 'Install'} ${e.name}?`}
          action={e.installed ? 'Update' : 'Install'}
          onClose={() => setIsAsking(false)}
          onConfirm={() => install.start(version)}
        >
          {alongWith(comesAlong)}
        </Confirm>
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
  const canRestart = useCanRestart()
  const isOver = change.step === 'failed' || change.step === 'done'
  const log = useQuery({ ...queries.installLog(extension.id), enabled: isOver }).data
  if (!isOver) return null
  const details = log?.log && (
    <InstallLog
      name={extension.id}
      log={log.log}
      code={log.code}
      label={change.step === 'failed' ? 'Show what went wrong' : 'Show the log'}
    />
  )
  if (change.step === 'failed')
    return (
      <Notice>
        <span className="text-destructive">{words.failed}</span> {details}
      </Notice>
    )
  // The main button offers the restart to those who can, so only the log is left to show them.
  if (canRestart) return details ? <Notice>{details}</Notice> : null
  return (
    <Notice>
      <span role="status">{words.done}</span> {details}
    </Notice>
  )
}

function InstallLog({ name, log, code, label }: { name: string; log: string; code?: number; label: string }) {
  const text = useRef<HTMLPreElement>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(log)
    } catch {
      // Browsers only hand out the clipboard on https, which few boats have. Selecting the text still works.
      const range = document.createRange()
      range.selectNodeContents(text.current!)
      getSelection()?.removeAllRanges()
      getSelection()?.addRange(range)
      if (!document.execCommand('copy')) return toast.error('Couldn’t copy. The log is selected, so copy it by hand.')
    }
    toast.success('Copied')
  }
  return (
    <details className="not-first:mt-2">
      <summary className="min-h-8 cursor-pointer text-sm text-muted-foreground">{label}</summary>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {code !== undefined && code !== null && (
          <span className="basis-full text-sm text-muted-foreground">npm finished with code {code}</span>
        )}
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          <Copy /> Copy
        </Button>
        <ButtonLink
          variant="outline"
          size="sm"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(log)}`}
          download={`${name.replace(/[^\w.-]+/g, '-')}-install.log`}
        >
          <Download /> Download
        </ButtonLink>
      </div>
      <pre ref={text} className="mt-2 max-h-64 overflow-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">
        {log}
      </pre>
    </details>
  )
}

const Notice = ({ children }: { children: ReactNode }) => <Card className="mb-5 px-4 py-3.5">{children}</Card>

function Installed({ extension: e }: { extension: Extension }) {
  const plugin = e.installed!.plugin
  return (
    <div className="@4xl:grid @4xl:grid-cols-[minmax(0,1fr)_20rem] @4xl:gap-x-8 @[88rem]:grid-cols-[minmax(0,1fr)_26rem]">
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
  const { plugin, status, version, blockedUpdate } = e.installed!
  const history = useQuery(queries.history).data
  const lastError = status?.lastError !== status?.message && status?.lastError
  // "Started" says nothing the switch doesn't. The last problem is worth knowing even once it has passed.
  const hasNews = !!status?.message && status.message !== 'Started' && !!plugin?.data?.enabled
  return (
    <Card>
      {plugin && <TurnedOn plugin={plugin} />}
      {status && (hasNews || lastError) && (
        <div className="relative px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-border">
          <p className="font-medium">Status</p>
          {hasNews && (
            <p
              className={`mt-0.5 text-sm break-words ${status.type === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              {status.message}
            </p>
          )}
          {lastError && (
            <p className="mt-0.5 text-sm break-words text-muted-foreground">
              Last problem{status.lastErrorTimeStamp && `, ${formatTime(status.lastErrorTimeStamp)}`}: {lastError}
            </p>
          )}
        </div>
      )}
      {plugin && <Row title="Data" to={`/data?source=${encodeURIComponent(plugin.id)}`} />}
      {plugin && history?.ids.includes(plugin.id) && (
        <Row
          title="History"
          line="Keeps history"
          to="/settings/history"
          end={history.defaultId === plugin.id ? 'In use' : 'Not in use'}
        />
      )}
      {plugin && <Row title="Log" to={addressOf(e, 'log')} />}
      <Row
        title="About"
        line={blockedUpdate && 'Updates are turned off on this server'}
        to={addressOf(e, 'about')}
        end={version}
      />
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

function MenuItems({ extension: e, onUninstall }: { extension: Extension; onUninstall: () => void }) {
  const install = useInstallOf(e)
  const update = !e.change && e.installed?.update
  const canRemove = e.installed && !e.installed.bundled && e.change?.kind !== 'uninstall'
  // Not while the server holds this one where it is.
  const canChoose = e.isListed && !e.installed?.blockedUpdate && e.change?.step !== 'working'
  if (!e.website && !canRemove && !update && !canChoose) return null
  return (
    <>
      {update && (
        <DropdownMenuItem onClick={() => install.start(update)}>
          <CircleArrowUp /> Update to {update}
        </DropdownMenuItem>
      )}
      {canChoose && (
        <DropdownMenuItem render={<Link to={addressOf(e, 'versions')} />}>
          <History /> Choose a version
        </DropdownMenuItem>
      )}
      {e.website && (
        <DropdownMenuItem render={<a href={e.website} target="_blank" rel="noreferrer" />}>
          <ExternalLink /> Website
        </DropdownMenuItem>
      )}
      {canRemove && (
        <DropdownMenuItem variant="destructive" onClick={onUninstall}>
          <Trash2 /> Uninstall
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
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
      onConfirm={() =>
        // The dialog is gone by the time the server answers, so the mutation's own callbacks would never run.
        void uninstall
          .mutateAsync({ name: e.id, deleteData })
          .catch((error: Error) => toast.error(`Couldn’t uninstall ${e.name}`, { description: error.message }))
      }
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

const formatTime = (time: string) =>
  new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function formatBytes(bytes: number) {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte']
  const power = Math.min(units.length - 1, bytes ? Math.floor(Math.log10(bytes) / 3) : 0)
  return new Intl.NumberFormat(undefined, { style: 'unit', unit: units[power], maximumFractionDigits: 1 }).format(
    bytes / 1000 ** power
  )
}
