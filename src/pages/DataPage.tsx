import { useDeferredValue, useEffect, useMemo, useRef, type ReactNode } from 'react'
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
  trailTo,
  type Item
} from '@/data/model'
import { LEVEL_NAMES, type Level } from '@/data/meta'
import { connectionOf, deviceOf, fromSource } from '@/data/sources'
import { useBoatData, useNow } from '@/data/useBoatData'
import { devicePath, SourceFilter, useConnectionName, useSourceName } from '@/pages/SourcePage'
import { about, subjectName, subjectOf, type BoatNotification } from '@/notifications/model'
import { LevelIcon, NotificationCard } from '@/notifications/parts'
import { LimitEditor } from '@/pages/LimitEditor'
import { ValueSettings } from '@/pages/ValueSettings'
import { useBoatNotifications } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { SAVED } from '@/settings/saved'
import { Disclosure } from '@/settings/Disclosure'

/**
 * Where a level or value's page is: each part of the path is a step in the address, so environment.wind.speedApparent is
 * /data/environment/wind/speedApparent. The search words and the one source being shown come along, so they stay while
 * you move around.
 */
const NONE: readonly BoatNotification[] = []
const aboutOnly = (notifications: readonly BoatNotification[], path: string) =>
  notifications.filter((n) => subjectOf(n) === path)

function NotificationCards({ notifications }: { notifications: readonly BoatNotification[] }) {
  const now = useNow(1000)
  return (
    <div className="space-y-4">
      {notifications.map((n) => (
        <NotificationCard key={n.key} notification={n} now={now} />
      ))}
    </div>
  )
}

export const dataPath = (path: string, query = '', source?: string) => {
  const filters = new URLSearchParams()
  if (query) filters.set('q', query)
  if (source) filters.set('source', source)
  const rest = filters.toString()
  return `/data${path ? `/${path.split('.').map(encodeURIComponent).join('/')}` : ''}${rest ? `?${rest}` : ''}`
}

/** Where a value's settings open, beside or in place of its page. */
const editPath = (path: string, query = '', limit?: number | 'new', source?: string) => {
  const base = dataPath(path, query, source)
  return `${base}${base.includes('?') ? '&' : '?'}${limit === undefined ? 'edit' : `limit=${limit}`}`
}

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

type Column = { kind: 'level' | 'value'; path: string }

/** The deepest part of the path still in the tree, after a search has hidden the rest. */
function within(items: readonly Item[], path: string) {
  let at = path
  while (at && !items.some((item) => item.path === at || item.path.startsWith(`${at}.`)))
    at = at.includes('.') ? at.slice(0, at.lastIndexOf('.')) : ''
  return at
}

/**
 * The boat's data as a column view, one column for each level of its paths: electrical, then batteries, then house, then
 * a value. A level lists the levels below it first, then its own values. A phone shows one column at a time. A wider
 * screen shows as many as fit, like Finder's columns, and scrolls sideways to the earlier ones.
 *
 * Searching and picking a source both narrow the same tree, so you keep moving around it the same way: search for depth
 * and only the levels with something about depth are left.
 */
export function DataPage() {
  const asked = (useParams()['*'] ?? '').split('/').filter(Boolean).join('.')
  const [search, setSearch] = useSearchParams()
  const find = search.get('q') ?? ''
  const query = useDeferredValue(find)
  const source = search.get('source') ?? undefined
  const { items: everything, isPending, error, refetch } = useBoatData()
  const reported = useMemo(() => (source ? fromSource(everything, source) : everything), [everything, source])
  const items = useMemo(() => (query ? reported.filter((item) => matches(item, query)) : reported), [reported, query])
  // A search or source can hide where you are. Without either, a path that nothing reports says so.
  const at = useMemo(() => (query || source ? within(items, asked) : asked), [items, asked, query, source])
  const sourceName = useSourceName()
  const notifications = useBoatNotifications()
  const frame = useRef<HTMLDivElement>(null)
  const columns = useColumns(frame)
  const sideBySide = columns > 1
  const trail = useMemo((): Column[] => {
    const { levels, value } = trailTo(items, at)
    // A wide screen has room to open the first group from the start, and while searching, to go on down while each
    // level leads to only one other.
    const opened = !at && sideBySide && items.length ? [''] : levels
    if (!at && sideBySide && items.length) {
      let next = levelOf(items, '').levels[0]
      while (next && opened.length < columns) {
        opened.push(next)
        const level = levelOf(items, next)
        next = query && !level.own && !level.values.length && level.levels.length === 1 ? level.levels[0] : undefined
      }
    }
    return [
      ...opened.map((path) => ({ kind: 'level', path }) as const),
      ...(value ? [{ kind: 'value', path: value } as const] : [])
    ]
  }, [items, at, query, sideBySide, columns])
  const value = trail.at(-1)?.kind === 'value' ? at : undefined
  const item = value ? reported.find((i) => i.path === value) : undefined
  const all = source && value ? everything.find((i) => i.path === value) : undefined
  // Several can be about one thing, such as two people overboard.
  const notified = value ? aboutOnly(notifications, value) : NONE
  const limitParam = search.get('limit')
  const limit =
    limitParam === 'new' ? 'new' : limitParam !== null && /^\d+$/.test(limitParam) ? Number(limitParam) : undefined
  // A value's settings and limits are an admin's, and the server refuses anyone else.
  const isAdmin = useIsAdmin()
  const isEditing = isAdmin && (search.has('edit') || limit !== undefined) && !!item
  const navigate = useNavigate()
  const strip = useFollow(trail.map((c) => `${c.kind}:${c.path}`).join(' '), isPending)

  // Side by side, every column is there to scroll back to. A phone shows the last one.
  const shown = sideBySide ? trail : trail.slice(-1)
  const only = shown[0]!
  // Back steps up one level everywhere, for anyone who doesn't think to scroll sideways.
  const parent = sideBySide && !at ? undefined : trail.at(-2)
  const title = sideBySide
    ? 'Data'
    : only.kind === 'level'
      ? levelName(only.path)
      : item
        ? itemName(item)
        : (notified[0] && subjectName(notified[0])) || at
  const back = isEditing ? dataPath(at, query, source) : parent && dataPath(parent.path, query, source)
  // On a phone the search is at the top, and also further down while it's narrowing what you see.
  const showSearch = sideBySide || !at || !!find || !!source

  const close = (saved: boolean) =>
    void navigate(dataPath(at, query, source), { replace: true, state: saved ? SAVED : undefined })
  const filter = (changes: { q?: string; source?: string }) =>
    setSearch(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        next.delete('edit')
        next.delete('limit')
        return next
      },
      { replace: true }
    )

  // Naming the source on every row says nothing when there's only one, but a whole connection has several.
  const line = (value: Item) =>
    value.timedOut ? (
      <span className="text-destructive">Timed out</span>
    ) : !value.$source || value.$source === source || (source && deviceOf(source)) ? undefined : (
      sourceName(value.$source)
    )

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
          all={all}
          notifications={notified}
          source={source}
          query={query}
          isPending={isPending}
          named={sideBySide}
          editTo={editPath(at, query, undefined, source)}
          limitTo={(which) => editPath(at, query, which, source)}
        />
      )
    const level = levelOf(items, column.path)
    const values = level.own ? [level.own, ...level.values] : level.values
    const open = sideBySide ? next?.path : undefined
    // One can be about a whole level, such as the anchor.
    const here = column.path ? aboutOnly(notifications, column.path) : NONE
    return (
      <div className="space-y-6">
        {here.length > 0 && <NotificationCards notifications={here} />}
        {level.levels.length > 0 && (
          <Card>
            {level.levels.map((path) => {
              const Icon = ICONS[path] ?? Folder
              return (
                <Row
                  key={path}
                  to={dataPath(path, query, source)}
                  current={path === open}
                  media={
                    column.path === '' && (
                      <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Icon className="size-6" />
                      </span>
                    )
                  }
                  title={levelName(path)}
                  end={<Notified notification={about(notifications, path, true)} />}
                />
              )
            })}
          </Card>
        )}
        {values.length > 0 && (
          <Values
            items={values}
            name={leafName}
            open={open}
            query={query}
            source={source}
            line={line}
            notifications={notifications}
          />
        )}
      </div>
    )
  }

  return (
    <Page title={title} back={back} backGoesUp fill={sideBySide}>
      <div ref={frame} className={cn(sideBySide && 'flex h-full flex-col')}>
        {showSearch && (
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SearchField
                label="Search the boat’s data"
                value={find}
                onChange={(q) => filter({ q })}
                chip={source ? { label: sourceName(source), onRemove: () => filter({ source: undefined }) } : undefined}
              />
            </div>
            <SourceFilter source={source} onChange={(next) => filter({ source: next })} />
          </div>
        )}
        {isPending ? (
          <Loading />
        ) : error && !everything.length ? (
          <Message
            title="Couldn’t load the boat’s data"
            action={<Button onClick={() => void refetch()}>Try again</Button>}
          >
            {error.message}
          </Message>
        ) : !everything.length ? (
          <Message title="No data yet">Data shows up here as connections and add-ons send it.</Message>
        ) : !items.length ? (
          <Message title="Nothing matches">
            {query ? 'Try another word, or part of a path.' : 'This source isn’t sending anything right now.'}
          </Message>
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
                aria-label={column.kind === 'value' ? 'Value' : levelName(column.path)}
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
  /** The one source the list shows. */
  source?: string
  /** The second line of each value. */
  line: (item: Item) => ReactNode
  notifications: readonly BoatNotification[]
}

/** Marks a row that has a notification, or leads to one. */
function Notified({ notification }: { notification?: BoatNotification }) {
  return notification && !notification.isAcknowledged ? (
    <LevelIcon level={notification.level} className="size-5" />
  ) : null
}

function Values({ items, name, open, query, source, line, notifications }: ValuesProps) {
  return (
    <Card>
      {items.map((item) => (
        <Row
          key={item.path}
          to={dataPath(item.path, query, source)}
          current={item.path === open}
          title={name(item)}
          line={line(item)}
          end={
            <>
              <Notified notification={about(notifications, item.path)} />
              <span className="max-w-[45cqw] truncate text-base text-foreground tabular-nums">
                {formatValue(item.value, item.meta)}
              </span>
            </>
          }
        />
      ))}
    </Card>
  )
}

interface ItemDetailProps {
  item?: Item
  /** The value from every source, when `item` is one source's reading. */
  all?: Item
  /** What Signal K is saying about it, if anything. */
  notifications: readonly BoatNotification[]
  /** The one source being shown. */
  source?: string
  query: string
  isPending: boolean
  /** Shows the value's name in its card, for when the page title is something else. */
  named: boolean
  /** Where its settings open. */
  editTo: string
  /** Where one of its alarm limits opens, or a new one. */
  limitTo: (limit: number | 'new') => string
}

function ItemDetail({ item, all, notifications, query, isPending, named, editTo, limitTo }: ItemDetailProps) {
  const sourceName = useSourceName()
  const connectionName = useConnectionName()
  const isAdmin = useIsAdmin()
  const now = useNow(1000)
  if (!item)
    return isPending ? (
      <Loading />
    ) : notifications.length ? (
      // Some are about no value at all, such as a man overboard.
      <NotificationCards notifications={notifications} />
    ) : (
      <Message title="Nothing is reporting this">It may have stopped, or never started.</Message>
    )
  const sources = Object.entries(item.values).toSorted(([a], [b]) =>
    a === item.$source ? -1 : b === item.$source ? 1 : a.localeCompare(b)
  )
  const zones = item.meta?.zones ?? []
  const others = all ? Object.keys(all.values).length - 1 : 0
  return (
    <>
      {notifications.length > 0 && (
        <div className="mb-4">
          <NotificationCards notifications={notifications} />
        </div>
      )}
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
      {((isAdmin && typeof item.value === 'number') || !!zones.length) && (
        <Section title="Alarm limits">
          <Card>
            {zones.map((zone, i) => {
              const level = LEVEL_NAMES[zone.state as Level] ?? zone.state
              return (
                <Row
                  key={i}
                  to={isAdmin ? limitTo(i) : undefined}
                  title={zone.message || level || 'Limit'}
                  line={zone.message ? level : undefined}
                  end={`${zone.lower === undefined || zone.lower === null ? '' : formatValue(zone.lower, item.meta)} – ${zone.upper === undefined || zone.upper === null ? '' : formatValue(zone.upper, item.meta)}`}
                />
              )
            })}
            {isAdmin && (
              <Row
                to={limitTo('new')}
                title={
                  <span className="flex items-center gap-2 text-primary">
                    <Plus className="size-5" />
                    Add a limit
                  </span>
                }
              />
            )}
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
                to={devicePath(source)}
                title={sourceName(source)}
                line={
                  reading.timedOut ? (
                    <span className="text-destructive">Timed out · last heard {ago(heardAt(reading), now)}</span>
                  ) : (
                    [
                      deviceOf(source) && connectionName(connectionOf(source)).name,
                      source === item.$source && sources.length > 1 && 'In use',
                      ago(heardAt(reading), now)
                    ]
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
            {isAdmin && sources.length > 1 && <Row to="/settings/priority" title="Source priority" />}
            {others > 0 && (
              <Row
                to={dataPath(item.path, query)}
                title="Every source"
                line={others === 1 ? '1 other reports this too' : `${others} others report this too`}
              />
            )}
          </Card>
        </Section>
      )}
      <Section>
        <Card>
          {isAdmin && <Row to={editTo} title="Settings" />}
          <Disclosure title="Raw data">
            <pre className="overflow-auto px-4 py-3 font-mono text-[13px] leading-relaxed">
              {JSON.stringify(
                {
                  path: item.path,
                  value: (all ?? item).value,
                  $source: (all ?? item).$source,
                  timestamp: (all ?? item).timestamp,
                  meta: item.meta,
                  values: (all ?? item).values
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
