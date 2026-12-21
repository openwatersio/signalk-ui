import { useDeferredValue, useEffect, useMemo, useRef } from 'react'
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
  Plus,
  Radio,
  Sailboat,
  Satellite,
  ShipWheel,
  Zap,
  type LucideIcon
} from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ButtonLink } from '@/components/ButtonLink'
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
import { LEVEL_NAMES, type Level } from '@/data/meta'
import { useBoatData, useNow } from '@/data/useBoatData'
import { LimitEditor } from '@/pages/LimitEditor'
import { ValueSettings } from '@/pages/ValueSettings'
import { SAVED } from '@/settings/saved'
import { Disclosure } from '@/settings/Disclosure'
import { queries } from '@/server/queries'

/**
 * Where a level or value's page is: each part of the path is a step in the address, so environment.wind.speedApparent is
 * /data/environment/wind/speedApparent. Search words come along, so going back returns to the results.
 */
export const dataPath = (path: string, query = '') =>
  `/data${path ? `/${path.split('.').map(encodeURIComponent).join('/')}` : ''}${query ? `?q=${encodeURIComponent(query)}` : ''}`

/** Where a value's settings open, beside or in place of its page. */
const editPath = (path: string, query = '', limit?: number | 'new') =>
  `${dataPath(path, query)}${query ? '&' : '?'}${limit === undefined ? 'edit' : `limit=${limit}`}`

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
 * a value. A level lists the levels below it first, then its own values. A phone shows one column at a time. A wider
 * screen shows as many as fit, like Finder's columns, and scrolls sideways to the earlier ones.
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
    const first = !at && sideBySide ? levelOf(items, '').levels[0] : undefined
    return [
      ...(first ? ['', first] : levels).map((path) => ({ kind: 'level', path }) as const),
      ...(value ? [{ kind: 'value', path: value } as const] : [])
    ]
  }, [items, at, query, sideBySide])
  const item = at ? items.find((i) => i.path === at) : undefined
  const limitParam = search.get('limit')
  const limit =
    limitParam === 'new' ? 'new' : limitParam !== null && /^\d+$/.test(limitParam) ? Number(limitParam) : undefined
  const isEditing = (search.has('edit') || limit !== undefined) && !!item
  const navigate = useNavigate()
  const strip = useFollow(trail.map(columnKey).join(' '), isPending)

  // Side by side, every column is there to scroll back to. A phone shows the last one.
  const shown = sideBySide ? trail : trail.slice(-1)
  const only = shown[0]!
  // Back steps up one level everywhere, for anyone who doesn't think to scroll sideways.
  const parent = sideBySide && !at ? undefined : trail.at(-2)
  const title = sideBySide
    ? 'Data'
    : only.kind === 'level'
      ? levelName(only.path)
      : only.kind === 'results'
        ? 'Data'
        : item
          ? itemName(item)
          : at
  const back = isEditing
    ? dataPath(at, query)
    : !parent
      ? undefined
      : parent.kind === 'results'
        ? dataPath('', query)
        : dataPath(parent.kind === 'level' ? parent.path : '')
  const showSearch = sideBySide || only.kind === 'results' || (only.kind === 'level' && only.path === '')

  const close = (saved: boolean) =>
    void navigate(dataPath(at, query), { replace: true, state: saved ? SAVED : undefined })

  const render = (column: Column, next?: Column) => {
    if (column.kind === 'value')
      return isEditing ? (
        limit !== undefined ? (
          <LimitEditor item={item!} limit={limit} onClose={close} />
        ) : (
          <ValueSettings item={item!} onClose={close} />
        )
      ) : (
        <ItemDetail
          item={item}
          isPending={isPending}
          named={sideBySide}
          editTo={editPath(at, query)}
          limitTo={(which) => editPath(at, query, which)}
        />
      )
    if (column.kind === 'results')
      return !results.length ? (
        <Message title="Nothing matches">Try another word, or part of a path.</Message>
      ) : (
        <div className="*:first:mt-0">
          {results.map(([g, list]) => (
            <Section key={g} title={groupName(g)}>
              <Values items={list} name={itemName} open={sideBySide ? at : undefined} query={query} />
            </Section>
          ))}
        </div>
      )
    const level = levelOf(items, column.path)
    const values = level.own ? [level.own, ...level.values] : level.values
    const open = sideBySide && next && next.kind !== 'results' ? next.path : undefined
    return (
      <div className="space-y-6">
        {level.levels.length > 0 && (
          <Card>
            {level.levels.map((path) => {
              const Icon = ICONS[path] ?? Folder
              return (
                <Row
                  key={path}
                  to={dataPath(path)}
                  current={!query && path === open}
                  media={
                    column.path === '' && (
                      <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Icon className="size-6" />
                      </span>
                    )
                  }
                  title={levelName(path)}
                />
              )
            })}
          </Card>
        )}
        {values.length > 0 && <Values items={values} name={leafName} open={open} query="" />}
      </div>
    )
  }

  return (
    <Page title={title} back={back} backGoesUp fill={sideBySide}>
      <div ref={frame} className={cn(sideBySide && 'flex h-full flex-col')}>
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
            ref={strip}
            className={cn(
              showSearch && !sideBySide && 'mt-6',
              // Columns scroll sideways a whole column at a time, and each scrolls down on its own.
              sideBySide && '-mx-1 grid min-h-0 flex-1 snap-x snap-mandatory grid-flow-col gap-4 overflow-x-auto'
            )}
            style={
              sideBySide
                ? {
                    gridAutoColumns: `calc((100% - ${columns - 1}rem) / ${columns})`,
                    gridTemplateRows: 'minmax(0, 1fr)'
                  }
                : undefined
            }
          >
            {shown.map((column, i) => (
              <section
                // Keyed by depth, so picking something else at the same depth changes the column in place. Replacing
                // it would make the browser re-snap the strip to another column, then slide back.
                key={i}
                aria-label={
                  column.kind === 'value' ? 'Value' : column.kind === 'results' ? 'Results' : levelName(column.path)
                }
                className={cn(
                  'min-w-0',
                  // Columns scroll without a bar, as in Finder. Being cut off at the bottom shows there's more.
                  sideBySide && 'snap-start [scrollbar-width:none] overflow-y-auto fade-top px-1 pb-4'
                )}
              >
                {render(column, shown[i + 1])}
              </section>
            ))}
            {sideBySide && shown.length < columns && (
              <p className="snap-start px-1 pt-14 text-center text-muted-foreground">
                Choose something to see where it comes from.
              </p>
            )}
          </div>
        )}
      </div>
    </Page>
  )
}

/** Scrolls the strip of columns to its end whenever the trail changes, so the newest column slides into view. */
function useFollow(trail: string, isPending: boolean) {
  const strip = useRef<HTMLDivElement>(null)
  const hasScrolled = useRef(false)
  useEffect(() => {
    const element = strip.current
    if (!element) return
    // Already showing the end, as after picking something else in the last column. Scrolling anyway makes Safari re-snap.
    if (hasScrolled.current && element.scrollLeft + element.clientWidth >= element.scrollWidth - 1) return
    // The first time it jumps. After that it slides, unless motion is turned down.
    const slides = hasScrolled.current && !matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollTo({ left: element.scrollWidth, behavior: slides ? 'smooth' : 'instant' })
    hasScrolled.current = true
  }, [trail, isPending])
  return strip
}

interface ValuesProps {
  items: Item[]
  /** How to name each value: within its level, or in full. */
  name: (item: Item) => string
  /** The value whose page is open beside the list. */
  open?: string
  query: string
}

function Values({ items, name, open, query }: ValuesProps) {
  return (
    <Card>
      {items.map((item) => (
        <Row
          key={item.path}
          to={dataPath(item.path, query)}
          current={item.path === open}
          title={name(item)}
          line={item.timedOut ? <span className="text-destructive">Timed out</span> : item.$source}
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

interface ItemDetailProps {
  item?: Item
  isPending: boolean
  /** Shows the value's name in its card, for when the page title is something else. */
  named: boolean
  /** Where its settings open. */
  editTo: string
  /** Where one of its alarm limits opens, or a new one. */
  limitTo: (limit: number | 'new') => string
}

function ItemDetail({ item, isPending, named, editTo, limitTo }: ItemDetailProps) {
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
  const zones = item.meta?.zones ?? []
  return (
    <>
      <Card className="p-5">
        <p className={named ? 'text-base font-medium' : 'text-sm text-muted-foreground'}>
          {named ? itemName(item) : groupName(groupOf(item.path))}
        </p>
        <p className="mt-1 text-4xl font-semibold tracking-tight break-words tabular-nums">
          {formatValue(item.value, item.meta)}
        </p>
        {item.timedOut && <p className="mt-1 text-destructive">Timed out · last heard {ago(heardAt(item), now)}</p>}
        {item.meta?.description && <p className="mt-3 text-muted-foreground">{item.meta.description}</p>}
      </Card>
      {(typeof item.value === 'number' || !!zones.length) && (
        <Section title="Alarm limits">
          <Card>
            {zones.map((zone, i) => {
              const level = LEVEL_NAMES[zone.state as Level] ?? zone.state
              return (
                <Row
                  key={i}
                  to={limitTo(i)}
                  title={zone.message || level || 'Limit'}
                  line={zone.message ? level : undefined}
                  end={`${zone.lower === undefined || zone.lower === null ? '' : formatValue(zone.lower, item.meta)} – ${zone.upper === undefined || zone.upper === null ? '' : formatValue(zone.upper, item.meta)}`}
                />
              )
            })}
            <Row
              to={limitTo('new')}
              title={
                <span className="flex items-center gap-2 text-primary">
                  <Plus className="size-5" />
                  Add a limit
                </span>
              }
            />
          </Card>
        </Section>
      )}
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
                line={
                  reading.timedOut ? (
                    <span className="text-destructive">Timed out · last heard {ago(heardAt(reading), now)}</span>
                  ) : (
                    [source === item.$source && sources.length > 1 && 'In use', ago(heardAt(reading), now)]
                      .filter(Boolean)
                      .join(' · ')
                  )
                }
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
      <Section
        title="Details"
        action={
          <ButtonLink to={editTo} variant="ghost" size="sm">
            Edit
          </ButtonLink>
        }
      >
        <Card>
          <Row title="Path" end={<span className="font-mono text-sm break-all">{item.path}</span>} />
          {item.meta?.units && <Row title="Stored in" end={item.meta.units} />}
          {units && units !== item.meta?.units && <Row title="Shown in" end={units} />}
          {item.meta?.updateContract === 'event' && <Row title="Updates" end="Only when something changes" />}
          {item.meta?.timeout !== undefined && item.meta.updateContract !== 'event' && (
            <Row title="Times out after" end={timeoutText(item.meta.timeout)} />
          )}
          <Disclosure title="Raw data">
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

const timeoutText = (timeout: number | 'auto') =>
  timeout === 'auto' ? 'Learns from how often it arrives' : timeout === 0 ? 'Never' : `${timeout} s`
