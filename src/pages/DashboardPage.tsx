import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type CSSProperties } from 'react'
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import { ArrowLeft, ArrowRight, CircleMinus, Minus, Pencil, Plus, RotateCcw, Search, User, Users } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Loaded, Loading, Message } from '@/components/Message'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Launcher } from '@/dashboard/Launcher'
import { move, remove } from '@/dashboard/layout'
import { appPath, type App, type DashboardPage as Pages } from '@/dashboard/model'
import { useApps } from '@/dashboard/useApps'
import { useLayout } from '@/dashboard/useLayout'
import { ExtensionIcon } from '@/extensions/ExtensionIcon'
import { useIsAdmin } from '@/server/queries'

const GRID =
  'grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-2 gap-y-6 pt-2 @2xl:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] @2xl:gap-y-8'
const TILE =
  'flex h-full w-full flex-col items-center gap-2 rounded-xl px-1 pt-3 pb-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

export function DashboardPage() {
  const apps = useApps()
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
  // Editing what hasn't loaded would save an empty Dashboard over the real one.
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
        toast.success('Everyone starts from this Dashboard now')
      },
      (error: Error) => toast.error('Couldn’t save it for everyone', { description: error.message })
    )
  }
  return (
    <Page
      title="Dashboard"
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
                <DropdownMenuContent align="end" aria-label="Save this Dashboard">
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
            <Pencil /> Edit the Dashboard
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
              <Message title="Couldn’t load your Dashboard" action={<Button onClick={layout.retry}>Try again</Button>}>
                {layout.error.message}
              </Message>
            )
          if (!found.length) return <NoApps />
          const shown = appsOn(pages, found)
          return (
            <>
              {draft ? (
                <Arrange apps={shown} pages={draft} onChange={setDraft} />
              ) : shown.length ? (
                <Apps apps={shown} onLongPress={edit} />
              ) : (
                <Message
                  title="Nothing on the Dashboard"
                  action={<Button onClick={() => setIsFinding(true)}>Add apps</Button>}
                >
                  Every app is still a search away.
                </Message>
              )}
              <LeaveGuard when={isChanged}>Your changes to the Dashboard will be lost.</LeaveGuard>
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
        <ExtensionIcon extension={app} size={64} />
      </span>
      <span className="line-clamp-2 w-full px-1 text-center text-[13px] leading-tight font-medium break-words">
        {app.name}
      </span>
    </>
  )
}

const LONG_PRESS_MS = 500
const SLIP_PX = 8

function Apps({ apps, onLongPress }: { apps: App[]; onLongPress: () => void }) {
  const press = useLongPress(onLongPress)
  return (
    <ul className={GRID}>
      {apps.map((app) => (
        <li key={app.id} className="min-w-0">
          <Link to={appPath(app.id)} className={cn('group [-webkit-touch-callout:none]', TILE)} {...press}>
            <Tile app={app} />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Holding a finger still on something, as on a phone's home screen. The touch that did it doesn't also open the app. */
function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const start = useRef({ x: 0, y: 0, isTouch: false, fired: false })
  const cancel = () => clearTimeout(timer.current)
  useEffect(() => cancel, [])
  return {
    onPointerDown: ({ clientX: x, clientY: y, button, pointerType }: PointerEvent) => {
      if (button !== 0) return
      start.current = { x, y, isTouch: pointerType === 'touch', fired: false }
      cancel()
      timer.current = setTimeout(() => {
        start.current.fired = true
        onLongPress()
      }, LONG_PRESS_MS)
    },
    onPointerMove: ({ clientX, clientY }: PointerEvent) => {
      if (Math.hypot(clientX - start.current.x, clientY - start.current.y) > SLIP_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onClick: (event: MouseEvent) => {
      if (start.current.fired) event.preventDefault()
      start.current.fired = false
    },
    // A held finger also asks the browser for its own menu for the link.
    onContextMenu: (event: MouseEvent) => {
      if (start.current.isTouch) event.preventDefault()
    }
  }
}

interface ArrangeProps {
  apps: App[]
  pages: Pages[]
  onChange: (pages: Pages[]) => void
}

/** The Dashboard while it's being edited: drag an app, or touch it for the same moves without dragging. */
function Arrange({ apps, pages, onChange }: ArrangeProps) {
  // A press has to travel or stay a moment before it drags, so a touch still opens the menu and a swipe still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } })
  )
  const items = pages[0]?.items ?? []
  const at = (id: unknown) => items.findIndex((item) => item.id === id)
  const swap = (app: App, neighbor?: App) => neighbor && onChange(move(pages, at(app.id), at(neighbor.id)))
  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id) onChange(move(pages, at(active.id), at(over.id)))
        }}
      >
        <SortableContext items={apps.map((app) => app.id)} strategy={rectSortingStrategy}>
          <ul className={GRID}>
            {apps.map((app, index) => (
              <ArrangeTile
                key={app.id}
                app={app}
                onEarlier={index > 0 ? () => swap(app, apps[index - 1]) : undefined}
                onLater={index < apps.length - 1 ? () => swap(app, apps[index + 1]) : undefined}
                onRemove={() => onChange(remove(pages, app.id))}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {!apps.length && <Message title="Nothing on the Dashboard">Add puts an app back.</Message>}
    </>
  )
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

interface ArrangeTileProps {
  app: App
  onEarlier?: () => void
  onLater?: () => void
  onRemove: () => void
}

function ArrangeTile({ app, onEarlier, onLater, onRemove }: ArrangeTileProps) {
  const [isOpen, setIsOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: app.id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('flex min-w-0', isDragging && 'relative z-10')}
    >
      <div
        style={wiggle(app.id)}
        className={cn(
          'relative flex w-full motion-reduce:animate-none',
          isDragging || isOpen ? 'animate-none' : 'animate-wiggle'
        )}
      >
        {/* Not the menu's own trigger, which opens on the press that starts a drag. A drag ends without a click. */}
        <button
          ref={button}
          type="button"
          aria-label={`Arrange ${app.name}`}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          {...listeners}
          onClick={() => setIsOpen(true)}
          className={cn(
            'cursor-grab touch-manipulation transition-transform select-none [-webkit-touch-callout:none] motion-reduce:transition-none',
            TILE,
            isDragging && 'scale-110 cursor-grabbing'
          )}
        >
          <Tile app={app} />
        </button>
        {!isDragging && (
          <button
            type="button"
            aria-label={`Remove ${app.name}`}
            onClick={onRemove}
            className="absolute top-0.5 left-1/2 -ml-[42px] flex size-7 items-center justify-center rounded-full bg-muted text-foreground shadow-sm ring-1 ring-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Minus className="size-4" strokeWidth={3} />
          </button>
        )}
      </div>
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent align="center" anchor={button} finalFocus={button} aria-label={`Arrange ${app.name}`}>
          <DropdownMenuItem disabled={!onEarlier} onClick={onEarlier}>
            <ArrowLeft /> Move earlier
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onLater} onClick={onLater}>
            <ArrowRight /> Move later
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRemove}>
            <CircleMinus /> Remove from the Dashboard
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

function NoApps() {
  const isAdmin = useIsAdmin()
  return (
    <Message title="No apps yet" action={isAdmin && <ButtonLink to="/extensions/add">Add an extension</ButtonLink>}>
      {isAdmin
        ? 'Chart plotters, instrument screens and other apps you install show up here.'
        : 'Apps an admin installs on this boat show up here.'}
    </Message>
  )
}
