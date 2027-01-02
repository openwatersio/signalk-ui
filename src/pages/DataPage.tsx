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
  Pause,
  Play,
  Plus,
  Radio,
  Sailboat,
  Satellite,
  Ship,
  ShipWheel,
  Zap,
  type LucideIcon
} from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { SearchField } from '@/components/SearchField'
import { useColumns } from '@/components/useColumns'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import {
  ago,
  groupName,
  groupOf,
  heardAt,
  timeoutText,
  itemName,
  leafName,
  levelName,
  levelOf,
  matches,
  trailTo,
  type Item,
  type Zone
} from '@/data/model'
import { formatNumber } from '@/data/units'
import { Reading } from '@/components/Reading'
import { isSilent, LEVEL_NAMES, type Level } from '@/data/meta'
import { connectionOf, deviceOf, fromSource } from '@/data/sources'
import { usePausableData } from '@/data/pause'
import { useNow } from '@/data/useBoatData'
import { addressOf, asPosition, LIST_ADDRESS, matchesVessel, placeAt, SELF, vesselName } from '@/data/vessels'
import { devicePath, SourceFilter, useConnectionName, useSourceName } from '@/pages/SourcePage'
import { about, subjectOf, titleOf, type BoatNotification } from '@/notifications/model'
import { LevelIcon as NotificationIcon, NotificationCard } from '@/notifications/parts'
import { LimitEditor } from '@/pages/LimitEditor'
import { ValueSettings } from '@/pages/ValueSettings'
import { VesselList } from '@/pages/VesselList'
import { useBoatNotifications } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { SAVED } from '@/settings/saved'
import { Disclosure } from '@/settings/Disclosure'

/**
 * Where a level or value's page is: each part of the path is a step in the address, so environment.wind.speedApparent is
 * /data/environment/wind/speedApparent, and the same for another vessel is /data/vessels/<its ID>/environment/wind/... The
 * search words and the one source being shown come along, so they stay while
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

export const dataPath = (path: string, query = '', source?: string, context = SELF) => {
  const filters = new URLSearchParams()
  if (query) filters.set('q', query)
  if (source) filters.set('source', source)
  const rest = filters.toString()
  return `${addressOf(context, path)}${rest ? `?${rest}` : ''}`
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

type Column = { kind: 'level' | 'value'; context: string; path: string } | { kind: 'vessels' }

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
 *
 * Everything else Signal K hears is a list at the end of the first level. Each vessel in it opens into its own tree.
 *
 * Pausing holds every value on these pages still. What needs someone doesn't wait: notifications go on arriving.
 */
export function DataPage() {
  const steps = useParams()['*'] ?? ''
  const place = useMemo(() => placeAt(steps.split('/').filter(Boolean)), [steps])
  const isList = place.isList
  const context = place.isList ? SELF : place.context
  const asked = place.isList ? '' : place.path
  const isOther = context !== SELF
  const [search, setSearch] = useSearchParams()
  const find = search.get('q') ?? ''
  // The rows can take a moment to catch up. Links go by `find`, so one tapped meanwhile keeps the search. A value's
  // settings go by `query`, since the new search may hide the value and then they couldn't open.
  const query = useDeferredValue(find)
  const source = search.get('source') ?? undefined
  const data = usePausableData(context)
  const { items: everything, isPending, error, refetch } = data.shown
  const { items: own } = data.own
  const { vessels, isPaused } = data
  const reported = useMemo(() => (source ? fromSource(everything, source) : everything), [everything, source])
  const items = useMemo(
    () => (query && !isList ? reported.filter((item) => matches(item, query)) : reported),
    [reported, query, isList]
  )
  // A search or source can hide where you are. Without either, a path that nothing reports says so.
  const at = useMemo(() => (query || source ? within(items, asked) : asked), [items, asked, query, source])
  const sourceName = useSourceName()
  const notifications = useBoatNotifications()
  const frame = useRef<HTMLDivElement>(null)
  const columns = useColumns(frame)
  const sideBySide = columns > 1
  const trail = useMemo((): Column[] => {
    const top = { kind: 'level', context: SELF, path: '' } as const
    if (isList) return [top, { kind: 'vessels' }]
    const { levels, value } = trailTo(items, at)
    // A wide screen has room to open the first group from the start, and while searching, to go on down while each
    // level leads to only one other.
    const opensFirst = !at && !isOther && sideBySide && items.length > 0
    const opened = opensFirst ? [''] : levels
    if (opensFirst) {
      let next = levelOf(items, '').levels[0]
      while (next && opened.length < columns) {
        opened.push(next)
        const level = levelOf(items, next)
        next = query && !level.own && !level.values.length && level.levels.length === 1 ? level.levels[0] : undefined
      }
    }
    return [
      ...(isOther ? [top, { kind: 'vessels' } as const] : []),
      ...opened.map((path) => ({ kind: 'level', context, path }) as const),
      // With no data at all there is only one thing to say, in the vessel's first column.
      ...(value && (items.length || !isOther) ? [{ kind: 'value', context, path: value } as const] : [])
    ]
  }, [items, at, query, sideBySide, columns, isList, isOther, context])
  const value = trail.at(-1)?.kind === 'value' ? at : undefined
  const item = value ? reported.find((i) => i.path === value) : undefined
  const all = source && value ? everything.find((i) => i.path === value) : undefined
  // Several can be about one thing, such as two people overboard. All are about your own boat.
  const notified = value && !isOther ? aboutOnly(notifications, value) : NONE
  const limitParam = search.get('limit')
  const limit =
    limitParam === 'new' ? 'new' : limitParam !== null && /^\d+$/.test(limitParam) ? Number(limitParam) : undefined
  // A value's settings and limits are an admin's, and the server refuses anyone else.
  const isAdmin = useIsAdmin()
  const isEditing = isAdmin && !isOther && (search.has('edit') || limit !== undefined) && !!item
  const navigate = useNavigate()
  const strip = useFollow(
    trail.map((c) => (c.kind === 'vessels' ? c.kind : `${c.kind}:${c.context}:${c.path}`)).join(' '),
    isPending,
    sideBySide
  )

  // Side by side, every column is there to scroll back to. A phone shows the last one.
  const shown = sideBySide ? trail : trail.slice(-1)
  const only = shown[0]!
  // Back steps up one level everywhere, for anyone who doesn't think to scroll sideways.
  const parent = sideBySide && !at && !isOther && !isList ? undefined : trail.at(-2)
  // A vessel with no name of its own in the list yet may have one in its data.
  const listed = vessels?.find((vessel) => vessel.context === context)
  const text = (path: string) => everything.find((i) => i.path === path)?.value as string | undefined
  const vessel = isOther
    ? vesselName({ context, name: listed?.name ?? text('name'), mmsi: listed?.mmsi ?? text('mmsi') })
    : undefined
  const nameOf = (column: Column) =>
    column.kind === 'vessels'
      ? 'Other vessels'
      : column.kind === 'value'
        ? item
          ? itemName(item)
          : // Named by the same rule as a reported value, so the heading only changes for one given a name of its own.
            itemName({ path: column.path })
        : column.path || column.context === SELF
          ? levelName(column.path)
          : vessel!
  const title = sideBySide ? (vessel ?? (isList ? 'Other vessels' : 'Data')) : nameOf(only)
  // The tab and history go by what was opened, which is the last column and a phone's heading. A wide screen opens the
  // first group unasked.
  const opened = sideBySide && !at && !isOther && !isList ? title : nameOf(trail.at(-1)!)
  const pathOf = (column: Column) =>
    column.kind === 'vessels'
      ? LIST_ADDRESS
      : // The search and source belong to the vessel being shown.
        column.context === context && !isList
        ? dataPath(column.path, find, source, context)
        : dataPath(column.path, '', undefined, column.context)
  const back = isEditing ? dataPath(at, find, source) : parent && pathOf(parent)
  // On a phone the search is at the top, and also further down while it's narrowing what you see.
  const showSearch = sideBySide || !at || !!find || !!source
  const position = useMemo(() => asPosition(own.find((i) => i.path === 'navigation.position')?.value), [own])
  const matching = vessels?.filter((v) => matchesVessel(v, isOther || isList ? '' : query)).length ?? 0
  const hasOthers = isOther || isList || (matching > 0 && !source)

  const close = (saved: boolean) =>
    void navigate(dataPath(at, find, source), { replace: true, state: saved ? SAVED : undefined })
  // Drawn at once, so that the links have it too.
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
      { replace: true, flushSync: true }
    )

  // Naming the source on every row says nothing when there's only one, but a whole connection has several.
  const line = (value: Item) =>
    value.timedOut ? (
      <span className="text-destructive">Timed out</span>
    ) : !value.$source || value.$source === source || (source && deviceOf(source)) ? undefined : (
      sourceName(value.$source)
    )

  // Takes the place of the page, or of another vessel's own columns, so the list beside it stays put.
  const message = isList ? undefined : isPending ? (
    <Loading />
  ) : error && !everything.length ? (
    <Message
      title={isOther ? 'Couldn’t load its data' : 'Couldn’t load the boat’s data'}
      action={<Button onClick={() => void refetch()}>Try again</Button>}
    >
      {error.message}
    </Message>
  ) : isOther && !everything.length ? (
    <Message title="Not heard lately">
      Nothing has reported this vessel for a while. Its data comes back when it’s heard again.
    </Message>
  ) : !everything.length && !hasOthers ? (
    <Message title="No data yet">Data shows up here as connections and plugins send it.</Message>
  ) : everything.length && !items.length && (isOther || !hasOthers) ? (
    <Message title="Nothing matches">
      {query ? 'Try another word, or part of a path.' : 'This source isn’t sending anything right now.'}
    </Message>
  ) : undefined

  const render = (column: Column, next?: Column) => {
    if (column.kind === 'vessels')
      return (
        <VesselList
          vessels={vessels}
          from={position}
          query={isList ? query : ''}
          open={isOther ? context : undefined}
        />
      )
    if (isOther && column.context === context && message) return message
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
          query={find}
          isPending={isPending}
          isNew={data.isNew(value!)}
          named={sideBySide}
          context={context}
          editTo={editPath(at, query, undefined, source)}
          limitTo={(which) => editPath(at, query, which, source)}
        />
      )
    const isCurrent = column.context === context && !isList
    const level = levelOf(isCurrent ? items : own, column.path)
    const values = level.own ? [level.own, ...level.values] : level.values
    const open = sideBySide && next && next.kind !== 'vessels' ? next.path : undefined
    const to = (path: string) => pathOf({ ...column, path })
    const isTop = column.context === SELF && !column.path
    // One can be about a whole level, such as the anchor. Notifications are your own boat's.
    const isOwn = column.context === SELF
    const here = isOwn && column.path ? aboutOnly(notifications, column.path) : NONE
    return (
      <div className="space-y-6">
        {here.length > 0 && <NotificationCards notifications={here} />}
        {level.levels.length > 0 && (
          <Card>
            {level.levels.map((path) => {
              const Icon = ICONS[path] ?? Folder
              const notification = isOwn ? about(notifications, path, true) : undefined
              return (
                <Row
                  key={path}
                  to={to(path)}
                  current={path === open}
                  media={column.path === '' && <LevelIcon icon={Icon} />}
                  title={levelName(path)}
                  action={notification && !notification.isAcknowledged && <NotifiedLink notification={notification} />}
                  chevron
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
            to={to}
            line={line}
            notifications={isOwn ? notifications : NONE}
          />
        )}
        {isTop && hasOthers && (
          <Card>
            <Row
              to={`${LIST_ADDRESS}${find && isCurrent ? `?${new URLSearchParams({ q: find })}` : ''}`}
              current={sideBySide && next?.kind === 'vessels'}
              media={<LevelIcon icon={Ship} />}
              title="Other vessels"
              end={matching || undefined}
            />
          </Card>
        )}
      </div>
    )
  }

  return (
    <Page
      wide
      title={title}
      name={opened}
      back={back}
      backGoesUp
      fill={sideBySide}
      actions={
        isPaused && (
          <Button variant="raised" onClick={data.resume}>
            <Play />
            Resume
          </Button>
        )
      }
      menu={
        // Without a connection the values are already still, and from before it was lost.
        <DropdownMenuItem disabled={isPaused || !data.canPause} onClick={data.pause}>
          <Pause /> Pause
        </DropdownMenuItem>
      }
    >
      <div ref={frame} className={cn(sideBySide && 'flex h-full flex-col')}>
        {showSearch && (
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SearchField
                label={
                  isList ? 'Search other vessels' : isOther ? 'Search this vessel’s data' : 'Search the boat’s data'
                }
                value={find}
                onChange={(q) => filter({ q })}
                chip={source ? { label: sourceName(source), onRemove: () => filter({ source: undefined }) } : undefined}
              />
            </div>
            {!isList && (
              <SourceFilter items={everything} source={source} onChange={(next) => filter({ source: next })} />
            )}
          </div>
        )}
        {vessel && !sideBySide && at && (
          <p className={cn('truncate px-1 text-muted-foreground', showSearch ? 'mt-4' : '-mt-3 mb-4')}>{vessel}</p>
        )}
        {message && !isOther ? (
          message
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
                aria-label={column.kind === 'value' ? 'Value' : nameOf(column)}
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

/** Scrolls the columns to the last one when they are first side by side, and whenever the trail changes. */
function useFollow(trail: string, isPending: boolean, sideBySide: boolean) {
  const strip = useRef<HTMLDivElement>(null)
  const hasScrolled = useRef(false)
  useEffect(() => {
    const element = strip.current
    // The first render is always one column, until the page has been measured. There is nothing to scroll in that.
    if (!element || !sideBySide) return
    // Already showing the end, as after picking something else in the last column. Scrolling anyway makes Safari re-snap.
    if (hasScrolled.current && element.scrollLeft + element.clientWidth >= element.scrollWidth - 1) return
    // The first time it jumps. After that it slides, unless motion is turned down.
    const slides = hasScrolled.current && !matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollTo({ left: element.scrollWidth, behavior: slides ? 'smooth' : 'instant' })
    hasScrolled.current = true
  }, [trail, isPending, sideBySide])
  return strip
}

function LevelIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-primary/10 text-primary">
      <Icon className="size-6" />
    </span>
  )
}

interface ValuesProps {
  items: Item[]
  /** How to name each value: within its level, or in full. */
  name: (item: Item) => string
  /** The value whose page is open beside the list. */
  open?: string
  /** Where a value's page is. */
  to: (path: string) => string
  /** The second line of each value. */
  line: (item: Item) => ReactNode
  notifications: readonly BoatNotification[]
}

/** Marks a value that has a notification. */
function Notified({ notification }: { notification?: BoatNotification }) {
  return notification && !notification.isAcknowledged ? (
    <NotificationIcon level={notification.level} className="size-5" />
  ) : null
}

/**
 * Marks a level with a notification somewhere below it, and opens that one. Nothing may report what it's about, so the
 * rows below can't be counted on to lead there. A search would hide it, so it isn't kept.
 */
function NotifiedLink({ notification }: { notification: BoatNotification }) {
  const name = `${LEVEL_NAMES[notification.level]}: ${titleOf(notification)}`
  return (
    <Link
      to={dataPath(subjectOf(notification))}
      aria-label={name}
      title={name}
      // Large enough to touch, without moving the icon from where a value's is.
      className="-mx-3 -my-1.5 flex size-11 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <NotificationIcon level={notification.level} className="size-5" />
    </Link>
  )
}

function Values({ items, name, open, to, line, notifications }: ValuesProps) {
  return (
    <Card>
      {items.map((item) => (
        <Row
          key={item.path}
          to={to(item.path)}
          current={item.path === open}
          title={name(item)}
          line={line(item)}
          end={
            <>
              <Notified notification={about(notifications, item.path)} />
              <span className="max-w-[45cqw] truncate text-base text-foreground tabular-nums">
                <Reading value={item.value} meta={item.meta} path={item.path} />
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
  /** It has arrived since Data was paused, so there is no held value to show. */
  isNew: boolean
  /** Shows the value's name in its card, for when the page title is something else. */
  named: boolean
  /** Whose value it is. Signal K has settings, alarm limits and source priority for your own boat's only. */
  context: string
  /** Where its settings open. */
  editTo: string
  /** Where one of its alarm limits opens, or a new one. */
  limitTo: (limit: number | 'new') => string
}

function ItemDetail({
  item,
  all,
  notifications,
  query,
  isPending,
  isNew,
  named,
  context,
  editTo,
  limitTo
}: ItemDetailProps) {
  const sourceName = useSourceName()
  const connectionName = useConnectionName()
  const isOwn = context === SELF
  const isAdmin = useIsAdmin() && isOwn
  const now = useNow(1000)
  if (!item)
    return isPending ? (
      <Loading />
    ) : notifications.length ? (
      // Some are about no value at all, such as a man overboard.
      <NotificationCards notifications={notifications} />
    ) : isNew ? (
      <Message title="This arrived after you paused">Resume to see it.</Message>
    ) : (
      <Message title="Nothing is reporting this">It may have stopped, or never started.</Message>
    )
  const sources = Object.entries(item.values).toSorted(([a], [b]) =>
    a === item.$source ? -1 : b === item.$source ? 1 : a.localeCompare(b)
  )
  const zones = item.meta?.zones ?? []
  // An angle's limits keep their sign here, since that is how they are typed, and a default that rounds would misstate
  // when the alarm sounds.
  const limit = (value: number) => formatNumber(value, item.meta?.displayUnits, item.meta?.units)
  // In words, since a dash in front of a number reads as a minus.
  const rangeOf = ({ lower, upper }: Zone) => {
    if (upper == null) return lower == null ? undefined : `At or above ${limit(lower)}`
    return lower == null ? `At or below ${limit(upper)}` : `${limit(lower)} to ${limit(upper)}`
  }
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
          <Reading value={item.value} meta={item.meta} path={item.path} />
        </p>
        {item.timedOut && <p className="mt-1 text-destructive">{timeoutText(item, now)}</p>}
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
                  line={
                    [zone.message && level, isSilent(zone, item.meta) && 'No sound'].filter(Boolean).join(' · ') ||
                    undefined
                  }
                  end={rangeOf(zone)}
                />
              )
            })}
            {isAdmin && (
              <Row
                to={limitTo('new')}
                title={
                  <span className="flex items-center gap-2 text-primary">
                    <Plus className="size-5" />
                    Add alarm limit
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
          description={sources.length > 1 && isOwn ? 'Signal K uses one at a time.' : undefined}
        >
          <Card>
            {sources.map(([source, reading]) => (
              <Row
                key={source}
                // A device's page tells what it says about your own boat.
                to={isOwn ? devicePath(source) : undefined}
                title={sourceName(source)}
                line={
                  reading.timedOut ? (
                    <span className="text-destructive">{timeoutText(reading, now)}</span>
                  ) : (
                    [
                      deviceOf(source) && connectionName(connectionOf(source)).name,
                      source === item.$source && sources.length > 1 && isOwn && 'In use',
                      ago(heardAt(reading), now)
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  )
                }
                end={
                  <span className="text-base text-foreground tabular-nums">
                    <Reading value={reading.value} meta={item.meta} path={item.path} />
                  </span>
                }
              />
            ))}
            {isAdmin && sources.length > 1 && <Row to="/settings/priority" title="Source priority" />}
            {others > 0 && (
              <Row
                to={dataPath(item.path, query, undefined, context)}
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
