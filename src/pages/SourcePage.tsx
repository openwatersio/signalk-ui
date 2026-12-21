import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ListFilter } from 'lucide-react'
import { useParams } from 'react-router'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Page, Section } from '@/components/Page'
import { SaveBar } from '@/components/SaveBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { ago, heardAt } from '@/data/model'
import { connectionOf, connectionsOf, deviceInfo, deviceLine, deviceName, deviceOf, fromSource } from '@/data/sources'
import { useBoatData, useNow } from '@/data/useBoatData'
import { addressOf } from '@/extensions/ExtensionList'
import { Field } from '@/pages/ValueSettings'
import { queries, useRenameSource } from '@/server/queries'

/**
 * Where a device's page is, under its connection in Settings. An extension's own data has no device, so the connection's
 * ID stands in for it.
 */
export const devicePath = (ref: string) =>
  `/settings/connections/${encodeURIComponent(connectionOf(ref))}/devices/${encodeURIComponent(deviceOf(ref) || ref)}`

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

/** Picks one source to show the data of, from every connection's devices. */
export function SourceFilter({ source, onChange }: { source?: string; onChange: (source?: string) => void }) {
  const { items } = useBoatData()
  const connections = useMemo(() => connectionsOf(items), [items])
  const sourceName = useSourceName()
  const connectionName = useConnectionName()
  const [isOpen, setIsOpen] = useState(false)
  const choose = (ref?: string) => {
    onChange(ref)
    setIsOpen(false)
  }
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <Button
            variant={source ? 'secondary' : 'ghost'}
            size="icon"
            className="size-11 flex-none rounded-full"
            aria-label="Show data from one source"
          />
        }
      >
        <ListFilter className="size-5" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-2">
        <PopoverTitle className="px-2 pt-2">Show data from</PopoverTitle>
        <ul className="mt-1">
          <Choice title="Every source" isChosen={!source} onChoose={() => choose(undefined)} />
          {[...connections].map(([connection, refs]) =>
            // An extension's own data has no devices, so it's a choice of its own.
            refs.length === 1 && !deviceOf(refs[0]!) ? (
              <Choice
                key={connection}
                title={sourceName(refs[0]!)}
                isChosen={refs[0] === source}
                onChoose={() => choose(refs[0])}
              />
            ) : (
              <li key={connection} className="mt-2">
                <p className="px-2 py-1 text-sm text-muted-foreground">{connectionName(connection).name}</p>
                <ul>
                  {refs.map((ref) => (
                    <Choice key={ref} title={sourceName(ref)} isChosen={ref === source} onChoose={() => choose(ref)} />
                  ))}
                </ul>
              </li>
            )
          )}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

function Choice({ title, isChosen, onChoose }: { title: string; isChosen: boolean; onChoose: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={isChosen}
        className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-muted"
        onClick={onChoose}
      >
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {isChosen && <Check className="size-4 flex-none text-primary" />}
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
  const params = useParams()
  const connection = params.id!
  const device = params.device!
  const source = device === connection ? connection : `${connection}.${device}`
  const { items, isPending } = useBoatData()
  const reported = useMemo(() => fromSource(items, source), [items, source])
  const aliases = useAliases()
  const info = deviceInfo(useQuery(queries.sources).data, source)
  const configured = useQuery(queries.connections).data?.some((c) => c.id === connection)
  const { name: connectionName, isExtension, packageName } = useConnectionName()(connection)
  const now = useNow(1000)
  const fallback = deviceOf(source) ? deviceName(source, {}, info) : connectionName
  const title = aliases[source] ?? fallback
  const last = Math.max(0, ...reported.map((item) => heardAt(item) ?? 0))
  const n2k = info?.n2k
  const details = [
    ['Made by', n2k?.manufacturerCode],
    ['Model', n2k?.modelId],
    ['Instance', n2k?.deviceInstance],
    ['Serial number', n2k?.modelSerialCode],
    ['Software', n2k?.softwareVersionCode],
    ['Talker ID', info?.talker]
  ].filter(([, value]) => value !== undefined && value !== '')
  return (
    <Page title={title} back={configured ? `/settings/connections/${encodeURIComponent(connection)}` : '/settings'}>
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
            title="Data it sends"
            end={reported.length ? `${reported.length}` : undefined}
          />
          {isExtension && packageName ? (
            <Row to={addressOf({ id: packageName })} title={connectionName} line="Extension" />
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
      <Section title="Name">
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
          onUndo={() => setName(initial)}
          onSave={() =>
            rename.mutate(
              { ref: source, name },
              {
                onSuccess: () => toast.success('Saved'),
                onError: (error) => toast.error('Couldn’t save', { description: error.message })
              }
            )
          }
        />
      )}
      <LeaveGuard when={isChanged && !rename.isPending} />
    </>
  )
}
