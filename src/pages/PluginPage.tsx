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
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { About } from '@/plugins/About'
import { PluginIcon } from '@/plugins/PluginIcon'
import { addressOf } from '@/plugins/PluginList'
import { hasUpdate, type Change, type Plugin } from '@/plugins/model'
import { usePlugin } from '@/plugins/usePlugins'
import { alongWith, useInstallOf } from '@/plugins/useInstallOf'
import { appPath } from '@/home/model'
import { queries, useUninstall } from '@/server/queries'
import { PluginSettings } from '@/settings/PluginSettings'
import { useTurnOn } from '@/settings/useTurnOn'
import { useQuery } from '@tanstack/react-query'

/** One plugin. Before it's installed this is what it offers; afterwards it's where you set it up. */
export function PluginPage() {
  const id = useParams().id!
  const { plugin: e, isPending, catalog } = usePlugin(id)
  if (!e) {
    if (isPending || catalog.isPending)
      return (
        <Page wide back="/plugins">
          <Loading />
        </Page>
      )
    return (
      <Page wide back="/plugins">
        <Message isPage title="Not found">
          {catalog.isOffline
            ? 'It isn’t installed, and the plugin store can’t be loaded without the internet.'
            : `There’s nothing called ${id}.`}
        </Message>
      </Page>
    )
  }
  return <Details key={e.id} plugin={e} />
}

function Details({ plugin: e }: { plugin: Plugin }) {
  const [isRemoving, setIsRemoving] = useState(false)
  // One for the button and the menu, so that either holds the other back and both ask the same.
  const install = useInstallOf(e)
  const [asking, setAsking] = useState<string>()
  // What it needs is in its details, which are asked first. Nothing is installed when they don't answer.
  const press = (version: string) => {
    if (install.isPending || install.isFinding) return
    void install.find().then((others) => others && (others.length ? setAsking(version) : install.start(version)))
  }
  const isBusy = install.isPending || install.isFinding
  const menu = useMenuItems(e, press, isBusy, () => setIsRemoving(true))
  return (
    <Page
      // What it offers fills a wide screen. Its settings are one column of rows, like any others.
      wide={!e.installed}
      title={e.name}
      heading={<Heading plugin={e} press={press} isBusy={isBusy} />}
      back={e.installed ? '/plugins' : '/plugins/add'}
      menu={menu}
    >
      {e.change && <ChangeNotice plugin={e} change={e.change} />}
      {e.installed?.cantRun && (
        <Notice>
          This plugin can’t run, because WebAssembly is disabled on this server.{' '}
          <Link className="font-medium text-primary" to="/settings/features?setting=plugins_wasm">
            Open Server features
          </Link>
        </Notice>
      )}
      {e.deprecated && <Notice>No longer maintained. {e.deprecated !== true && e.deprecated}</Notice>}
      {e.installed ? <Installed plugin={e} /> : <About plugin={e} />}
      {isRemoving && <Uninstall plugin={e} onClose={() => setIsRemoving(false)} />}
      <Confirm
        open={!!asking}
        title={`${e.installed ? 'Update' : 'Install'} ${e.name}?`}
        action={e.installed ? 'Update' : 'Install'}
        onClose={() => setAsking(undefined)}
        onConfirm={() => install.start(asking!)}
      >
        {alongWith(install.comesAlong)}
      </Confirm>
    </Page>
  )
}

interface Pressing {
  plugin: Plugin
  /** Installs this version, after asking when other plugins come along. */
  press: (version: string) => void
  isBusy: boolean
}

function Heading({ plugin: e, press, isBusy }: Pressing) {
  return (
    <div className="flex flex-col gap-5 @lg:flex-row @lg:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4 px-1">
        <PluginIcon plugin={e} size={72} />
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-bold tracking-tight break-words">{e.name}</h1>
          {e.line && <p className="mt-1 leading-snug text-muted-foreground">{e.line}</p>}
        </div>
      </div>
      <MainAction plugin={e} press={press} isBusy={isBusy} />
    </div>
  )
}

/** The one thing you most likely came to do. */
function MainAction({ plugin: e, press, isBusy }: Pressing) {
  const size = 'w-full px-7 @lg:w-auto'
  if (e.change?.step === 'done') return null
  const version = e.installed ? e.installed.update : e.version
  // While it's happening, the button stays where it was pressed and says so.
  const step = e.change?.step === 'working' || e.change?.step === 'waiting' ? e.change : undefined
  return (
    <div className="flex flex-none flex-col gap-3 @lg:flex-row">
      {e.installed?.open && (
        <ButtonLink variant={e.installed.update ? 'raised' : 'default'} className={size} to={appPath(e.id)}>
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
          <Button className={size} disabled={isBusy} onClick={() => press(version)}>
            {isBusy && <Spinner className="text-current" />}
            {e.installed ? 'Update' : 'Install'}
          </Button>
        )
      )}
    </div>
  )
}

const CHANGES: Record<Change['kind'], { working: string; done: string; failed: string }> = {
  install: {
    working: 'Installing…',
    done: 'Installed. Restart Signal K to start using it.',
    failed: 'Install failed.'
  },
  update: {
    working: 'Updating…',
    done: 'Updated. Restart Signal K to use the new version.',
    failed: 'Update failed.'
  },
  uninstall: {
    working: 'Uninstalling…',
    done: 'Uninstalled. Restart Signal K to finish.',
    failed: 'Uninstall failed.'
  }
}

function ChangeNotice({ plugin, change }: { plugin: Plugin; change: Change }) {
  const words = CHANGES[change.kind]
  const isOver = change.step === 'failed' || change.step === 'done'
  const log = useQuery({ ...queries.installLog(plugin.id), enabled: isOver }).data
  if (!isOver) return null
  const details = log?.log && <InstallLog name={plugin.id} log={log.log} code={log.code} />
  if (change.step === 'failed')
    return (
      <Notice>
        <span className="text-destructive">{words.failed}</span> {details}
      </Notice>
    )
  return (
    <Notice>
      <span role="status">{words.done}</span> {details}
    </Notice>
  )
}

function InstallLog({ name, log, code }: { name: string; log: string; code?: number }) {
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
      <summary className="min-h-8 cursor-pointer text-sm text-muted-foreground">Details</summary>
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

function Installed({ plugin: e }: { plugin: Plugin }) {
  const plugin = e.installed!.plugin
  return (
    <>
      <Overview plugin={e} />
      <div className="mt-6">
        {/* Nor a screen of its own, which would save them too. */}
        {plugin && !e.installed!.cantRun ? (
          <PluginSettings key={plugin.id} plugin={plugin} />
        ) : (
          <p className="px-1 text-muted-foreground">No settings</p>
        )}
      </div>
    </>
  )
}

function Overview({ plugin: e }: { plugin: Plugin }) {
  const { plugin, status, version, blockedUpdate, cantRun } = e.installed!
  const history = useQuery(queries.history).data
  const lastError = status?.lastError !== status?.message && status?.lastError
  // "Started" says nothing the switch doesn't. The last problem is worth knowing even once it has passed.
  const hasNews = !!status?.message && status.message !== 'Started' && !!plugin?.data?.enabled
  return (
    <Card>
      {/* The server takes no options for one that can't run, so the switch could only fail. */}
      {plugin && !cantRun && <Enabled plugin={plugin} />}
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
        line={blockedUpdate && 'Updates are disabled on this server'}
        to={addressOf(e, 'about')}
        end={version}
      />
    </Card>
  )
}

function Enabled({ plugin }: { plugin: NonNullable<NonNullable<Plugin['installed']>['plugin']> }) {
  const { isOn, isPending, set } = useTurnOn(plugin)
  return (
    <Row
      title="Enabled"
      htmlFor="enabled"
      end={
        <Switch
          id="enabled"
          // A plugin's own settings can have an "Enabled" too.
          aria-label={`${plugin.name} enabled`}
          checked={isOn}
          disabled={isPending}
          onCheckedChange={set}
        />
      }
    />
  )
}

/** Null when there are none, so that the page has no menu. */
function useMenuItems(e: Plugin, press: (version: string) => void, isBusy: boolean, onUninstall: () => void) {
  const update = hasUpdate(e) && e.installed?.update
  const canRemove = e.installed && !e.installed.bundled && e.change?.kind !== 'uninstall'
  // Not while the server holds this one where it is.
  const canChoose = e.isListed && !e.installed?.blockedUpdate && e.change?.step !== 'working'
  if (!e.website && !canRemove && !update && !canChoose) return null
  return (
    <>
      {update && (
        <DropdownMenuItem disabled={isBusy} onClick={() => press(update)}>
          <CircleArrowUp /> Update to {update}
        </DropdownMenuItem>
      )}
      {canChoose && (
        <DropdownMenuItem render={<Link to={addressOf(e, 'versions')} />}>
          <History /> Versions
        </DropdownMenuItem>
      )}
      {e.website && (
        <DropdownMenuItem render={<a href={e.website} target="_blank" rel="noreferrer" />}>
          <ExternalLink /> Website
        </DropdownMenuItem>
      )}
      {canRemove && (
        <DropdownMenuItem variant="destructive" disabled={isBusy} onClick={onUninstall}>
          <Trash2 /> Uninstall
        </DropdownMenuItem>
      )}
    </>
  )
}

function Uninstall({ plugin: e, onClose }: { plugin: Plugin; onClose: () => void }) {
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
