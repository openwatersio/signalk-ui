import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import {
  ArrowDown,
  ArrowUp,
  Check,
  Maximize2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  Trash2,
  User,
  Users,
  X
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useIsNarrow } from '@/app/phoneSize'
import { ButtonLink } from '@/components/ButtonLink'
import { Loaded, Loading, Message } from '@/components/Message'
import { Confirm } from '@/components/Confirm'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { nextPhoto, useIsPhotoComing, useShownBackground } from '@/home/backgrounds'
import { Header, useBoatName } from '@/home/Header'
import { AppSettings, type AppSetting } from '@/home/AppSettings'
import { arrangementOf, keepOrder, keepPlaces, setPlaces } from '@/home/arrange'
import { Board, type Arranging } from '@/home/Board'
import { Launcher } from '@/home/Launcher'
import {
  addItem,
  canShow,
  changePage,
  framesOn,
  isOn,
  movePage,
  moveTo,
  newPage,
  pageIds,
  pageName,
  putApp,
  remove,
  removePage,
  replace,
  shownOn
} from '@/home/layout'
import { appPath, starterPaths, type LayoutPage as Pages, type WidgetItem } from '@/home/model'
import {
  askedBy,
  dashboardAt,
  dashboardLink,
  dashboardPlaces,
  isDashboard,
  ownLink,
  useSharedDashboards,
  type DashboardLink
} from '@/home/dashboards'
import { Naming } from '@/home/Naming'
import { PageIcon } from '@/home/PageIcon'
import { chartFor } from '@/home/chart'
import { AppFrame, InPlace } from '@/home/AppFrame'
import { FrameControls } from '@/home/FrameControls'
import { besideFor, FramePage, useArrangement, useIsUpright, type FrameShown } from '@/home/FramePage'
import { GRID } from '@/home/grid'
import { UPRIGHT, WIDE } from '@/home/places'
import { SpacingChoice } from '@/home/SpacingChoice'
import { spacingOf } from '@/home/spacing'
import { asOrdinary, pagesToSave, startPages } from '@/home/templates'
import { Grid, PlacedTiles, toIcon } from '@/home/Tiles'
import { AddDashboard } from '@/home/AddDashboard'
import { useApps } from '@/home/useApps'
import { useLayout } from '@/home/useLayout'
import { PluginIcon } from '@/plugins/PluginIcon'
import { nameOf } from '@/plugins/model'
import { useBoatData, useFollowing } from '@/data/useBoatData'
import { queries, useIsAdmin } from '@/server/queries'
import { AddWidget } from '@/widgets/AddWidget'
import { typeOf } from '@/widgets/catalog'
import { newWidget, pathsOf, type Context } from '@/widgets/slots'
import { WidgetSettings } from '@/widgets/WidgetSettings'

/** How far a dashboard without panes goes into the page's margins. */
const TO_EDGE = {
  none: '-mx-(--page-x) -mb-4',
  tight: 'mx-[calc(0.25rem-var(--page-x))] -mb-3',
  loose: 'mx-[calc(0.5rem-var(--page-x))] -mb-2'
}

const NOTHING: string[] = []

export function HomePage() {
  const apps = useApps()
  const background = useShownBackground()
  const isPhotoComing = useIsPhotoComing()
  const boat = useBoatName()
  // What is kept current is named below, once the dashboards are known.
  const { items, isRead, isFresh, error: unread, refetch } = useBoatData(undefined, NOTHING)
  // What the last visit left can be old, and it is only read again by itself while live updates are coming.
  useEffect(() => void refetch({ cancelRefetch: false }), [refetch])
  // As one string, so the layout is worked out again only when what the boat reports of these changes.
  const starters = starterPaths(new Map(items.map((item) => [item.path, item]))).join(' ')
  const layout = useLayout(apps.data, starters)
  // What's being arranged. Nothing is saved until Done, so an admin can say who it's for.
  const [draft, setDraft] = useState<Pages[]>()
  const [isFinding, setIsFinding] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [isAddingPage, setIsAddingPage] = useState(false)
  const [isRemoving, setIsRemoving] = useState(false)
  // Kept while the question closes, when another dashboard is already showing.
  const [removed, setRemoved] = useState('')
  // The widget whose settings are open. A new one joins Home when its settings are saved.
  const [setting, setSetting] = useState<{ item: WidgetItem; isNew?: boolean }>()
  // The same for a widget that shows an app.
  const [appSetting, setAppSetting] = useState<AppSetting>()
  const definitions = useQuery(queries.unitDefinitions).data
  const { saveForBoat } = layout
  const chart = useMemo(() => chartFor(apps.data ?? [], layout.lastUsed), [apps.data, layout.lastUsed])
  const saved = useMemo(
    () =>
      layout.isDefault
        ? [...layout.pages, ...startPages(items, chart)]
        : layout.pages.map((page, index) => asOrdinary(page, items, pageIds(layout.pages)[index])),
    [layout.pages, layout.isDefault, items, chart]
  )
  const pages = draft ?? saved
  // The address holds the page that is showing, so it can be bookmarked. Without one it is the first.
  const location = useLocation()
  const places = useMemo(() => dashboardPlaces(pages), [pages])
  const asked = askedBy(location)
  const at = dashboardAt(places, asked)
  const current = Math.max(0, at)
  const pageId = places[current]?.id
  // What the dashboard in view shows is kept current. Which widgets a dashboard has follows the boat's whole tree,
  // which is read again every half minute.
  const widgets = pages[current]?.items
  const shown = useMemo(
    () => (widgets ?? []).flatMap((item) => (item.type === 'widget' ? pathsOf(item, typeOf(item.widget)) : [])),
    [widgets]
  )
  // Choosing a value or a dashboard to add draws every one the boat has, with what it reads now.
  const isCurrent = useFollowing(isAdding || isAddingPage || setting ? undefined : shown)
  const context = useMemo<Context>(
    () => ({ byPath: new Map(items.map((item) => [item.path, item])), definitions, isCurrent }),
    [items, definitions, isCurrent]
  )
  const navigate = useNavigate()
  const go = useCallback(
    ({ to, state }: DashboardLink, replace = false) => void navigate(to, { state, replace }),
    [navigate]
  )
  // Back can lead to another dashboard before a save is answered.
  const address = useRef(location)
  useLayoutEffect(() => void (address.current = location), [location])
  const paramsNow = () => new URLSearchParams(address.current.search)
  /** Goes to a dashboard of `among`, which is the dashboards as they are about to be. */
  const show = (index: number, among: Pages[]) => go(dashboardLink(dashboardPlaces(among), index, paramsNow()))
  // The menu has the dashboards on every page. While this one is open it shows them as they are being changed.
  const { setShown, setFound, setActions } = useSharedDashboards()
  const isListed = !layout.isPending && !layout.error && !!apps.data && (!layout.isDefault || isRead)
  useLayoutEffect(() => setShown(isListed ? pages : undefined), [setShown, isListed, pages])
  useLayoutEffect(() => () => setShown(undefined), [setShown])
  // An address by an id becomes the one by name, and one by the name it had here before becomes the one by its new
  // name. While editing, a name can still change.
  const isNamed = asked.name !== undefined || asked.id !== undefined
  // Other dashboards can stand in for ones that couldn't be read, and be known by the same ids.
  const isSure = isListed && !layout.isUnsure && (!layout.isDefault || (isFresh && !unread))
  const named = isSure && !draft && isNamed ? places[at] : undefined
  const isOwn = !named || (asked.name === named.address && asked.known === named.id)
  useEffect(() => {
    if (named && !isOwn) go(ownLink(named, new URLSearchParams(address.current.search)), true)
  }, [named, isOwn, go])
  useEffect(() => {
    if (isListed && layout.isDefault && !unread) setFound(saved)
  }, [setFound, isListed, layout.isDefault, unread, saved])
  // What is open is about the dashboard it was opened on, and Back can lead to another one underneath it.
  const [openOn, setOpenOn] = useState(pageId)
  if (openOn !== pageId) {
    setOpenOn(pageId)
    setSetting(undefined)
    setAppSetting(undefined)
    setIsAdding(false)
    setIsAddingPage(false)
    setIsRemoving(false)
  }
  // Saving for everyone takes as long as the server does, and more can be changed meanwhile.
  const latest = useRef(draft)
  useLayoutEffect(() => {
    latest.current = draft
    return () => void (latest.current = undefined)
  }, [draft])
  const box = useRef<HTMLDivElement>(null)
  const arrangement = useArrangement(box)
  const isPlaced = arrangement === 'placed'
  const isNarrow = useIsNarrow()
  const isUpright = useIsUpright(box)
  const grid = isUpright ? UPRIGHT : WIDE
  // Compared with what editing started from. What's saved can change underneath, from another device.
  const [from, setFrom] = useState<{ pages: Pages[]; saved: Pages[]; on?: string; isNamed: boolean }>()
  const isEditing = !!draft
  const isChanged = isEditing && draft !== from?.pages
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Escape also closes menus and the launcher, so it only leaves editing when there is nothing to lose. With a
      // widget's settings open it is for them, and leaving editing underneath would save the widget without Done.
      const hasSheet = !!setting || !!appSetting || isAdding || isAddingPage || isRemoving
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        // What it finds can be another dashboard, and going there closes settings that weren't saved.
        if (!isEditing && !hasSheet) setIsFinding(true)
      }
      // So it is with a popup open over the page, which Escape closes.
      const inPopup = event.target instanceof Element && !!event.target.closest('[role="dialog"]')
      if (event.key === 'Escape' && !isChanged && !hasSheet && !inPopup) setDraft(undefined)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [isEditing, isChanged, setting, appSetting, isAdding, isAddingPage, isRemoving])
  // Editing what hasn't loaded would save an empty layout over the real one. A Home nobody has arranged starts with
  // widgets for what the boat reports, so it waits for the boat's data too.
  // So are the pages a new Home has, and one saved by the name of its template. Without that data they would be saved
  // with nothing on them, for good. With data from the last visit, they would lack what was switched on since.
  const isFound = layout.isDefault || layout.pages.some((page) => page.preset)
  const isKnown = isRead && !(isFound && (!isFresh || unread))
  const isReady = !!apps.data && !layout.isPending && !layout.error && !layout.isUnsure && isKnown
  const edit = () => {
    if (!isReady) return
    // Every page gets an id to be known by, so one is still known when the pages are moved around. Giving them
    // isn't a change by itself.
    const ids = pageIds(saved)
    const identified = saved.map((page, index) => (page.id === ids[index] ? page : { ...page, id: ids[index] }))
    setFrom({ pages: identified, saved: layout.pages, on: pageId, isNamed })
    setDraft(identified)
    return identified
  }
  /** Shows a dashboard of `among` in place of the one that is showing, from its top. */
  const open = (index: number, among: Pages[]) => {
    go(dashboardLink(dashboardPlaces(among), index, paramsNow()), true)
    box.current?.closest('main')?.scrollTo({ top: 0 })
  }
  /**
   * The address of the dashboard that is showing, once `among` are the dashboards. When that one is gone, the one the
   * editing started on shows again.
   */
  const settle = (among: Pages[]) => {
    const now = dashboardPlaces(among)
    const at = dashboardAt(now, askedBy(address.current))
    if (at < 0) return open(Math.max(0, pageIds(among).indexOf(from?.on ?? '')), among)
    // Moving the dashboards names the first one in the address, which had no name if the editing started at `/`.
    const keepsName = from?.isNamed && now[at]!.id === from.on
    go(keepsName ? ownLink(now[at]!, paramsNow()) : dashboardLink(now, at, paramsNow()), true)
  }
  /** Orders the dashboards, or removes one. */
  const changeDashboards = (next: Pages[]) => {
    setDraft(next)
    const at = pageIds(next).indexOf(pageId ?? '')
    if (at < 0) return open(Math.max(0, pageIds(next).indexOf(from?.on ?? '')), next)
    // Named in the address even when it is the first, so it stays the one that shows wherever it is moved.
    go(ownLink(dashboardPlaces(next)[at]!, paramsNow()), true)
  }
  // The menu calls it later, when the dashboards can have changed.
  const move = useRef<(id: string, to: string) => void>(undefined)
  useLayoutEffect(() => {
    const ids = pageIds(pages)
    move.current = (id, to) => changeDashboards(movePage(pages, ids.indexOf(id), ids.indexOf(to)))
  })
  useLayoutEffect(() => {
    setActions(
      isEditing
        ? { arrange: (id, to) => move.current?.(id, to), add: () => setIsAddingPage(true) }
        : { find: () => setIsFinding(true) }
    )
    return () => setActions(undefined)
  }, [isEditing, setActions])
  const naming = useRef<HTMLInputElement>(null)
  const addDashboards = (made: Partial<Pages>[]) => {
    // From an empty dashboard it can be added without editing first.
    const now = draft ?? edit()
    if (!now) {
      setIsAddingPage(false)
      return cannotSave('Home can’t be changed right now.')
    }
    // The sheet closes when the new one shows, so the focus goes to its name and not to the one it is added from.
    const next = made.reduce((all, page) => [...all, newPage(all, page)], now)
    setDraft(next)
    open(now.length, next)
  }
  const stop = () => {
    setDraft(undefined)
    const started = pageIds(saved).indexOf(from?.on ?? '')
    // The one the editing started on was removed, and is there again.
    if (started >= 0 && !pageIds(pages).includes(from?.on ?? '')) open(started, saved)
    else settle(saved)
  }
  /** Ends the editing with these saved. */
  const finish = (made: Pages[]) => {
    setDraft(undefined)
    if (!from) return
    const [ids, before] = [pageIds(made), pageIds(from.pages)]
    const shown = dashboardAt(dashboardPlaces(made), askedBy(address.current))
    const started = ids.indexOf(from.on ?? '')
    // Back leads from one that was added to where the editing started.
    if (shown >= 0 && !before.includes(ids[shown]!) && started >= 0) {
      open(started, made)
      show(shown, made)
    } else settle(made)
  }
  const toSave = (next: Pages[]) => (from ? pagesToSave(next, from.pages, from.saved) : next)
  const saveForMe = () => {
    if (!draft) return
    if (isChanged) layout.setPages(toSave(draft))
    finish(draft)
  }
  const saveForEveryone = () => {
    if (!draft || !saveForBoat) return
    saveForBoat(toSave(draft)).then(
      () => {
        // An arrangement of my own would hide the one I just gave everyone.
        if (layout.isArranged) layout.reset()
        if (latest.current === draft) finish(draft)
      },
      (error: Error) => toast.error('Couldn’t save it for everyone', { description: error.message })
    )
  }
  // A phone's bar has the name beside it.
  const look = isNarrow ? ({ size: 'icon', 'aria-label': 'Done', title: 'Done' } as const) : {}
  const doneText = isNarrow ? <Check /> : 'Done'
  const doneButton =
    isChanged && saveForBoat ? (
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button {...look} />}>{doneText}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-label="Save this layout">
          <DropdownMenuItem onClick={saveForMe}>
            <User /> Save for me
          </DropdownMenuItem>
          <DropdownMenuItem onClick={saveForEveryone}>
            <Users /> Save for everyone
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : (
      <Button {...look} onClick={saveForMe}>
        {doneText}
      </Button>
    )
  const page = pages[current]
  const name = pageName(page, current)
  const spacing = spacingOf(page)
  const here = useMemo(() => arrangementOf(page, apps.data ?? [], grid), [page, apps.data, grid])
  // A page with app frames gives its content all the height there is.
  const frames = framesOn(pages, current)
  const [frame] = frames
  const isFramed = !!frame
  const frameName = frame && (apps.data?.find((each) => each.id === frame.app)?.name ?? nameOf(frame.app))
  // Each app once, though it can be in several frames, and those a phone has as icons too.
  const frameApps = [...new Set(frames.flatMap(({ app }) => apps.data?.find((each) => each.id === app) ?? []))]
  const [frameApp] = frameApps
  // Pages with app frames that have been shown, in that order. Each keeps its app running while Home is open.
  const [framed, setFramed] = useState<string[]>([])
  if (isFramed && pageId && !framed.includes(pageId)) setFramed([...framed, pageId])
  const heading = draft && page && (
    <Naming
      key={pageId}
      page={page}
      index={current}
      field={naming}
      isInBar={isFramed || isNarrow}
      onChange={(change) => setDraft((now) => now && changePage(now, current, change))}
    />
  )
  return (
    <div ref={box} className={cn('relative flex flex-col overflow-x-clip', isFramed ? 'h-full' : 'min-h-full')}>
      <Page
        wide
        narrow
        isDashboard
        compact={isFramed}
        inBar={isNarrow}
        hidesBell={!!draft}
        fill={isFramed}
        tall={isPlaced}
        // The first is headed by the boat, and the others by their own names.
        title={current === 0 ? (boat ?? 'Home') : name}
        name={current === 0 && !isFramed ? (boat ?? 'Home') : name}
        heading={
          draft && page ? (
            current === 0 && !isFramed && !isNarrow ? (
              <Header heading={heading} />
            ) : (
              heading
            )
          ) : isNarrow ? (
            // The dashboard's own name is in the row under it.
            <>
              <h1 className="sr-only">{name}</h1>
              <p data-on-photo className="truncate px-1 text-lg font-semibold">
                {boat ?? 'Signal K'}
              </p>
            </>
          ) : isFramed ? (
            <h1 className="flex min-w-0 items-center gap-2 px-1 text-lg font-semibold">
              <PageIcon page={page} index={current} className="size-5 flex-none text-muted-foreground" />
              <span className="truncate">{name}</span>
            </h1>
          ) : current === 0 ? (
            <Header />
          ) : (
            <h1 className="flex min-w-0 flex-1 items-center gap-2.5 px-1 text-[26px] leading-tight font-bold tracking-tight break-words @2xl:text-3xl">
              <PageIcon page={page} index={current} className="size-7 flex-none text-muted-foreground" />
              <span className="min-w-0">{name}</span>
            </h1>
          )
        }
        actions={
          draft ? (
            <>
              <Button variant="raised" size="icon" aria-label="Add" title="Add" onClick={() => setIsAdding(true)}>
                <Plus />
              </Button>
              {isChanged && !isNarrow && (
                <Button variant="raised" onClick={stop}>
                  Cancel
                </Button>
              )}
              {doneButton}
            </>
          ) : (
            <>
              {/* Here and not on the app, whose own buttons reach every corner of it on a small screen. */}
              {frameApps.length > 1 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button variant="raised" size="icon" aria-label="Open an app" title="Open an app" />}
                  >
                    <Maximize2 />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" aria-label="Open an app">
                    {frameApps.map((app) => (
                      <DropdownMenuItem key={app.id} render={<Link to={appPath(app.id)} />}>
                        <PluginIcon plugin={app} size={20} /> {app.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                frameApp && (
                  <ButtonLink
                    to={appPath(frameApp.id)}
                    variant="raised"
                    size="icon"
                    aria-label={`Open ${frameApp.name}`}
                    title={`Open ${frameApp.name}`}
                  >
                    <Maximize2 />
                  </ButtonLink>
                )
              )}
              {/* A phone has it in the row under the dashboard. */}
              {!isNarrow && (
                <Button
                  variant="raised"
                  size="icon"
                  aria-label="Search"
                  title="Search"
                  onClick={() => setIsFinding(true)}
                >
                  <Search />
                </Button>
              )}
            </>
          )
        }
        menu={
          draft ? (
            <>
              {isChanged && isNarrow && (
                <>
                  <DropdownMenuItem onClick={stop}>
                    <X /> Cancel
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem
                disabled={current === 0}
                onClick={() => changeDashboards(movePage(pages, current, current - 1))}
              >
                <ArrowUp /> Move earlier
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={current === pages.length - 1}
                onClick={() => changeDashboards(movePage(pages, current, current + 1))}
              >
                <ArrowDown /> Move later
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <SpacingChoice
                value={spacing}
                onChange={(chosen) => setDraft((now) => now && changePage(now, current, { spacing: chosen }))}
              />
              <DropdownMenuSeparator />
              {/* The last one left stays. */}
              <DropdownMenuItem
                disabled={pages.length < 2}
                onClick={() => {
                  if (!page?.items.length) return changeDashboards(removePage(pages, current))
                  setRemoved(name)
                  setIsRemoving(true)
                }}
              >
                <Trash2 /> Remove dashboard
              </DropdownMenuItem>
            </>
          ) : (
            <>
              <DropdownMenuItem disabled={!isReady} onClick={() => void edit()}>
                <Pencil /> Edit
              </DropdownMenuItem>
              {layout.isArranged && (
                <DropdownMenuItem onClick={layout.reset}>
                  <RotateCcw /> Undo my changes
                </DropdownMenuItem>
              )}
            </>
          )
        }
      >
        <Loaded query={apps} what="the apps">
          {(found) => {
            if (layout.isPending) return <Loading />
            if (layout.error)
              return (
                <Message title="Couldn’t load Home" action={<Button onClick={layout.retry}>Try again</Button>}>
                  {layout.error.message}
                </Message>
              )
            const shown = shownOn(pages, found, current, !isPlaced)
            if (!found.length && !shown.length && !draft && !isFramed && pages.length < 2) return <NoApps />
            // Outside editing a change is saved as it is made.
            const set = draft
              ? setDraft
              : isReady
                ? (next: Pages[]) => layout.setPages(pagesToSave(next, saved, layout.pages))
                : undefined
            // On a screen that shows places, what is added gets one and the rest stays where it is.
            const change =
              set &&
              ((next: Pages[]) => {
                if (!isPlaced) return set(keepOrder(pages, next, found))
                const { pages: placed, overflow, cramped } = keepPlaces(pages, next, found, grid)
                set(placed)
                if (cramped !== undefined)
                  toast(`${pageName(placed[cramped], cramped)} is full`, { description: 'The widget keeps its size.' })
                if (overflow === undefined) return
                const made = pageName(placed[overflow], overflow)
                toast(`${pageName(placed[overflow - 1], overflow - 1)} is full`, { description: `It is on ${made}.` })
                // Something added is shown. Something carried away from here isn't followed.
                if (overflow - 1 === current) show(overflow, placed)
              })
            const arranging: Arranging | undefined = isPlaced
              ? {
                  ...here,
                  grid,
                  isEditing: !!draft,
                  onEdit: isReady ? () => void edit() : undefined,
                  onChange: (places) => setDraft((now) => now && setPlaces(now, current, places, found, grid))
                }
              : undefined
            const nothing = pages.length > 1 || name !== 'Home' ? 'Nothing on this dashboard' : 'Nothing on Home'
            const tiles = {
              shown,
              pages,
              on: current,
              context,
              isEditing: !!draft,
              onChange: (next: Pages[]) => change?.(next),
              onSettings: change && ((item: WidgetItem) => setSetting({ item })),
              onAppSettings: (was: AppSetting['was']) => setAppSetting({ was })
            }
            const content =
              arrangement === 'placed' && (shown.length || frame) ? (
                <PlacedTiles {...tiles} places={here.places} />
              ) : arrangement !== 'placed' && shown.length ? (
                <Grid
                  {...tiles}
                  className={frame ? besideFor(arrangement, spacing) : GRID[spacing]}
                  onEdit={isReady ? () => void edit() : undefined}
                />
              ) : (
                <Message
                  title={frame ? `Nothing beside ${frameName}` : nothing}
                  action={change && <Button onClick={() => setIsAdding(true)}>Add</Button>}
                >
                  {draft ? 'Apps and widgets go here.' : 'Apps and widgets go here. Every app is still a search away.'}
                </Message>
              )
            const ids = pageIds(pages)
            return (
              <>
                {framed.map((id) => {
                  const at = ids.indexOf(id)
                  const all = framesOn(pages, at)
                  // Those whose page or frame was removed stop.
                  if (!all.length) return null
                  const isShown = at === current
                  const hasMore = shown.length > 0 || !!draft
                  return (
                    <FramePage
                      key={id}
                      on={id}
                      isShown={isShown}
                      arranging={isShown ? arranging : undefined}
                      frames={all.map((its): FrameShown => {
                        const app = found.find((each) => each.id === its.app)
                        return {
                          id: its.id,
                          app: its.app,
                          frame: app ? <AppFrame app={app} /> : <Gone id={its.app} />,
                          controls: isShown && draft && (
                            <FrameControls
                              name={app?.name ?? nameOf(its.app)}
                              isToEdge={arrangement === 'panel'}
                              onRemove={() => change?.(remove(draft, its.id, at))}
                              onSettings={() => setAppSetting({ was: its })}
                              onIcon={toIcon(draft, at, its, (next) => change?.(next))}
                              others={draft.flatMap((page, index) =>
                                index === current || !canShow(draft, index, { isPane: true })
                                  ? []
                                  : [{ index, name: pageName(page, index) }]
                              )}
                              onCarry={(to) => change?.(moveTo(draft, its.id, to, at))}
                            />
                          )
                        }
                      })}
                      arrangement={arrangement}
                      spacing={spacingOf(pages[at])}
                      summary={isShown ? shown.flatMap(({ item }) => (item.type === 'widget' ? [item] : [])) : []}
                      context={context}
                      isEditing={!!draft}
                    >
                      {isShown && hasMore && content}
                    </FramePage>
                  )
                })}
                {!isFramed && (
                  // Made anew for each dashboard.
                  <div key={pageId} data-spacing={spacing} className={cn(isPlaced && 'flex flex-1 flex-col')}>
                    {isPlaced && shown.length ? (
                      <Board arranging={arranging} className={cn('flex-1', TO_EDGE[spacing])}>
                        {content}
                      </Board>
                    ) : (
                      content
                    )}
                  </div>
                )}
                {/* Going to another dashboard takes the changes along. */}
                <LeaveGuard when={isChanged} stays={(next) => isDashboard(next.pathname)}>
                  Your changes to the dashboards will be lost.
                </LeaveGuard>
                <Launcher
                  open={isFinding}
                  onOpenChange={setIsFinding}
                  apps={found}
                  pages={pages}
                  on={current}
                  lastUsed={layout.lastUsed}
                  onChange={change}
                />
                <AddWidget
                  open={isAdding}
                  onOpenChange={setIsAdding}
                  apps={found}
                  onType={(type) => {
                    setIsAdding(false)
                    setSetting({ item: newWidget(type), isNew: true })
                  }}
                  onDashboard={() => {
                    setIsAdding(false)
                    setIsAddingPage(true)
                  }}
                  onApp={(app) => {
                    setIsAdding(false)
                    setAppSetting({ app })
                  }}
                />
                <AppSettings
                  setting={appSetting}
                  apps={found}
                  pages={pages}
                  on={current}
                  onClose={() => setAppSetting(undefined)}
                  onBack={() => {
                    setAppSetting(undefined)
                    setIsAdding(true)
                  }}
                  onSave={(choice, was) => {
                    if (!change) return cannotSave('Home can’t be changed right now.')
                    if (was && !isOn(pages, was.id, current)) return cannotSave('This widget is no longer on Home.')
                    change(putApp(pages, current, choice, was))
                    setAppSetting(undefined)
                  }}
                />
                <WidgetSettings
                  item={setting?.item}
                  isNew={setting?.isNew}
                  context={context}
                  items={items}
                  onClose={() => setSetting(undefined)}
                  onBack={() => {
                    setSetting(undefined)
                    setIsAdding(true)
                  }}
                  onSave={(item) => {
                    if (!change) return cannotSave('Home can’t be changed right now.')
                    // Removed on another device while its settings were open, so there is nothing to change.
                    if (!setting?.isNew && !isOn(pages, item.id)) return cannotSave('This widget is no longer on Home.')
                    change(setting?.isNew ? addItem(pages, item, current) : replace(pages, item))
                    setSetting(undefined)
                  }}
                />
                <AddDashboard
                  open={isAddingPage}
                  onOpenChange={setIsAddingPage}
                  items={items}
                  context={context}
                  arrangement={arrangement}
                  chart={chart}
                  onAdd={addDashboards}
                  onBack={() => {
                    setIsAddingPage(false)
                    setIsAdding(true)
                  }}
                  // Its name is what comes next, and typing replaces it, unless someone is typing there already.
                  naming={() => {
                    if (document.activeElement !== naming.current) naming.current?.select()
                    return naming.current
                  }}
                />
                <Confirm
                  open={isRemoving}
                  title={`Remove ${removed}?`}
                  action="Remove dashboard"
                  destructive
                  onConfirm={() => changeDashboards(removePage(pages, current))}
                  onClose={() => setIsRemoving(false)}
                >
                  Everything on it goes with it. Apps stay installed, and can be found by searching.
                </Confirm>
              </>
            )
          }}
        </Loaded>
      </Page>
      {/* At the bottom of a dashboard too short to scroll. A pane usually covers most of the photo, so one with a pane has none. */}
      {!isFramed && (background || isPhotoComing) && (
        // As tall before there is a photo to credit, so the widgets above keep their size when it comes.
        <div className="mt-auto min-h-8 flex-none">{background && <Credit photo={background} />}</div>
      )}
    </div>
  )
}

/** Says why a widget's settings weren't saved. They stay open, since closing them would lose what was just set up. */
const cannotSave = (why: string) => void toast.error('Couldn’t save', { description: why })

/** Who took the photo behind the page, which Pexels asks to be shown with it. */
function Credit({ photo }: { photo: NonNullable<ReturnType<typeof useShownBackground>> }) {
  return (
    <p data-credit className="flex min-h-8 items-center justify-end gap-1 px-5 pb-3 text-xs text-foreground/55 md:px-9">
      <span>
        Photo by {/* The name leads to the photo's page on Pexels, which is the link Pexels asks for. */}
        <a href={photo.url} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
          {photo.by}
        </a>
      </span>
      {/* A photo someone picked stays until they pick another. */}
      {!photo.isChosen && (
        <button
          type="button"
          aria-label="Next photo"
          title="Next photo"
          onClick={nextPhoto}
          className="-my-2 -mr-2 flex size-9 items-center justify-center rounded-full outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <SkipForward className="size-4" />
        </button>
      )}
    </p>
  )
}

/** What stands in the place of an app that isn't installed any more. */
function Gone({ id }: { id: string }) {
  return (
    <InPlace>
      <Message title={`${nameOf(id)} isn’t here`}>It may have been disabled or uninstalled.</Message>
    </InPlace>
  )
}

function NoApps() {
  const isAdmin = useIsAdmin()
  return (
    <Message title="No apps yet" action={isAdmin && <ButtonLink to="/plugins/add">Install an app</ButtonLink>}>
      {isAdmin
        ? 'Chart plotters, instrument screens and other apps you install show up here.'
        : 'Apps an admin installs on this boat show up here.'}
    </Message>
  )
}
