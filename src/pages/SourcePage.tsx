import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronLeft, ChevronRight, ListFilter } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { useNames } from '@/lib/address'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Page, Section } from '@/components/Page'
import { SaveBar } from '@/components/SaveBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { ago, heardAt, type Item } from '@/data/model'
import {
  connectionOf,
  connectionsOf,
  deviceInfo,
  deviceLine,
  deviceName,
  deviceOf,
  fromSource,
  isFrom,
  sourceAt
} from '@/data/sources'
import { useBoatData, useNow } from '@/data/useBoatData'
import { addressOf } from '@/plugins/PluginList'
import { Field } from '@/components/Field'
import { queries, useAdminQuery, useRenameSource } from '@/server/queries'
import { BOAT_ADDRESS } from '@/settings/pages'

/**
 * Where a device's page is, under its connection in Settings. A plugin's own data has no device, so the connection's
 * ID stands in for it.
 */
/**
 * Where a source's page is. A source with no device is at its connection's name, where a device of that name would be
 * too, so that device's address says which it is.
 */
export const devicePath = (ref: string) =>
  `/settings/connections/${encodeURIComponent(connectionOf(ref))}/devices/${encodeURIComponent(deviceOf(ref) || ref)}${
    deviceOf(ref) === connectionOf(ref) ? '?device' : ''
  }`

/** What to call a connection, and whether it's a plugin's own data, with the plugin's package. */
export function useConnectionName() {
  const plugins = useAdminQuery(queries.plugins).data
  return (connection: string) => {
    const plugin = plugins?.find((p) => p.id === connection)
    return { name: plugin?.name ?? connection, isPlugin: !!plugin, packageName: plugin?.packageName }
  }
}

export function useAliases() {
  return useAdminQuery(queries.sourceAliases).data ?? {}
}

/** Sources the server itself labels, rather than a connection, a plugin or an app. */
const SERVER_NAMES: Record<string, string> = {
  defaults: 'Defaults',
  'signalk-server': 'Signal K server',
  'self.notificationhandler': 'Notifications'
}

/** What to call any source: its device's name, or for a plugin's own data, the plugin. */
export function useSourceName() {
  const aliases = useAliases()
  const tree = useQuery(queries.sources).data
  const named = useConnectionName()
  return (ref: string) =>
    aliases[ref] ??
    SERVER_NAMES[ref] ??
    (deviceOf(ref) ? deviceName(ref, aliases, deviceInfo(tree, ref)) : named(ref).name)
}

/**
 * Splits the sources into connections and every other source: plugins, apps, and the server's own data. Each comes
 * with its devices. A label with devices that no plugin or the server owns counts as a connection too, because some
 * connections label their data with their bus, like can0, instead of their ID.
 */
function useSourceGroups(items: readonly Item[]) {
  const plugins = useAdminQuery(queries.plugins).data
  const configured = useAdminQuery(queries.connections).data
  return useMemo(() => {
    const isPlugin = new Set(plugins?.map((p) => p.id))
    const isConfigured = new Set(configured?.map((c) => c.id))
    const connections: Group[] = []
    const others: Group[] = []
    for (const [connection, refs] of connectionsOf(items)) {
      const isServer = connection === 'self' || refs.some((ref) => ref in SERVER_NAMES)
      const isConnection =
        isConfigured.has(connection) || (!isPlugin.has(connection) && !isServer && refs.some(deviceOf))
      ;(isConnection ? connections : others).push({ connection, refs })
    }
    return { connections, others }
  }, [items, plugins, configured])
}

type Group = { connection: string; refs: string[] }

/** Whether a group is a list to open, rather than one source to pick. */
const opens = ({ refs }: Group) => refs.length > 1 || (!!deviceOf(refs[0]!) && !(refs[0]! in SERVER_NAMES))

/**
 * Picks one source to show the data of, or everything from one connection or plugin. It opens on the connections,
 * with every other source behind one row, and each opens its own list, so a boat with dozens of devices and plugins
 * still fits.
 */
export function SourceFilter({
  items,
  source,
  onChange
}: {
  /** The data whose sources to pick from. */
  items: readonly Item[]
  source?: string
  onChange: (source?: string) => void
}) {
  const { connections, others } = useSourceGroups(items)
  const sourceName = useSourceName()
  const connectionName = useConnectionName()
  const [isOpen, setIsOpen] = useState(false)
  // The lists opened so far, each a connection's ID or every other source, so Back goes up one.
  const [stack, setStack] = useState<string[]>([])
  const view = stack.at(-1)
  // Opening a list removes the row that was tapped. Focus would fall to the page and close the popover, so it goes to
  // the new list's first button instead.
  const popup = useRef<HTMLDivElement>(null)
  const moved = useRef(false)
  useEffect(() => {
    if (moved.current) popup.current?.querySelector('button')?.focus()
    moved.current = false
  }, [stack])
  const go = (next: string[]) => {
    moved.current = true
    setStack(next)
  }
  const choose = (ref: string) => {
    onChange(ref)
    setIsOpen(false)
    setStack([])
  }
  const chosenIn = (groups: Group[]) =>
    source && groups.some(({ connection, refs }) => connection === source || refs.some((ref) => isFrom(ref, source)))
      ? sourceName(source)
      : undefined
  const kind = ({ connection, refs }: Group) =>
    refs.some((ref) => ref in SERVER_NAMES)
      ? 'Signal K'
      : connectionName(connection).isPlugin
        ? 'Plugin'
        : 'App or other client'
  const row = (group: Group, line?: string) =>
    opens(group) ? (
      <GroupRow
        key={group.connection}
        title={connectionName(group.connection).name}
        line={line}
        chosen={chosenIn([group])}
        onOpen={() => go([...stack, group.connection])}
      />
    ) : (
      <Choice
        key={group.connection}
        title={sourceName(group.refs[0]!)}
        line={line}
        isChosen={group.refs[0] === source}
        onChoose={() => choose(group.refs[0]!)}
      />
    )
  const open = view && view !== OTHERS ? [...connections, ...others].find((g) => g.connection === view) : undefined
  return (
    <Popover
      open={isOpen}
      onOpenChange={(next) => {
        setIsOpen(next)
        if (!next) setStack([])
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant={source ? 'secondary' : 'ghost'}
            size="icon"
            className="size-11 flex-none rounded-full"
            aria-label="Filter by source"
            title="Filter by source"
          />
        }
      >
        <ListFilter className="size-5" />
      </PopoverTrigger>
      <PopoverContent ref={popup} align="end" className="w-80 p-2">
        {view ? (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="size-11 flex-none rounded-full"
              aria-label="Back"
              onClick={() => go(stack.slice(0, -1))}
            >
              <ChevronLeft className="size-5" />
            </Button>
            <PopoverTitle className="min-w-0 truncate">
              {view === OTHERS ? 'Other sources' : connectionName(view).name}
            </PopoverTitle>
          </div>
        ) : (
          <PopoverTitle className="px-2 pt-2">Filter by source</PopoverTitle>
        )}
        <ul className="mt-1">
          {view === OTHERS ? (
            others.map((group) => row(group, kind(group)))
          ) : open ? (
            <>
              {open.refs.length > 1 && (
                <Choice title="All" isChosen={source === open.connection} onChoose={() => choose(open.connection)} />
              )}
              {open.refs.map((ref) => (
                <Choice key={ref} title={sourceName(ref)} isChosen={ref === source} onChoose={() => choose(ref)} />
              ))}
            </>
          ) : (
            <>
              {connections.map((group) => row(group))}
              {others.length > 0 && (
                <GroupRow title="Other sources" chosen={chosenIn(others)} onOpen={() => go([OTHERS])} />
              )}
            </>
          )}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

/** The list of sources that aren't connections, which no connection's ID can clash with because IDs have no spaces. */
const OTHERS = 'other sources'

function Choice({
  title,
  line,
  isChosen,
  onChoose
}: {
  title: string
  line?: string
  isChosen: boolean
  onChoose: () => void
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={isChosen}
        className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted"
        onClick={onChoose}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate">{title}</span>
          {line && <span className="block truncate text-sm text-muted-foreground">{line}</span>}
        </span>
        {isChosen && <Check className="size-4 flex-none text-primary" />}
      </button>
    </li>
  )
}

/** A row that opens a list of sources, naming the one chosen from it. */
function GroupRow({
  title,
  line,
  chosen,
  onOpen
}: {
  title: string
  line?: string
  chosen?: string
  onOpen: () => void
}) {
  return (
    <li>
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted"
        onClick={onOpen}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate">{title}</span>
          {chosen ? (
            <span className="block truncate text-sm text-primary">{chosen}</span>
          ) : (
            line && <span className="block truncate text-sm text-muted-foreground">{line}</span>
          )}
        </span>
        <ChevronRight className="size-4 flex-none text-muted-foreground" />
      </button>
    </li>
  )
}

/** The devices behind a connection, for its page in Settings. */
export function ConnectionDevices({ connection }: { connection: string }) {
  const { items } = useBoatData()
  const refs = useMemo(() => connectionsOf(items).get(connection) ?? [], [items, connection])
  const aliases = useAliases()
  const tree = useQuery(queries.sources).data
  if (!refs.length) return null
  return (
    <Section title="Devices">
      <Card>
        {refs.map((ref) => (
          <Row
            key={ref}
            to={devicePath(ref)}
            title={deviceOf(ref) ? deviceName(ref, aliases, deviceInfo(tree, ref)) : (aliases[ref] ?? ref)}
            line={deviceLine(ref, aliases, deviceInfo(tree, ref))}
          />
        ))}
      </Card>
    </Section>
  )
}

/**
 * One device: what it is, when it was last heard, the name it shows under, and a way to the data it sends. Clearing the
 * name goes back to the one Signal K gives it.
 */
export function SourcePage() {
  const params = useNames()
  const connection = params.id!
  const device = params.device!
  const source = sourceAt(connection, device, useSearchParams()[0].has('device'))
  const { items, isPending } = useBoatData()
  const reported = useMemo(() => fromSource(items, source), [items, source])
  const aliases = useAliases()
  const info = deviceInfo(useQuery(queries.sources).data, source)
  const configured = useAdminQuery(queries.connections).data?.some((c) => c.id === connection)
  const { name: connectionName, isPlugin, packageName } = useConnectionName()(connection)
  const now = useNow(1000)
  const fallback = deviceOf(source) ? deviceName(source, {}, info) : connectionName
  const title = aliases[source] ?? fallback
  const last = Math.max(0, ...reported.map((item) => heardAt(item) ?? 0))
  const n2k = info?.n2k
  const details = [
    ['Manufacturer', n2k?.manufacturerCode],
    ['Model', n2k?.modelId],
    ['Instance', n2k?.deviceInstance],
    ['Serial number', n2k?.modelSerialCode],
    ['Software version', n2k?.softwareVersionCode],
    ['Talker ID', info?.talker]
  ].filter(([, value]) => value !== undefined && value !== '')
  return (
    <Page title={title} back={configured ? `/settings/connections/${encodeURIComponent(connection)}` : BOAT_ADDRESS}>
      <Card>
        {details.map(([name, value]) => (
          <Row key={String(name)} title={name} end={String(value)} />
        ))}
        <Row title="Source" end={<span className="font-mono text-sm break-all">{source}</span>} />
        <Row title="Last heard" end={isPending ? '…' : last ? ago(last, now) : 'Not since Signal K started'} />
      </Card>
      <Section>
        <Card>
          <Row
            to={`/data?source=${encodeURIComponent(source)}`}
            title="Data"
            end={reported.length ? `${reported.length}` : undefined}
          />
          {isPlugin && packageName ? (
            <Row to={addressOf({ id: packageName })} title={connectionName} line="Plugin" />
          ) : (
            configured &&
            deviceOf(source) && (
              <Row
                to={`/settings/connections/${encodeURIComponent(connection)}`}
                title={connectionName}
                line="Connection"
              />
            )
          )}
        </Card>
      </Section>
      <DeviceName key={source} source={source} initial={aliases[source] ?? ''} fallback={fallback} />
    </Page>
  )
}

function DeviceName({ source, initial, fallback }: { source: string; initial: string; fallback: string }) {
  const rename = useRenameSource()
  const [name, setName] = useState(initial)
  const isChanged = name.trim() !== initial
  return (
    <>
      <Section>
        <Card>
          <Field label="Name" hint="Shown wherever this device’s data is.">
            {(id) => (
              <Input id={id} value={name} placeholder={fallback} onChange={(event) => setName(event.target.value)} />
            )}
          </Field>
        </Card>
      </Section>
      {(isChanged || rename.isPending) && (
        <SaveBar
          status={rename.isPending ? 'Saving…' : 'Not saved yet'}
          isSaving={rename.isPending}
          onCancel={() => setName(initial)}
          onSave={() =>
            rename.mutate(
              { ref: source, name },
              {
                onError: (error) => toast.error('Couldn’t save', { description: error.message })
              }
            )
          }
        />
      )}
      <LeaveGuard when={isChanged} isSaving={rename.isPending} />
    </>
  )
}
