import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleMinus,
  CornerUpRight,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  SkipForward,
  Trash2,
  User,
  Users
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Confirm } from '@/components/Confirm'
import { Loaded, Loading, Message } from '@/components/Message'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { nextPhoto, useShownBackground } from '@/home/backgrounds'
import { Header, useBoatName } from '@/home/Header'
import { AppSettings, type AppSetting } from '@/home/AppSettings'
import { AppSizes } from '@/home/AppSizes'
import { Launcher } from '@/home/Launcher'
import {
  addItem,
  canShow,
  changePage,
  framesOn,
  isOn,
  move,
  movePage,
  moveTo,
  newPage,
  pageIds,
  pageName,
  putApp,
  remove,
  removePage,
  replace,
  shownOn,
  swapFrame,
  type Shown
} from '@/home/layout'
import {
  appPath,
  starterPaths,
  type App,
  type AppItem,
  type FrameItem,
  type LayoutPage as Pages,
  type Size,
  type WidgetItem
} from '@/home/model'
import { isFocusTaken } from '@/home/menuFocus'
import { AddPage, PageDots, PageField, PageIcon, PageTabs, useIsWide, useSwipe } from '@/home/Pages'
import { chartFor } from '@/home/chart'
import { AppFrame, InPlace } from '@/home/AppFrame'
import { FrameControls } from '@/home/FrameControls'
import { BESIDE, FramePage, useArrangement, type FrameShown } from '@/home/FramePage'
import { GRID, SPANS } from '@/home/grid'
import { asOrdinary, pagesToSave, startPages } from '@/home/presets'
import { useApps } from '@/home/useApps'
import { useLayout } from '@/home/useLayout'
import { PluginIcon } from '@/plugins/PluginIcon'
import { nameOf } from '@/plugins/model'
import { useBoatData } from '@/data/useBoatData'
import { queries, useIsAdmin } from '@/server/queries'
import { AddWidget } from '@/widgets/AddWidget'
import { typeOf } from '@/widgets/catalog'
import { newWidget, sizeOf, type Context } from '@/widgets/slots'
import { describe, SizeIcon, Widget } from '@/widgets/Widget'
import { dataPath } from './DataPage'
import { SIZE_NAMES, WidgetSettings } from '@/widgets/WidgetSettings'

const TILE =
  'flex h-full w-full flex-col items-center gap-2 rounded-xl px-1 pt-3 pb-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

export function HomePage() {
  const apps = useApps()
  const background = useShownBackground()
  const boat = useBoatName()
  const { items, isRead, isFresh, error: unread, refetch } = useBoatData()
  // What the last visit left can be old, and it is only read again by itself while live updates are coming.
  useEffect(() => void refetch({ cancelRefetch: false }), [refetch])
  // As one string, so the layout is worked out again only when what the boat reports of these changes.
  const starters = starterPaths(new Map(items.map((item) => [item.path, item]))).join(' ')
  const layout = useLayout(apps.data, starters)
  // What's being arranged. Nothing is saved until Done, so an admin can say who it's for.
  const [draft, setDraft] = useState<Pages[]>()
  const [isFinding, setIsFinding] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  // The widget whose settings are open. A new one joins Home when its settings are saved.
  const [setting, setSetting] = useState<{ item: WidgetItem; isNew?: boolean }>()
  // The same for a widget that shows an app.
  const [appSetting, setAppSetting] = useState<AppSetting>()
  const definitions = useQuery(queries.unitDefinitions).data
  const context = useMemo<Context>(
    () => ({ byPath: new Map(items.map((item) => [item.path, item])), definitions }),
    [items, definitions]
  )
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
  const [params, setParams] = useSearchParams()
  const current = Math.max(0, pageIds(pages).indexOf(params.get('page') ?? ''))
  const pageId = pageIds(pages)[current]
  // Which page was turned to last, and which way, so it comes in from that side. The one before it can show a moment longer.
  const [turned, setTurned] = useState<{ to: string; way: 1 | -1 }>()
  /** Shows a page of `among`, which is the pages as they are about to be when a change moves them around. */
  const show = (index: number, among = pages) => {
    const to = Math.max(0, Math.min(index, among.length - 1))
    if (among === pages && to === current) return
    const id = pageIds(among)[to]!
    // One that only moved among the others is showing already.
    setTurned(id === pageId ? undefined : { to: id, way: to < current ? -1 : 1 })
    // Turning pages isn't going somewhere new, so Back still leaves Home. Whatever else the address holds stays.
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        if (to === 0) next.delete('page')
        else next.set('page', id)
        return next
      },
      { replace: true }
    )
  }
  const [isAddingPage, setIsAddingPage] = useState(false)
  const [removing, setRemoving] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // A page starts at its top, wherever the last one was scrolled to.
  useLayoutEffect(() => void box.current?.closest('main')?.scrollTo({ top: 0 }), [pageId])
  useSwipe(box, (by) => show(current + by), !!draft, pages.length < 2)
  // With room for them, the pages are tabs in the bar. Without, they are dots under the page.
  const isWide = useIsWide(box)
  const { arrangement, hasOneFrame } = useArrangement(box)
  // The keys are listened for once, and turn from whichever page is showing when one is pressed.
  // That is set before a page is painted, so a key pressed right then doesn't count from the page before.
  const turn = useRef<(by: 1 | -1) => void>(() => {})
  useLayoutEffect(() => {
    turn.current = (by) => show(current + by)
  })
  // Compared with what editing started from. What's saved can change underneath, from another device.
  const [from, setFrom] = useState<{ pages: Pages[]; saved: Pages[] }>()
  const isChanged = !!draft && draft !== from?.pages
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setIsFinding(true)
      }
      // Escape also closes menus and the launcher, so it only leaves editing when there is nothing to lose. With a
      // widget's settings open it is for them, and leaving editing underneath would save the widget without Done.
      const hasSheet = !!setting || !!appSetting || isAdding || isAddingPage || removing
      // So it is with a popup open over the page, which Escape closes.
      const inPopup = event.target instanceof Element && !!event.target.closest('[role="dialog"]')
      if (event.key === 'Escape' && !isChanged && !hasSheet && !inPopup) setDraft(undefined)
      // The arrow keys turn pages, unless something that uses them itself has the keyboard.
      const isTurn = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
      const isBusy = isFinding || isAdding || !!setting || !!appSetting || removing
      const isTaken =
        event.target instanceof Element &&
        !!event.target.closest(
          'input, textarea, select, [contenteditable], [role="menu"], [role="dialog"], [role="alertdialog"], [role="slider"], [role="tablist"], [role="listbox"], [role="radiogroup"]'
        )
      const isPlain = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
      // A held key turns one page, and a key something else has already used turns none.
      if (isTurn && !isBusy && !isTaken && isPlain && !event.repeat && !event.defaultPrevented)
        turn.current(event.key === 'ArrowLeft' ? -1 : 1)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [isChanged, setting, appSetting, isAdding, isAddingPage, isFinding, removing])
  // Editing what hasn't loaded would save an empty layout over the real one. A Home nobody has arranged starts with
  // widgets for what the boat reports, so it waits for the boat's data too.
  // So are the pages a new Home has, and one saved by the name of its preset. Without that data they would be saved
  // with nothing on them, for good. With data from the last visit, they would lack what was switched on since.
  const isFound = layout.isDefault || layout.pages.some((page) => page.preset)
  const isKnown = isRead && !(isFound && (!isFresh || unread))
  const isReady = !!apps.data && !layout.isPending && !layout.error && !layout.isUnsure && isKnown
  const edit = () => {
    if (!isReady) return
    // Every page gets an id to be known by, so one keeps its address when the pages are moved around. Giving them
    // isn't a change by itself.
    const ids = pageIds(saved)
    const identified = saved.map((page, index) => (page.id === ids[index] ? page : { ...page, id: ids[index] }))
    setFrom({ pages: identified, saved: layout.pages })
    setDraft(identified)
  }
  const addPage = (made?: Partial<Pages>) => {
    setIsAddingPage(false)
    if (!draft) return
    const next = [...draft, newPage(draft, made)]
    setDraft(next)
    show(next.length - 1, next)
  }
  const carryPage = (from: number, to: number) => {
    if (!draft) return
    const next = movePage(draft, from, to)
    setDraft(next)
    // The page that is showing stays, wherever the move left it.
    show(pageIds(next).indexOf(pageIds(draft)[current]!), next)
  }
  const dropPage = () => {
    if (!draft) return
    const next = removePage(draft, current)
    setDraft(next)
    show(Math.min(current, next.length - 1), next)
  }
  const toSave = (next: Pages[]) => (from ? pagesToSave(next, from.pages, from.saved) : next)
  const saveForMe = () => {
    if (isChanged) layout.setPages(toSave(draft))
    setDraft(undefined)
  }
  const saveForEveryone = () => {
    if (!draft || !saveForBoat) return
    saveForBoat(toSave(draft)).then(
      () => {
        // An arrangement of my own would hide the one I just gave everyone.
        if (layout.isArranged) layout.reset()
        setDraft(undefined)
      },
      (error: Error) => toast.error('Couldn’t save it for everyone', { description: error.message })
    )
  }
  const page = pages[current]
  const name = pageName(page, current)
  // A page with app frames gives them most of its room. Anything else on the page is beside them.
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
  const way = turned?.to === pageId ? turned?.way : undefined
  const enter = cn(way === 1 && 'animate-page-next', way === -1 && 'animate-page-previous')
  const heading = (
    <PageHeading
      page={page}
      name={name}
      index={current}
      onChange={draft ? (change) => setDraft(changePage(draft, current, change)) : undefined}
    />
  )
  const dots = (pages.length > 1 || draft) && (
    <PageDots
      pages={pages}
      current={current}
      onGo={show}
      onAdd={draft ? () => setIsAddingPage(true) : undefined}
      onEarlier={draft && current > 0 ? () => carryPage(current, current - 1) : undefined}
      onLater={draft && current < pages.length - 1 ? () => carryPage(current, current + 1) : undefined}
      isArranging={!!draft && pages.length > 1}
    />
  )
  return (
    // Clipped, since a page that comes in from the side starts partly outside.
    <div ref={box} className={cn('relative flex flex-col overflow-x-clip', isFramed ? 'h-full' : 'min-h-full')}>
      <Page
        wide
        compact={isFramed}
        // The first page is the boat's own. The others are known by their names, which their tabs already show.
        title={current === 0 ? (boat ?? 'Home') : isWide ? undefined : name}
        name={current === 0 && !isFramed ? (boat ?? 'Home') : name}
        center={
          isWide ? (
            <PageTabs
              pages={pages}
              current={current}
              onGo={show}
              onAdd={draft ? () => setIsAddingPage(true) : undefined}
              onMove={draft ? carryPage : undefined}
              onChange={draft ? (change) => setDraft(changePage(draft, current, change)) : undefined}
            />
          ) : (
            // Without a panel to stand on, the bar is the one place on a page led by an app that has room for them.
            isFramed && arrangement !== 'panel' && dots
          )
        }
        heading={
          current === 0 && !isFramed ? (
            <Header />
          ) : isWide ? (
            <h1 className="sr-only">{name}</h1>
          ) : isFramed ? (
            // While editing the bar is full of buttons, and the field that names the page is under it.
            !draft && (
              <h1 className="flex min-w-0 items-center gap-2 px-1 text-lg font-semibold">
                <PageIcon page={page} index={current} className="size-5 flex-none text-muted-foreground" />
                <span className="truncate">{name}</span>
              </h1>
            )
          ) : (
            heading
          )
        }
        isBusy={!!draft}
        actions={
          draft ? (
            <>
              <Button
                variant="raised"
                size="icon"
                aria-label="Add"
                title="Add a widget"
                onClick={() => setIsAdding(true)}
              >
                <Plus />
              </Button>
              {pages.length > 1 && (
                <Button
                  variant="raised"
                  size="icon"
                  aria-label="Remove page"
                  title={`Remove ${name}`}
                  // An empty page has nothing to lose.
                  onClick={() => (page?.items.length ? setRemoving(true) : dropPage())}
                >
                  <Trash2 />
                </Button>
              )}
              {isChanged && (
                <Button variant="raised" onClick={() => setDraft(undefined)}>
                  Cancel
                </Button>
              )}
              {isChanged && saveForBoat ? (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button />}>Done</DropdownMenuTrigger>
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
                <Button onClick={saveForMe}>Done</Button>
              )}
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
              ) : frameApp ? (
                <ButtonLink
                  to={appPath(frameApp.id)}
                  variant="raised"
                  size="icon"
                  aria-label={`Open ${frameApp.name}`}
                  title={`Open ${frameApp.name}`}
                >
                  <Maximize2 />
                </ButtonLink>
              ) : (
                // Its room is kept on the other pages, so the tabs stay where they are.
                (isWide || isFramed) &&
                pages.some((_, index) => framesOn(pages, index).length) && <span aria-hidden className="size-11" />
              )}
              <Button variant="raised" size="icon" aria-label="Find an app" onClick={() => setIsFinding(true)}>
                <Search />
              </Button>
            </>
          )
        }
        menu={
          <>
            <DropdownMenuItem disabled={!isReady} onClick={edit}>
              <Pencil /> Edit Home
            </DropdownMenuItem>
            {layout.isArranged && (
              <DropdownMenuItem onClick={layout.reset}>
                <RotateCcw /> Undo my changes
              </DropdownMenuItem>
            )}
          </>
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
            const shown = shownOn(pages, found, current, hasOneFrame)
            if (!found.length && !shown.length && !draft && !isFramed && pages.length < 2) return <NoApps />
            // Outside editing a change is saved as it is made.
            const change = draft
              ? setDraft
              : isReady
                ? (next: Pages[]) => layout.setPages(pagesToSave(next, saved, layout.pages))
                : undefined
            const nothing = pages.length > 1 ? 'Nothing on this page' : 'Nothing on Home'
            const content = shown.length ? (
              <Grid
                shown={shown}
                pages={pages}
                on={current}
                context={context}
                className={frame ? BESIDE[arrangement] : GRID}
                onSettings={change && ((item) => setSetting({ item }))}
                onAppSettings={(was) => setAppSetting({ was })}
                isEditing={!!draft}
                onEdit={isReady ? edit : undefined}
                onChange={setDraft}
              />
            ) : (
              <Message
                title={frames.length > 1 ? 'Nothing beside the apps' : frame ? `Nothing beside ${frameName}` : nothing}
                action={change && <Button onClick={() => setIsAdding(true)}>Add</Button>}
              >
                {draft ? 'Apps and widgets go here.' : 'Apps and widgets go here. Every app is still a search away.'}
              </Message>
            )
            const ids = pageIds(pages)
            const credit = background && (
              <Credit
                photo={background}
                className={arrangement === 'panel' ? 'px-4 pb-1.5' : 'px-1 pt-2 pb-0 md:px-1'}
              />
            )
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
                      isShown={isShown}
                      hasOneFrame={hasOneFrame}
                      frames={all.map((its, index): FrameShown => {
                        const app = found.find((each) => each.id === its.app)
                        return {
                          id: its.id,
                          app: its.app,
                          frame: app ? <AppFrame app={app} /> : <Gone id={its.app} />,
                          controls: isShown && draft && (
                            <FrameControls
                              name={app?.name ?? nameOf(its.app)}
                              isToEdge={arrangement === 'panel'}
                              onRemove={() => setDraft(remove(draft, its.id, at))}
                              onSettings={() => setAppSetting({ was: its })}
                              onIcon={toIcon(draft, at, its, setDraft)}
                              onEarlier={index > 0 ? () => setDraft(swapFrame(draft, at, its.id, -1)) : undefined}
                              onLater={
                                index < all.length - 1 ? () => setDraft(swapFrame(draft, at, its.id, 1)) : undefined
                              }
                              others={draft.flatMap((page, index) =>
                                index === current || !canShow(draft, index, { isPane: true })
                                  ? []
                                  : [{ index, name: pageName(page, index) }]
                              )}
                              onCarry={(to) => setDraft(moveTo(draft, its.id, to, at))}
                            />
                          )
                        }
                      })}
                      arrangement={arrangement}
                      enter={enter}
                      above={isShown && draft && !isWide && <div className="flex-none pb-3">{heading}</div>}
                      summary={isShown ? shown.flatMap(({ item }) => (item.type === 'widget' ? [item] : [])) : []}
                      context={context}
                      isEditing={!!draft}
                      foot={
                        <>
                          {arrangement === 'panel' && dots}
                          {credit}
                        </>
                      }
                    >
                      {isShown && hasMore && (
                        <>
                          {content}
                          {arrangement !== 'panel' && credit}
                        </>
                      )}
                    </FramePage>
                  )
                })}
                {!isFramed && (
                  <div
                    // Made anew for each page, so each comes in from the side it was turned to from.
                    key={pageId}
                    className={cn('motion-reduce:animate-none', enter)}
                  >
                    {content}
                  </div>
                )}
                {/* Turning a page of Home takes the changes along. */}
                <LeaveGuard when={isChanged} stays={(next) => next.pathname === '/'}>
                  Your changes to Home will be lost.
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
                <AddPage
                  open={isAddingPage}
                  onOpenChange={setIsAddingPage}
                  items={items}
                  chart={chart}
                  onAdd={addPage}
                />
                <Confirm
                  open={removing}
                  title={`Remove ${name}?`}
                  action="Remove page"
                  destructive
                  onConfirm={dropPage}
                  onClose={() => setRemoving(false)}
                >
                  Everything on it leaves Home with it. Apps stay installed, and can be found by searching.
                </Confirm>
              </>
            )
          }}
        </Loaded>
      </Page>
      {/* A page led by an app has the dots and the photo's credit among its widgets, so the app gets the height. */}
      {!isFramed && (
        <>
          {/* Above whatever the page scrolls under them, and at the bottom of a page too short to scroll. */}
          {/* Keeps the photo's credit at the bottom of a page too short to scroll, as the dots do. */}
          {isWide && <div className="mt-auto" />}
          {!isWide && (
            <div className="pointer-events-none sticky bottom-3 z-10 mt-auto flex justify-center pt-3">{dots}</div>
          )}
          {background && <Credit photo={background} />}
        </>
      )}
    </div>
  )
}

/** Says why a widget's settings weren't saved. They stay open, since closing them would lose what was just set up. */
const cannotSave = (why: string) => void toast.error('Couldn’t save', { description: why })

interface PageHeadingProps {
  page?: Pages
  name: string
  index: number
  /** Given while Home is edited, when the heading is the field that changes the page's name and icon. */
  onChange?: (change: { name?: string; icon?: string }) => void
}

/** What a page after the first is headed by: its icon and its name. */
function PageHeading({ page, name, index, onChange }: PageHeadingProps) {
  return (
    // One element whether or not it is being edited, which the bar above watches to know when it has scrolled away.
    <h1
      aria-label={name}
      className="flex min-w-0 flex-1 items-center gap-2.5 px-1 text-[26px] leading-tight font-bold tracking-tight break-words @2xl:text-3xl"
    >
      {onChange && page ? (
        // Made anew for each page, so it starts from that page's name.
        <PageField key={index} page={page} index={index} onChange={onChange} />
      ) : (
        <>
          <PageIcon page={page} className="size-7 flex-none text-muted-foreground" />
          {name}
        </>
      )}
    </h1>
  )
}

/** Who took the photo behind Home, which Pexels asks to be shown with it. */
function Credit({
  photo,
  className
}: {
  photo: NonNullable<ReturnType<typeof useShownBackground>>
  className?: string
}) {
  return (
    <p
      data-credit
      className={cn('flex items-center justify-end gap-1 px-5 pb-3 text-xs text-foreground/55 md:px-9', className)}
    >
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

function Tile({ app }: { app: App }) {
  return (
    <>
      <span className="rounded-[14px] shadow-sm transition group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">
        <PluginIcon plugin={app} size={64} />
      </span>
      <span className="line-clamp-2 w-full px-1 text-center text-[13px] leading-tight font-medium break-words">
        {app.name}
      </span>
    </>
  )
}

/** Turns an app frame into its app's icon. Nothing when the page has that icon already. */
const toIcon = (pages: Pages[], on: number, frame: FrameItem, onChange: (pages: Pages[]) => void) => {
  const choice = { app: frame.app, isPane: false }
  return canShow(pages, on, choice, frame) ? () => onChange(putApp(pages, on, choice, frame)) : undefined
}

interface GridProps {
  shown: Shown[]
  pages: Pages[]
  /** The page being shown. */
  on: number
  context: Context
  /** How the tiles are laid out. */
  className: string
  /** Opens a widget's settings. Missing while Home can't be changed. */
  onSettings?: (item: WidgetItem) => void
  onAppSettings: (item: AppItem | FrameItem) => void
  isEditing: boolean
  /** Starts editing, when a held app is picked up. Missing while Home can't be changed. */
  onEdit?: () => void
  onChange: (pages: Pages[]) => void
}

// As long as a phone's home screen asks for, and just short of the browser's own menu for a held link.
const HOLD_MS = 400
const SLIP_PX = 8

/**
 * The apps and widgets on Home. Touching one opens it, and holding one picks it up and starts editing, in the same
 * press. While editing, one drags at once, and touching it offers the same moves without dragging.
 */
function Grid({
  shown,
  pages,
  on,
  context,
  className,
  isEditing,
  onEdit,
  onChange,
  onSettings,
  onAppSettings
}: GridProps) {
  // The press that started editing keeps the constraint it began with until it lets go.
  const [isFirstHold, setIsFirstHold] = useState(false)
  const isQuick = isEditing && !isFirstHold
  const hold = { delay: HOLD_MS, tolerance: SLIP_PX }
  // Outside editing a press has to stay a moment before it drags, so a touch still opens the app and a swipe still
  // scrolls. While editing an app follows the finger as soon as it moves, the way a home screen does, and the page
  // scrolls from the space around the apps or when an app is dragged to its edge.
  const move6 = { distance: 6 }
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: isQuick ? move6 : hold }),
    useSensor(TouchSensor, { activationConstraint: isQuick ? move6 : hold })
  )
  const droppedRef = useSuppressedClick()
  // A drop's click comes right behind it. A drag that ends without one must not take a later click, such as Enter on
  // a button, which no press comes before.
  const release = () => setTimeout(() => (droppedRef.current = false), 100)
  const items = pages[on]?.items ?? []
  const at = (id: unknown) => items.findIndex((item) => item.id === id)
  const swap = (one: Shown, neighbor?: Shown) =>
    neighbor && onChange(move(pages, at(one.item.id), at(neighbor.item.id), on))
  // The other pages something here could be carried to.
  const others = pages.flatMap((page, index) => (index === on ? [] : [{ index, name: pageName(page, index) }]))
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={() => {
        droppedRef.current = true
        if (isEditing) return
        setIsFirstHold(true)
        onEdit?.()
      }}
      onDragCancel={() => {
        setIsFirstHold(false)
        release()
      }}
      onDragEnd={({ active, over }) => {
        setIsFirstHold(false)
        release()
        if (over && active.id !== over.id) onChange(move(pages, at(active.id), at(over.id), on))
      }}
    >
      <SortableContext items={shown.map(({ item }) => item.id)} strategy={rectSortingStrategy}>
        <ul className={className}>
          {shown.map((one, index) => (
            <GridTile
              key={one.item.id}
              shown={one}
              context={context}
              isEditing={isEditing}
              isFixed={!isEditing && !onEdit}
              onEarlier={index > 0 ? () => swap(one, shown[index - 1]) : undefined}
              onLater={index < shown.length - 1 ? () => swap(one, shown[index + 1]) : undefined}
              onRemove={() => onChange(remove(pages, one.item.id, on))}
              onSettings={onSettings}
              onAppSettings={onAppSettings}
              onResize={(item, size) => onChange(replace(pages, { ...item, size }))}
              onPane={
                one.item.type === 'app' && canShow(pages, on, { isPane: true })
                  ? () => onChange(putApp(pages, on, { app: one.item.id, isPane: true }, one.item as AppItem))
                  : undefined
              }
              onIcon={one.item.type === 'frame' ? toIcon(pages, on, one.item, onChange) : undefined}
              // A page has one icon of each app, and a few apps running.
              others={others.filter(({ index }) =>
                one.item.type === 'frame' ? canShow(pages, index, { isPane: true }) : !isOn(pages, one.item.id, index)
              )}
              onCarry={(to) => onChange(moveTo(pages, one.item.id, to, on))}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}

/**
 * Letting go of a dragged app is also a click on it, which would open it. The drag library stops that click from
 * reaching the page but not from following the link, so it is stopped here, before anything else hears it.
 */
function useSuppressedClick() {
  const dropped = useRef(false)
  useEffect(() => {
    const onClick = (event: Event) => {
      if (!dropped.current) return
      dropped.current = false
      event.preventDefault()
      event.stopPropagation()
    }
    // A drag can end without a click, and the next press is then a new one.
    const onDown = () => (dropped.current = false)
    addEventListener('click', onClick, true)
    addEventListener('pointerdown', onDown, true)
    return () => {
      removeEventListener('click', onClick, true)
      removeEventListener('pointerdown', onDown, true)
    }
  }, [])
  return dropped
}

/**
 * Each tile's own speed and starting point, so the grid doesn't sway as one. The same every time for the same tile.
 * `amount` turns it down for a large tile, whose corners would otherwise travel much further than an icon's.
 */
function wiggle(id: string, amount = 1): CSSProperties {
  let seed = 0
  for (const letter of id) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0
  const turn = 110 + (seed % 40)
  const shift = 150 + ((seed >>> 8) % 50)
  return {
    ['--wiggle' as string]: amount,
    animationDuration: `${turn}ms, ${shift}ms`,
    animationDelay: `-${(seed >>> 4) % turn}ms, -${(seed >>> 12) % shift}ms`,
    animationDirection: seed % 2 ? 'alternate' : 'alternate-reverse'
  }
}

interface GridTileProps {
  shown: Shown
  context: Context
  isEditing: boolean
  /** Can't be picked up. */
  isFixed: boolean
  onEarlier?: () => void
  onLater?: () => void
  onRemove: () => void
  onSettings?: (item: WidgetItem) => void
  onAppSettings: (item: AppItem | FrameItem) => void
  onResize: (item: WidgetItem, size: Size) => void
  /** Shows an app on the page, running. Missing when the page has no room for another. */
  onPane?: () => void
  /** Shows an app that runs on larger screens as its icon on all of them. */
  onIcon?: () => void
  /** The other pages, for carrying this to one of them. */
  others: { index: number; name: string }[]
  onCarry: (to: number) => void
}

function GridTile({
  shown,
  context,
  isEditing,
  isFixed,
  onEarlier,
  onLater,
  onRemove,
  onSettings,
  onAppSettings,
  onResize,
  onPane,
  onIcon,
  others,
  onCarry
}: GridTileProps) {
  const [isOpen, setIsOpen] = useState(false)
  // A menu left open when editing ends would open by itself the next time.
  if (!isEditing && isOpen) setIsOpen(false)
  const link = useRef<HTMLAnchorElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const isTouch = useRef(false)
  const { item, app } = shown
  const widget = item.type === 'widget' ? item : undefined
  const type = widget && typeOf(widget.widget)
  const size = widget ? sizeOf(widget, type) : '1x1'
  const said = widget && describe(widget, context)
  const name = app?.name ?? said?.name ?? ''
  // A widget opens the value it shows. One with nothing chosen opens its settings.
  const choice = said?.opens
  const path = choice?.path
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: isFixed })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('flex min-w-0', SPANS[size], isDragging && 'relative z-10')}
    >
      <div
        style={isEditing ? wiggle(item.id, widget ? 0.4 : 1) : undefined}
        className={cn(
          'relative flex w-full motion-reduce:animate-none',
          isEditing && !isDragging && !isOpen && 'animate-wiggle'
        )}
      >
        {/*
          The same link in both modes, because a finger's drag ends when the element under it is replaced. While
          editing it acts as a button for the menu, which isn't its own trigger: that opens on the press that starts a
          drag.
        */}
        <Link
          ref={link}
          to={app ? appPath(app.id) : path ? dataPath(path, '', choice.source) : '/'}
          // The browser's own drag of a link or its picture would take the press.
          draggable={false}
          {...(isEditing
            ? { role: 'button', 'aria-label': `Arrange ${name}`, 'aria-haspopup': 'menu', 'aria-expanded': isOpen }
            : said && { 'aria-label': `${said.name}: ${said.text}` })}
          {...listeners}
          onPointerDown={(event) => (isTouch.current = event.pointerType === 'touch')}
          onClick={(event) => {
            if (isEditing) {
              event.preventDefault()
              setIsOpen(true)
            } else if (widget && !path) {
              event.preventDefault()
              onSettings?.(widget)
            }
          }}
          onKeyDown={(event) => {
            if (!isEditing || event.key !== ' ') return
            event.preventDefault()
            setIsOpen(true)
          }}
          // A held finger also asks the browser for its own menu for the link.
          onContextMenu={(event) => isTouch.current && event.preventDefault()}
          className={cn(
            'transition-transform select-none [-webkit-touch-callout:none] [-webkit-user-drag:none] motion-reduce:transition-none',
            widget
              ? 'block h-full w-full rounded-xl p-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
              : TILE,
            // While editing, a finger moving on a tile is a drag, not a scroll.
            // The icon answers a pointer only where a touch opens the app.
            isEditing ? 'cursor-grab touch-none' : 'group touch-manipulation',
            isDragging && (widget ? 'scale-105 cursor-grabbing' : 'scale-110 cursor-grabbing')
          )}
        >
          {app ? <Tile app={app} /> : widget && <Widget item={widget} context={context} />}
        </Link>
        {isEditing && !isDragging && (
          <button
            type="button"
            aria-label={`Remove ${name}`}
            onClick={onRemove}
            className={cn(
              'absolute flex size-7 items-center justify-center rounded-full bg-muted text-foreground shadow-sm ring-1 ring-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50 in-data-photo:bg-black/55 in-data-photo:backdrop-blur-md',
              widget ? '-top-1.5 -left-1.5' : 'top-0.5 left-1/2 -ml-[42px]'
            )}
          >
            <Minus className="size-4" strokeWidth={3} />
          </button>
        )}
      </div>
      <DropdownMenu open={isEditing && isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent
          align="center"
          anchor={link}
          ref={menu}
          finalFocus={() => !isFocusTaken(menu.current) && link.current}
          aria-label={`Arrange ${name}`}
        >
          {widget && (
            <DropdownMenuItem disabled={!onSettings} onClick={() => onSettings?.(widget)}>
              <Settings2 /> Settings
            </DropdownMenuItem>
          )}
          {widget &&
            type &&
            type.sizes.length > 1 &&
            type.sizes.map((each) => (
              <DropdownMenuItem key={each} onClick={() => onResize(widget, each)}>
                <SizeIcon size={each} /> {SIZE_NAMES[each]}
                {each === size && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          {item.type !== 'widget' && (
            <>
              <DropdownMenuItem onClick={() => onAppSettings(item)}>
                <Settings2 /> Settings
              </DropdownMenuItem>
              <AppSizes isPane={item.type === 'frame'} onPane={onPane} onIcon={onIcon} />
            </>
          )}
          <DropdownMenuItem disabled={!onEarlier} onClick={onEarlier}>
            <ArrowLeft /> Move earlier
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onLater} onClick={onLater}>
            <ArrowRight /> Move later
          </DropdownMenuItem>
          {others.map((other) => (
            <DropdownMenuItem key={other.index} onClick={() => onCarry(other.index)}>
              <CornerUpRight /> Move to {other.name}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onClick={onRemove}>
            <CircleMinus /> Remove from Home
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

/** What stands in the place of an app that isn't installed any more. */
function Gone({ id }: { id: string }) {
  return (
    <InPlace>
      <Message title={`${nameOf(id)} isn’t here`}>It may have been turned off or uninstalled.</Message>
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
