import { useDeferredValue, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import {
  Bell,
  Cable,
  CloudSun,
  Cog,
  Compass,
  Folder,
  Fuel,
  Gauge,
  Radio,
  Sailboat,
  Satellite,
  ShipWheel,
  Zap,
  type LucideIcon
} from 'lucide-react'
import { useParams, useSearchParams } from 'react-router'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { SearchField } from '@/components/SearchField'
import { useColumns } from '@/components/useColumns'
import { Button } from '@/components/ui/button'
import {
  ago,
  formatValue,
  groupName,
  groupOf,
  heardAt,
  itemName,
  leafName,
  levelName,
  levelOf,
  matches,
  rank,
  trailTo,
  type Item
} from '@/data/model'
import { useBoatData, useNow } from '@/data/useBoatData'
import { Disclosure } from '@/settings/Disclosure'
import { queries } from '@/server/queries'

/** A value counts as stale once it hasn't been heard from for this long. */
const STALE_MS = 60_000
const isStale = (item: Item, now: number) => {
  const time = heardAt(item)
  return time !== undefined && now - time > STALE_MS
}

/**
 * Where a level or value's page is: each part of the path is a step in the address, so environment.wind.speedApparent is
 * /data/environment/wind/speedApparent. Search words come along, so going back returns to the results.
 */
export const dataPath = (path: string, query = '') =>
  `/data${path ? `/${path.split('.').map(encodeURIComponent).join('/')}` : ''}${query ? `?q=${encodeURIComponent(query)}` : ''}`

const ICONS: Record<string, LucideIcon> = {
  navigation: Compass,
  environment: CloudSun,
  electrical: Zap,
  propulsion: Cog,
  tanks: Fuel,
  steering: ShipWheel,
  performance: Gauge,
  communication: Radio,
  design: Sailboat,
  sensors: Satellite,
  notifications: Bell,
  providers: Cable
}

type Groups = (readonly [string, Item[]])[]

function byGroup(items: readonly Item[]): Groups {
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    const group = groupOf(item.path)
    groups.set(group, [...(groups.get(group) ?? []), item])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || groupName(a).localeCompare(groupName(b)))
    .map(([group, list]) => [group, list.toSorted((a, b) => a.path.localeCompare(b.path))] as const)
}

type Column = { kind: 'level'; path: string } | { kind: 'results' } | { kind: 'value'; path: string }

const columnKey = (column: Column) => (column.kind === 'results' ? 'results' : `${column.kind}:${column.path}`)

/**
 * The boat's data as a column view, one column for each level of its paths: electrical, then batteries, then house, then
 * a value. A level lists its own values first, then the levels below it. A phone shows one column at a time, and a wider
 * screen shows the last few that fit, like Finder's columns.
 */
export function DataPage() {
  const at = (useParams()['*'] ?? '').split('/').filter(Boolean).join('.')
  const [search, setSearch] = useSearchParams()
  const find = search.get('q') ?? ''
  const query = useDeferredValue(find)
  const { items, isPending, error, refetch } = useBoatData()
  const frame = useRef<HTMLDivElement>(null)
  const columns = useColumns(frame)
  const sideBySide = columns > 1
  const results = useMemo(() => (query ? byGroup(items.filter((item) => matches(item, query))) : []), [items, query])
  const trail = useMemo((): Column[] => {
    if (query)
      return [{ kind: 'level', path: '' }, { kind: 'results' }, ...(at ? [{ kind: 'value', path: at } as const] : [])]
    const { levels, value } = trailTo(items, at)
    // A wide screen has room for the first group from the start, so it opens it.
    const first = !at && sideBySide ? levelOf(items, '').levels[0]?.path : undefined
    return [
      ...(first ? ['', first] : levels).map((path) => ({ kind: 'level', path }) as const),
      ...(value ? [{ kind: 'value', path: value } as const] : [])
    ]
  }, [items, at, query, sideBySide])
  const shown = trail.slice(-columns)
  const hidden = trail.length - shown.length
  const first = shown[0]!
  const item = at ? items.find((i) => i.path === at) : undefined

  const title =
    first.kind === 'level' ? levelName(first.path) : first.kind === 'results' ? 'Data' : item ? itemName(item) : at
  const parent = trail[hidden - 1]
  const back = !parent
    ? undefined
    : parent.kind === 'results'
      ? dataPath('', query)
      : dataPath(parent.kind === 'level' ? parent.path : '')
  const showSearch = shown.some((c) => c.kind === 'results' || (c.kind === 'level' && c.path === ''))

  const render = (column: Column, next?: Column) => {
    if (column.kind === 'value') return <ItemDetail item={item} isPending={isPending} named={column !== first} />
    if (column.kind === 'results')
      return !results.length ? (
        <Message title="Nothing matches">Try another word, or part of a path.</Message>
      ) : (
        <div className="*:first:mt-0">
          {results.map(([g, list]) => (
            <Section key={g} title={groupName(g)}>
              <Values items={list} name={itemName} open={at} query={query} stay={sideBySide} />
            </Section>
          ))}
        </div>
      )
    const level = levelOf(items, column.path)
    const values = level.own ? [level.own, ...level.values] : level.values
    const open = next && next.kind !== 'results' ? next.path : undefined
    return (
      <div className="space-y-6">
        {values.length > 0 && <Values items={values} name={leafName} open={open} query="" stay={sideBySide} />}
        {level.levels.length > 0 && (
          <Card>
            {level.levels.map(({ path, count }) => {
              const Icon = ICONS[path] ?? Folder
              return (
                <Row
                  key={path}
                  to={dataPath(path)}
                  state={sideBySide ? { stay: true } : undefined}
                  current={sideBySide && !query && path === open}
                  media={
                    column.path === '' && (
                      <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Icon className="size-6" />
                      </span>
                    )
                  }
                  title={levelName(path)}
                  end={<span className="tabular-nums">{count}</span>}
                />
              )
            })}
          </Card>
        )}
      </div>
    )
  }

  return (
    <Page title={title} back={back}>
      <div ref={frame}>
        {showSearch && (
          <SearchField
            label="Search the boat’s data"
            value={find}
            onChange={(value) => setSearch(value ? { q: value } : {}, { replace: true })}
          />
        )}
        {isPending ? (
          <Loading />
        ) : error && !items.length ? (
          <Message
            title="Couldn’t load the boat’s data"
            action={<Button onClick={() => void refetch()}>Try again</Button>}
          >
            {error.message}
          </Message>
        ) : !items.length ? (
          <Message title="No data yet">Data shows up here as connections and extensions send it.</Message>
        ) : (
          <div
            className={cn('grid items-start gap-6', showSearch && 'mt-6')}
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {shown.map((column, i) => (
              <section
                key={columnKey(column)}
                aria-label={
                  column.kind === 'value' ? 'Value' : column.kind === 'results' ? 'Results' : levelName(column.path)
                }
                className={cn(
                  'min-w-0',
                  // Every column but the last list stays put while that list scrolls.
                  sideBySide &&
                    i !== shown.findLastIndex((c) => c.kind !== 'value') &&
                    'sticky top-16 -m-1 max-h-[calc(100dvh-5rem)] overflow-y-auto p-1'
                )}
              >
                {render(column, shown[i + 1] ?? trail[hidden + i + 1])}
              </section>
            ))}
            {shown.length < columns && (
              <p className="sticky top-16 px-1 pt-8 text-center text-muted-foreground">
                Choose something to see where it comes from.
              </p>
            )}
          </div>
        )}
      </div>
    </Page>
  )
}

interface ValuesProps {
  items: Item[]
  /** How to name each value: within its level, or in full. */
  name: (item: Item) => string
  /** The value whose page is open beside the list. */
  open?: string
  query: string
  /** Whether opening a value keeps the list where it was, beside it. */
  stay: boolean
}

function Values({ items, name, open, query, stay }: ValuesProps) {
  const now = useNow()
  return (
    <Card>
      {items.map((item) => (
        <Row
          key={item.path}
          to={dataPath(item.path, query)}
          state={stay ? { stay: true } : undefined}
          current={stay && item.path === open}
          title={name(item)}
          line={
            isStale(item, now) ? (
              <span className="text-destructive">Last heard {ago(heardAt(item), now)}</span>
            ) : (
              item.$source
            )
          }
          end={
            <span className="max-w-[45cqw] truncate text-base text-foreground tabular-nums">
              {formatValue(item.value, item.meta)}
            </span>
          }
        />
      ))}
    </Card>
  )
}

/** `named` shows the value's name in the card, for when the page title is something else. */
function ItemDetail({ item, isPending, named }: { item?: Item; isPending: boolean; named: boolean }) {
  const aliases = useQuery(queries.sourceAliases).data ?? {}
  const now = useNow(1000)
  if (!item)
    return isPending ? (
      <Loading />
    ) : (
      <Message title="Nothing is reporting this">It may have stopped, or never started.</Message>
    )
  const sources = Object.entries(item.values).toSorted(([a], [b]) =>
    a === item.$source ? -1 : b === item.$source ? 1 : a.localeCompare(b)
  )
  const units = item.meta?.displayUnits?.symbol ?? item.meta?.units
  return (
    <>
      <Card className="p-5">
        <p className={named ? 'text-base font-medium' : 'text-sm text-muted-foreground'}>
          {named ? itemName(item) : groupName(groupOf(item.path))}
        </p>
        <p className="mt-1 text-4xl font-semibold tracking-tight break-words tabular-nums">
          {formatValue(item.value, item.meta)}
        </p>
        {item.meta?.description && <p className="mt-3 text-muted-foreground">{item.meta.description}</p>}
      </Card>
      {sources.length > 0 && (
        <Section
          title={sources.length === 1 ? 'Source' : 'Sources'}
          description={
            sources.length > 1 ? 'Signal K uses one at a time. Change which in Settings › Source priority.' : undefined
          }
        >
          <Card>
            {sources.map(([source, reading]) => (
              <Row
                key={source}
                title={aliases[source] ?? source}
                line={[source === item.$source && sources.length > 1 && 'In use', ago(heardAt(reading), now)]
                  .filter(Boolean)
                  .join(' · ')}
                end={
                  <span className="text-base text-foreground tabular-nums">
                    {formatValue(reading.value, item.meta)}
                  </span>
                }
              />
            ))}
            {sources.length > 1 && <Row to="/settings/priority" title="Source priority" />}
          </Card>
        </Section>
      )}
      <Section title="Details">
        <Card>
          <Row title="Path" end={<span className="font-mono text-sm break-all">{item.path}</span>} />
          {item.meta?.units && <Row title="Stored in" end={item.meta.units} />}
          {units && units !== item.meta?.units && <Row title="Shown in" end={units} />}
          {item.meta?.zones?.map((zone, i) => (
            <Row
              key={i}
              title={zone.message || zone.state || 'Zone'}
              line={zone.state}
              end={`${zone.lower === undefined ? '' : formatValue(zone.lower, item.meta)} – ${zone.upper === undefined ? '' : formatValue(zone.upper, item.meta)}`}
            />
          ))}
          <Disclosure title="As Signal K sends it">
            <pre className="overflow-auto px-4 py-3 font-mono text-[13px] leading-relaxed">
              {JSON.stringify(
                {
                  value: item.value,
                  $source: item.$source,
                  timestamp: item.timestamp,
                  meta: item.meta,
                  values: item.values
                },
                null,
                2
              )}
            </pre>
          </Disclosure>
        </Card>
      </Section>
    </>
  )
}
