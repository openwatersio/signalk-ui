import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import {
  ArrowLeft,
  ArrowRight,
  CircleMinus,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  User,
  Users
} from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Loaded, Loading, Message } from '@/components/Message'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { nextPhoto, useShownBackground } from '@/home/backgrounds'
import { Header, useBoatName } from '@/home/Header'
import { Launcher } from '@/home/Launcher'
import { move, remove } from '@/home/layout'
import { appPath, type App, type LayoutPage as Pages } from '@/home/model'
import { useApps } from '@/home/useApps'
import { useLayout } from '@/home/useLayout'
import { AddonIcon } from '@/addons/AddonIcon'
import { useIsAdmin } from '@/server/queries'

const GRID =
  'grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-2 gap-y-6 pt-2 @2xl:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] @2xl:gap-y-8'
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
  const { saveForBoat } = layout
  const pages = draft ?? layout.pages
  // Compared with what editing started from. What's saved can change underneath, from another device.
  const [from, setFrom] = useState<Pages[]>()
  const isChanged = !!draft && draft !== from
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setIsFinding(true)
      }
      // Escape also closes menus and the launcher, so it only leaves editing when there is nothing to lose.
      if (event.key === 'Escape' && !isChanged) setDraft(undefined)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [isChanged])
  // Editing what hasn't loaded would save an empty layout over the real one.
  const isReady = !!apps.data && !layout.isPending && !layout.error && !layout.isUnsure
  const edit = () => {
    if (!isReady) return
    setFrom(layout.pages)
    setDraft(layout.pages)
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
  return (
    <div className="flex min-h-full flex-col">
      <Page
        title={boat ?? 'Home'}
        heading={<Header />}
        isBusy={!!draft}
        actions={
          draft ? (
            <>
              <Button variant="raised" size="icon" aria-label="Add apps" onClick={() => setIsFinding(true)}>
                <Plus />
              </Button>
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
            if (!found.length) return <NoApps />
            const shown = appsOn(pages, found)
            return (
              <>
                {shown.length ? (
                  <Grid
                    apps={shown}
                    pages={pages}
                    isEditing={!!draft}
                    onEdit={isReady ? edit : undefined}
                    onChange={setDraft}
                  />
                ) : draft ? (
                  <Message title="Nothing on Home">Add puts an app back.</Message>
                ) : (
                  <Message
                    title="Nothing on Home"
                    action={<Button onClick={() => setIsFinding(true)}>Add apps</Button>}
                  >
                    Every app is still a search away.
                  </Message>
                )}
                <LeaveGuard when={isChanged}>Your changes to Home will be lost.</LeaveGuard>
                <Launcher
                  open={isFinding}
                  onOpenChange={setIsFinding}
                  apps={found}
                  pages={pages}
                  lastUsed={layout.lastUsed}
                  onChange={draft ? setDraft : isReady ? layout.setPages : undefined}
                />
              </>
            )
          }}
        </Loaded>
      </Page>
      {background && <Credit photo={background} />}
    </div>
  )
}

/** Who took the photo behind Home, which Pexels asks to be shown with it. */
function Credit({ photo }: { photo: NonNullable<ReturnType<typeof useShownBackground>> }) {
  return (
    <p data-credit className="mt-auto flex items-center justify-end gap-1 px-5 pb-3 text-xs text-foreground/55 md:px-9">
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

/** The first page's apps that are installed. One that was uninstalled keeps its place for when it comes back. */
const appsOn = (pages: Pages[], apps: App[]) => {
  const appOf = new Map(apps.map((app) => [app.id, app]))
  return (pages[0]?.items ?? []).flatMap((item) => (item.type === 'app' ? (appOf.get(item.id) ?? []) : []))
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
  apps: App[]
  pages: Pages[]
  isEditing: boolean
  /** Starts editing, when a held app is picked up. Missing while Home can't be changed. */
  onEdit?: () => void
  onChange: (pages: Pages[]) => void
}

// As long as a phone's home screen asks for, and just short of the browser's own menu for a held link.
const HOLD_MS = 400
const SLIP_PX = 8

/**
 * The apps on Home. Touching one opens it, and holding one picks it up and starts editing, in the same press.
 * While editing, an app drags at once, and touching it offers the same moves without dragging.
 */
function Grid({ apps, pages, isEditing, onEdit, onChange }: GridProps) {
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
  const items = pages[0]?.items ?? []
  const at = (id: unknown) => items.findIndex((item) => item.id === id)
  const swap = (app: App, neighbor?: App) => neighbor && onChange(move(pages, at(app.id), at(neighbor.id)))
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
        if (over && active.id !== over.id) onChange(move(pages, at(active.id), at(over.id)))
      }}
    >
      <SortableContext items={apps.map((app) => app.id)} strategy={rectSortingStrategy}>
        <ul className={GRID}>
          {apps.map((app, index) => (
            <GridTile
              key={app.id}
              app={app}
              isEditing={isEditing}
              isFixed={!isEditing && !onEdit}
              onEarlier={index > 0 ? () => swap(app, apps[index - 1]) : undefined}
              onLater={index < apps.length - 1 ? () => swap(app, apps[index + 1]) : undefined}
              onRemove={() => onChange(remove(pages, app.id))}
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

/** Each app's own speed and starting point, so the grid doesn't sway as one. The same every time for the same app. */
function wiggle(id: string): CSSProperties {
  let seed = 0
  for (const letter of id) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0
  const turn = 110 + (seed % 40)
  const shift = 150 + ((seed >>> 8) % 50)
  return {
    animationDuration: `${turn}ms, ${shift}ms`,
    animationDelay: `-${(seed >>> 4) % turn}ms, -${(seed >>> 12) % shift}ms`,
    animationDirection: seed % 2 ? 'alternate' : 'alternate-reverse'
  }
}

interface GridTileProps {
  app: App
  isEditing: boolean
  /** Can't be picked up. */
  isFixed: boolean
  onEarlier?: () => void
  onLater?: () => void
  onRemove: () => void
}

function GridTile({ app, isEditing, isFixed, onEarlier, onLater, onRemove }: GridTileProps) {
  const [isOpen, setIsOpen] = useState(false)
  // A menu left open when editing ends would open by itself the next time.
  if (!isEditing && isOpen) setIsOpen(false)
  const link = useRef<HTMLAnchorElement>(null)
  const isTouch = useRef(false)
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: app.id, disabled: isFixed })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('flex min-w-0', isDragging && 'relative z-10')}
    >
      <div
        style={isEditing ? wiggle(app.id) : undefined}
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
          to={appPath(app.id)}
          // The browser's own drag of a link or its picture would take the press.
          draggable={false}
          {...(isEditing && {
            role: 'button',
            'aria-label': `Arrange ${app.name}`,
            'aria-haspopup': 'menu',
            'aria-expanded': isOpen
          })}
          {...listeners}
          onPointerDown={(event) => (isTouch.current = event.pointerType === 'touch')}
          onClick={(event) => {
            if (!isEditing) return
            event.preventDefault()
            setIsOpen(true)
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
            TILE,
            // While editing, a finger moving on an app is a drag, not a scroll.
            // The icon answers a pointer only where a touch opens the app.
            isEditing ? 'cursor-grab touch-none' : 'group touch-manipulation',
            isDragging && 'scale-110 cursor-grabbing'
          )}
        >
          <Tile app={app} />
        </Link>
        {isEditing && !isDragging && (
          <button
            type="button"
            aria-label={`Remove ${app.name}`}
            onClick={onRemove}
            className="absolute top-0.5 left-1/2 -ml-[42px] flex size-7 items-center justify-center rounded-full bg-muted text-foreground shadow-sm ring-1 ring-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50 in-data-photo:bg-black/55 in-data-photo:backdrop-blur-md"
          >
            <Minus className="size-4" strokeWidth={3} />
          </button>
        )}
      </div>
      <DropdownMenu open={isEditing && isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent align="center" anchor={link} finalFocus={link} aria-label={`Arrange ${app.name}`}>
          <DropdownMenuItem disabled={!onEarlier} onClick={onEarlier}>
            <ArrowLeft /> Move earlier
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onLater} onClick={onLater}>
            <ArrowRight /> Move later
          </DropdownMenuItem>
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
