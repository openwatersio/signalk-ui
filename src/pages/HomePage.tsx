import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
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
  Eye,
  Gauge,
  Hand,
  Layers,
  LayoutGrid,
  Minus,
  PanelTop,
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
import { Launcher } from '@/home/Launcher'
import {
  addItem,
  changePage,
  fillsItself,
  isOn,
  move,
  movePage,
  moveTo,
  newPage,
  pageIds,
  pageName,
  remove,
  removePage,
  replace,
  setPage
} from '@/home/layout'
import { appPath, type App, type LayoutItem, type LayoutPage as Pages, type Size, type WidgetItem } from '@/home/model'
import { AddPage, PageArrows, PageDots, PageIcon, PageSettings, useSwipe } from '@/home/Pages'
import { Found } from '@/home/Found'
import { GRID, SPANS } from '@/home/grid'
import { changesOf, hideFound, ownPage, presetOf, type Preset } from '@/home/presets'
import { useApps } from '@/home/useApps'
import { useLayout } from '@/home/useLayout'
import { AddonIcon } from '@/addons/AddonIcon'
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
  const layout = useLayout(apps.data)
  // What's being arranged. Nothing is saved until Done, so an admin can say who it's for.
  const [draft, setDraft] = useState<Pages[]>()
  const [isFinding, setIsFinding] = useState(false)
  const [isAddingWidget, setIsAddingWidget] = useState(false)
  // The widget whose settings are open. A new one joins Home when its settings are saved.
  const [setting, setSetting] = useState<{ item: WidgetItem; isNew?: boolean }>()
  const { items } = useBoatData()
  const definitions = useQuery(queries.unitDefinitions).data
  const context = useMemo<Context>(
    () => ({ byPath: new Map(items.map((item) => [item.path, item])), definitions }),
    [items, definitions]
  )
  const { saveForBoat } = layout
  const pages = draft ?? layout.pages
  // The address holds the page that is showing, so it can be bookmarked. Without one it is the first.
  const [params, setParams] = useSearchParams()
  const current = Math.max(0, pageIds(pages).indexOf(params.get('page') ?? ''))
  // Which way the last turn went, so the page comes in from that side.
  const [turned, setTurned] = useState<1 | -1>()
  /** Shows a page of `among`, which is the pages as they are about to be when a change moves them around. */
  const show = (index: number, among = pages) => {
    const to = Math.max(0, Math.min(index, among.length - 1))
    if (among === pages && to === current) return
    setTurned(to < current ? -1 : 1)
    // Turning pages isn't going somewhere new, so Back still leaves Home. Whatever else the address holds stays.
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        if (to === 0) next.delete('page')
        else next.set('page', pageIds(among)[to]!)
        return next
      },
      { replace: true }
    )
    // A page starts at its top, wherever the last one was scrolled to.
    box.current?.closest('main')?.scrollTo({ top: 0 })
  }
  const [naming, setNaming] = useState(false)
  const [isAddingPage, setIsAddingPage] = useState(false)
  const [removing, setRemoving] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useSwipe(box, (by) => show(current + by), !!draft)
  // The keys are listened for once, and turn from whichever page is showing when one is pressed.
  const turn = useRef<(by: 1 | -1) => void>(() => {})
  useEffect(() => {
    turn.current = (by) => show(current + by)
  })
  // Compared with what editing started from. What's saved can change underneath, from another device.
  const [from, setFrom] = useState<Pages[]>()
  const isChanged = !!draft && draft !== from
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setIsFinding(true)
      }
      // Escape also closes menus and the launcher, so it only leaves editing when there is nothing to lose. With a
      // widget's settings open it is for them, and leaving editing underneath would save the widget without Done.
      const hasSheet = !!setting || isAddingWidget || isAddingPage || naming || removing
      if (event.key === 'Escape' && !isChanged && !hasSheet) setDraft(undefined)
      // The arrow keys turn pages, unless something that uses them itself has the keyboard.
      const isTurn = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
      const isBusy = isFinding || isAddingWidget || !!setting || naming || removing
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
  }, [isChanged, setting, isAddingWidget, isAddingPage, isFinding, naming, removing])
  // Editing what hasn't loaded would save an empty layout over the real one.
  const isReady = !!apps.data && !layout.isPending && !layout.error && !layout.isUnsure
  const edit = () => {
    if (!isReady) return
    // Every page gets an id to be known by, so one keeps its address when the pages are moved around. Giving them
    // isn't a change by itself.
    const ids = pageIds(layout.pages)
    const identified = layout.pages.map((page, index) => (page.id === ids[index] ? page : { ...page, id: ids[index] }))
    setFrom(identified)
    setDraft(identified)
  }
  const addPage = (preset?: Preset) => {
    setIsAddingPage(false)
    if (!draft) return
    // A ready-made page starts with its own name and icon, which can be changed as any page's can.
    const more = preset && { preset: preset.preset, name: preset.name, icon: preset.icon }
    const next = [...draft, newPage(draft, more)]
    setDraft(next)
    show(next.length - 1, next)
  }
  const shiftPage = (by: 1 | -1) => {
    if (!draft) return
    const next = movePage(draft, current, current + by)
    setDraft(next)
    show(current + by, next)
  }
  const dropPage = () => {
    if (!draft) return
    const next = removePage(draft, current)
    setDraft(next)
    show(Math.min(current, next.length - 1), next)
  }
  const saveForMe = () => {
    if (isChanged) layout.setPages(draft)
    setDraft(undefined)
  }
  const saveForEveryone = () => {
    if (!draft || !saveForBoat) return
    saveForBoat(draft).then(
      () => {
        // An arrangement of my own would hide the one I just gave everyone.
        if (layout.isArranged) layout.reset()
        setDraft(undefined)
        toast.success('Everyone starts from this layout now')
      },
      (error: Error) => toast.error('Couldn’t save it for everyone', { description: error.message })
    )
  }
  const page = pages[current]
  const name = pageName(page, current)
  // A ready-made page, which shows what it finds on the boat in place of what someone put there.
  const preset = presetOf(page?.preset)
  const changePreset = (next: Pages) => draft && setDraft(setPage(draft, current, next))
  // True as well for a kind of ready-made page a newer version added, which this one can't fill.
  const fills = fillsItself(page)
  return (
    <div ref={box} className="relative flex min-h-full flex-col">
      {!draft && (
        <PageArrows
          onEarlier={current > 0 ? () => show(current - 1) : undefined}
          onLater={current < pages.length - 1 ? () => show(current + 1) : undefined}
        />
      )}
      <Page
        // The first page is the boat's own. The others are known by their names.
        title={current === 0 ? (boat ?? 'Home') : name}
        heading={
          current === 0 ? (
            <Header />
          ) : (
            <PageHeading page={page} name={name} onRename={draft ? () => setNaming(true) : undefined} />
          )
        }
        isBusy={!!draft}
        actions={
          draft ? (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="raised" size="icon" aria-label="Add" />}>
                  <Plus />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" aria-label="Add to Home">
                  {/* A ready-made page fills itself, so nothing is added to it by hand. */}
                  <DropdownMenuItem disabled={fills} onClick={() => setIsFinding(true)}>
                    <LayoutGrid /> App
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={fills} onClick={() => setIsAddingWidget(true)}>
                    <Gauge /> Widget
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setIsAddingPage(true)}>
                    <PanelTop /> Page
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="raised" size="icon" aria-label="This page" />}>
                  <Layers />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" aria-label={`Page: ${name}`}>
                  <DropdownMenuItem onClick={() => setNaming(true)}>
                    <Pencil /> Name and icon
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={current === 0} onClick={() => shiftPage(-1)}>
                    <ArrowLeft /> Move page earlier
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={current >= pages.length - 1} onClick={() => shiftPage(1)}>
                    <ArrowRight /> Move page later
                  </DropdownMenuItem>
                  {preset && page && changesOf(page).hidden.size > 0 && (
                    <DropdownMenuItem onClick={() => changePreset(hideFound(page))}>
                      <Eye /> Show what’s hidden
                    </DropdownMenuItem>
                  )}
                  {preset && page && (
                    <DropdownMenuItem onClick={() => changePreset(ownPage(preset, items, page))}>
                      <Hand /> Make this my own page
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    disabled={pages.length < 2}
                    // An empty page has nothing to lose, and a ready-made one is found again when it is added again.
                    onClick={() => (page?.items.length && !fills ? setRemoving(true) : dropPage())}
                  >
                    <Trash2 /> Remove page
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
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
            <Button variant="raised" size="icon" aria-label="Find an app" onClick={() => setIsFinding(true)}>
              <Search />
            </Button>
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
            const shown = shownOn(pages, found, current)
            if (!found.length && !shown.length && !draft && pages.length < 2) return <NoApps />
            // Outside editing a change is saved as it is made.
            const change = draft ? setDraft : isReady ? layout.setPages : undefined
            const nothing = pages.length > 1 ? 'Nothing on this page' : 'Nothing on Home'
            return (
              <>
                <div
                  // Made anew for each page, so each comes in from the side it was turned to from.
                  key={pageIds(pages)[current]}
                  className={cn(
                    'motion-reduce:animate-none',
                    turned === 1 && 'animate-page-next',
                    turned === -1 && 'animate-page-previous'
                  )}
                >
                  {preset && page ? (
                    <Found
                      preset={preset}
                      page={page}
                      items={items}
                      context={context}
                      isEditing={!!draft}
                      onChange={changePreset}
                    />
                  ) : fills ? (
                    <Message title="This page needs a newer version">
                      It was added by a newer version of this app, and shows there.
                    </Message>
                  ) : shown.length ? (
                    <Grid
                      shown={shown}
                      pages={pages}
                      on={current}
                      context={context}
                      onSettings={change && ((item) => setSetting({ item }))}
                      isEditing={!!draft}
                      onEdit={isReady ? edit : undefined}
                      onChange={setDraft}
                    />
                  ) : draft ? (
                    <Message title={nothing}>Add puts an app or a widget here.</Message>
                  ) : (
                    <Message title={nothing} action={<Button onClick={() => setIsFinding(true)}>Add apps</Button>}>
                      Every app is still a search away.
                    </Message>
                  )}
                </div>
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
                  open={isAddingWidget}
                  onOpenChange={setIsAddingWidget}
                  onChoose={(type) => {
                    setIsAddingWidget(false)
                    setSetting({ item: newWidget(type), isNew: true })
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
                    setIsAddingWidget(true)
                  }}
                  onSave={(item) => {
                    // Closing as if it had saved would lose what was just set up.
                    if (!change)
                      return void toast.error('Couldn’t save', { description: 'Home can’t be changed right now.' })
                    // Removed on another device while its settings were open, so there is nothing to change.
                    if (!setting?.isNew && !isOn(pages, item.id))
                      return void toast.error('Couldn’t save', { description: 'This widget is no longer on Home.' })
                    change(setting?.isNew ? addItem(pages, item, current) : replace(pages, item))
                    setSetting(undefined)
                  }}
                />
                <AddPage
                  open={isAddingPage}
                  onOpenChange={setIsAddingPage}
                  pages={pages}
                  items={items}
                  onAdd={addPage}
                />
                <PageSettings
                  page={naming ? page : undefined}
                  index={current}
                  onClose={() => setNaming(false)}
                  onSave={(named) => {
                    // Saving the sheet as it was opened isn't a change to Home.
                    if (draft && Object.keys(named).length) setDraft(changePage(draft, current, named))
                    setNaming(false)
                  }}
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
      {/* Above whatever the page scrolls under them, and at the bottom of a page too short to scroll. */}
      <div className="pointer-events-none sticky bottom-3 z-10 mt-auto flex justify-center pt-3">
        <PageDots pages={pages} current={current} onGo={show} onAdd={draft ? () => setIsAddingPage(true) : undefined} />
      </div>
      {background && <Credit photo={background} />}
    </div>
  )
}

/** What a page after the first is headed by: its icon and its name. With `onRename`, touching it changes them. */
function PageHeading({ page, name, onRename }: { page?: Pages; name: string; onRename?: () => void }) {
  const title = (
    <>
      <PageIcon page={page} className="size-7 flex-none text-muted-foreground" />
      {name}
    </>
  )
  return (
    <h1 className="min-w-0 flex-1 px-1 text-[26px] leading-tight font-bold tracking-tight break-words @2xl:text-3xl">
      {onRename ? (
        <button
          type="button"
          title="Change the name and icon"
          onClick={onRename}
          className="-mx-2 flex max-w-full items-center gap-2.5 rounded-lg px-2 py-0.5 text-left outline-none hover:bg-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {title}
          <Pencil aria-hidden className="size-4 flex-none text-muted-foreground" />
        </button>
      ) : (
        <span className="flex items-center gap-2.5">{title}</span>
      )}
    </h1>
  )
}

/** Who took the photo behind Home, which Pexels asks to be shown with it. */
function Credit({ photo }: { photo: NonNullable<ReturnType<typeof useShownBackground>> }) {
  return (
    <p data-credit className="flex items-center justify-end gap-1 px-5 pb-3 text-xs text-foreground/55 md:px-9">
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

/** Something Home shows: an app that is installed, or a widget. */
type Shown = { item: LayoutItem; app: App } | { item: WidgetItem; app?: undefined }

/** What one page shows. An app that was uninstalled keeps its place for when it comes back. */
const shownOn = (pages: Pages[], apps: App[], on: number): Shown[] => {
  const appOf = new Map(apps.map((app) => [app.id, app]))
  return (pages[on]?.items ?? []).flatMap((item): Shown[] => {
    if (item.type === 'widget') return [{ item }]
    const app = item.type === 'app' && appOf.get(item.id)
    return app ? [{ item, app }] : []
  })
}

function Tile({ app }: { app: App }) {
  return (
    <>
      <span className="rounded-[14px] shadow-sm transition group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">
        <AddonIcon addon={app} size={64} />
      </span>
      <span className="line-clamp-2 w-full px-1 text-center text-[13px] leading-tight font-medium break-words">
        {app.name}
      </span>
    </>
  )
}

interface GridProps {
  shown: Shown[]
  pages: Pages[]
  /** The page being shown. */
  on: number
  context: Context
  /** Opens a widget's settings. Missing while Home can't be changed. */
  onSettings?: (item: WidgetItem) => void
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
function Grid({ shown, pages, on, context, isEditing, onEdit, onChange, onSettings }: GridProps) {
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
  // A ready-made page fills itself, so it isn't one of them.
  const others = pages.flatMap((page, index) =>
    index === on || fillsItself(page) ? [] : [{ index, name: pageName(page, index) }]
  )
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
        <ul className={GRID}>
          {shown.map((one, index) => (
            <GridTile
              key={one.item.id}
              shown={one}
              context={context}
              isEditing={isEditing}
              isFixed={!isEditing && !onEdit}
              onEarlier={index > 0 ? () => swap(one, shown[index - 1]) : undefined}
              onLater={index < shown.length - 1 ? () => swap(one, shown[index + 1]) : undefined}
              onRemove={() => onChange(remove(pages, one.item.id))}
              onSettings={onSettings}
              onResize={(item, size) => onChange(replace(pages, { ...item, size }))}
              others={others}
              onCarry={(to) => onChange(moveTo(pages, one.item.id, to))}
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
  onResize: (item: WidgetItem, size: Size) => void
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
  onResize,
  others,
  onCarry
}: GridTileProps) {
  const [isOpen, setIsOpen] = useState(false)
  // A menu left open when editing ends would open by itself the next time.
  if (!isEditing && isOpen) setIsOpen(false)
  const link = useRef<HTMLAnchorElement>(null)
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
        <DropdownMenuContent align="center" anchor={link} finalFocus={link} aria-label={`Arrange ${name}`}>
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

function NoApps() {
  const isAdmin = useIsAdmin()
  return (
    <Message title="No apps yet" action={isAdmin && <ButtonLink to="/addons/add">Add an add-on</ButtonLink>}>
      {isAdmin
        ? 'Chart plotters, instrument screens and other apps you install show up here.'
        : 'Apps an admin installs on this boat show up here.'}
    </Message>
  )
}
