import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Cable, Puzzle } from 'lucide-react'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { addressOf } from '@/extensions/ExtensionList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ago, heardAt, type Item } from '@/data/model'
import { connectionOf, deviceInfo, deviceLine, deviceName, deviceOf } from '@/data/sources'
import { useNow } from '@/data/useBoatData'
import { queries, useRenameSource } from '@/server/queries'

/** Where a connection's devices are listed. */
export const connectionPath = (connection: string) => `/data/sources/${encodeURIComponent(connection)}`

/**
 * Where one source's data is: its connection, then its device, then the path. An extension's own data has no device, so
 * the connection's ID stands in for it.
 */
export const sourcePath = (ref: string, path = '') =>
  `${connectionPath(connectionOf(ref))}/${encodeURIComponent(deviceOf(ref) || ref)}${
    path ? `/${path.split('.').map(encodeURIComponent).join('/')}` : ''
  }`

/** The source a connection and device in an address stand for. */
export const refFrom = (connection: string, device: string) =>
  device === connection ? connection : `${connection}.${device}`

/** What to call a connection, and whether it's an extension's own data, with the extension's package. */
export function useConnectionName() {
  const plugins = useQuery(queries.plugins).data
  return (connection: string) => {
    const plugin = plugins?.find((p) => p.id === connection)
    return { name: plugin?.name ?? connection, isExtension: !!plugin, packageName: plugin?.packageName }
  }
}

export function useAliases() {
  return useQuery(queries.sourceAliases).data ?? {}
}

/** What to call any source: its device's name, or for an extension's own data, the extension. */
export function useSourceName() {
  const aliases = useAliases()
  const tree = useQuery(queries.sources).data
  const named = useConnectionName()
  return (ref: string) =>
    deviceOf(ref) ? deviceName(ref, aliases, deviceInfo(tree, ref)) : (aliases[ref] ?? named(ref).name)
}

/** How a connection is doing, from what the server last said about it and how much it's sending. */
function useHealth(connection: string) {
  // Extensions often send only when something changes, so a quiet one isn't a problem.
  const isExtension = useConnectionName()(connection).isExtension
  const status = useQuery(queries.statuses).data?.find((s) => s.statusType === 'provider' && s.id === connection)
  const rate = useQuery(queries.statistics).data?.providerStatistics?.[connection]?.deltaRate
  if (isExtension) return { text: undefined, isProblem: false }
  if (status?.type === 'error') return { text: status.message, isProblem: true }
  const flow = rate === undefined ? undefined : rate ? `${Math.round(rate)} updates a second` : 'No data coming in'
  return { text: [flow, status?.message].filter(Boolean).join(' · ') || undefined, isProblem: rate === 0 }
}

function ConnectionIcon({ isExtension }: { isExtension: boolean }) {
  const Icon = isExtension ? Puzzle : Cable
  return (
    <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-primary/10 text-primary">
      <Icon className="size-6" />
    </span>
  )
}

/**
 * The lists at the top of Data. Connections are the inputs set up in Settings, such as an NMEA 2000 gateway, and come
 * first because they carry most of the boat's data; a connection set up but sending nothing is listed too. Sources are
 * everything else that reports data, such as extensions.
 */
export function SourcesList({ connections, open }: { connections: Map<string, string[]>; open?: string }) {
  const named = useConnectionName()
  const configured = useQuery(queries.connections).data
  // Without the connections list, which needs an admin, anything that isn't an extension is taken for a connection.
  const isConnection = (id: string) => (configured ? configured.some((c) => c.id === id) : !named(id).isExtension)
  const ids = [...new Set([...(configured ?? []).map((c) => c.id), ...connections.keys()])].sort((a, b) =>
    named(a).name.localeCompare(named(b).name)
  )
  const lists = [
    ['Connections', ids.filter(isConnection)],
    ['Sources', ids.filter((id) => !isConnection(id))]
  ] as const
  return (
    <>
      {lists.map(
        ([title, list]) =>
          list.length > 0 && (
            <div key={title}>
              <h2 className="mb-2 px-1 text-[17px] leading-6 font-semibold">{title}</h2>
              <Card>
                {list.map((id) => (
                  <ConnectionRow key={id} connection={id} refs={connections.get(id) ?? []} current={id === open} />
                ))}
              </Card>
            </div>
          )
      )}
    </>
  )
}

function ConnectionRow({ connection, refs, current }: { connection: string; refs: string[]; current: boolean }) {
  const { name, isExtension } = useConnectionName()(connection)
  const health = useHealth(connection)
  const sourceName = useSourceName()
  const only = refs.length === 1 ? refs[0] : undefined
  return (
    <Row
      to={only ? sourcePath(only) : connectionPath(connection)}
      current={current}
      media={<ConnectionIcon isExtension={isExtension} />}
      title={name}
      line={
        health.isProblem ? (
          <span className="text-destructive">{health.text}</span>
        ) : only ? (
          deviceOf(only) && sourceName(only)
        ) : refs.length ? (
          `${refs.length} devices`
        ) : (
          'Nothing coming in'
        )
      }
    />
  )
}

/** Where a connection's settings are: its own page for a connection, its extension's page for an extension. */
function settingsOf(connection: string, packageName?: string) {
  return packageName ? addressOf({ id: packageName }) : `/settings/connections/${encodeURIComponent(connection)}`
}

/** A connection, its health, and the devices behind it. */
export function ConnectionColumn({ connection, refs, open }: { connection: string; refs: string[]; open?: string }) {
  const { name, packageName } = useConnectionName()(connection)
  const health = useHealth(connection)
  const aliases = useAliases()
  const tree = useQuery(queries.sources).data
  return (
    <div className="space-y-6">
      <Card>
        <div className="px-4 pt-4 pb-2">
          <p className="text-base font-medium">{name}</p>
          {health.text && (
            <p className={health.isProblem ? 'mt-1 text-destructive' : 'mt-1 text-muted-foreground'}>{health.text}</p>
          )}
        </div>
        <Row to={settingsOf(connection, packageName)} title="Settings" />
      </Card>
      {refs.length === 0 ? (
        <p className="px-1 text-muted-foreground">Nothing is coming in from this connection.</p>
      ) : (
        <Card>
          {refs.map((ref) => (
            <Row
              key={ref}
              to={sourcePath(ref)}
              current={ref === open}
              title={deviceName(ref, aliases, deviceInfo(tree, ref))}
              line={deviceLine(ref, aliases, deviceInfo(tree, ref))}
            />
          ))}
        </Card>
      )}
    </div>
  )
}

/**
 * The top of a device's data: what it is, when it was last heard, and its name. When it's the only device on its
 * connection, the connection's health and settings are here too, since there's no column for the connection.
 */
export function DeviceCard({ source, items, isOnly }: { source: string; items: readonly Item[]; isOnly: boolean }) {
  const aliases = useAliases()
  const info = deviceInfo(useQuery(queries.sources).data, source)
  const login = useQuery(queries.login).data
  const canRename = !!login && (!login.authenticationRequired || login.userLevel === 'admin')
  const now = useNow(1000)
  const connection = connectionOf(source)
  const { name: connectionName, packageName } = useConnectionName()(connection)
  const health = useHealth(connection)
  const [draft, setDraft] = useState<string>()
  const name = deviceOf(source) ? deviceName(source, aliases, info) : (aliases[source] ?? connectionName)
  const fallback = deviceOf(source) ? deviceName(source, {}, info) : connectionName
  const last = Math.max(...items.map((item) => heardAt(item) ?? 0))
  const n2k = info?.n2k
  const details = [
    ['Made by', n2k?.manufacturerCode],
    ['Model', n2k?.modelId],
    ['Instance', n2k?.deviceInstance],
    ['Serial number', n2k?.modelSerialCode],
    ['Software', n2k?.softwareVersionCode]
  ].filter(([, value]) => value !== undefined && value !== '')
  return (
    <Card className="mb-6">
      <div className="px-4 pt-4 pb-2">
        {draft === undefined ? (
          <p className="text-base font-medium break-words">{name}</p>
        ) : (
          <Rename source={source} draft={draft} setDraft={setDraft} fallback={fallback} />
        )}
        <p className="mt-1 text-sm text-muted-foreground">
          {[deviceOf(source) && !isOnly && connectionName, last > 0 && `Last heard ${ago(last, now)}`]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {isOnly && health.text && (
          <p className={health.isProblem ? 'mt-1 text-sm text-destructive' : 'mt-1 text-sm text-muted-foreground'}>
            {health.text}
          </p>
        )}
      </div>
      {details.map(([title, value]) => (
        <Row key={String(title)} title={title} end={String(value)} />
      ))}
      <Row title="Source" end={<span className="font-mono text-sm break-all">{source}</span>} />
      {isOnly && <Row to={settingsOf(connection, packageName)} title="Settings" />}
      {canRename && draft === undefined && (
        <button
          type="button"
          className="flex min-h-14 w-full items-center px-4 text-left text-base outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted"
          onClick={() => setDraft(aliases[source] ?? '')}
        >
          Rename
        </button>
      )}
    </Card>
  )
}

/** Changing a device's name. Clearing it goes back to the name Signal K gives it. */
function Rename({
  source,
  draft,
  setDraft,
  fallback
}: {
  source: string
  draft: string
  setDraft: (draft?: string) => void
  fallback: string
}) {
  const rename = useRenameSource()
  const save = () =>
    rename.mutate(
      { ref: source, name: draft },
      {
        onSuccess: () => {
          setDraft(undefined)
          toast.success('Renamed')
        },
        onError: (error) => toast.error('Couldn’t rename it', { description: error.message })
      }
    )
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Input
        autoFocus
        aria-label="Name"
        placeholder={fallback}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && setDraft(undefined)}
      />
      <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(undefined)}>
        Cancel
      </Button>
      <Button type="submit" size="sm" disabled={rename.isPending}>
        Save
      </Button>
    </form>
  )
}
