import { useEffect, useRef, useState, type RefObject } from 'react'
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import {
  Anchor,
  ArrowLeft,
  ArrowRight,
  BatteryMedium,
  Cloud,
  Cog,
  Compass,
  Droplet,
  Fish,
  Gauge,
  House,
  Lightbulb,
  Map,
  Pencil,
  Plus,
  Sailboat,
  SmilePlus,
  Star,
  Thermometer,
  Wind,
  Wrench,
  type LucideIcon
} from 'lucide-react'
import { Sheet } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Item } from '@/data/model'
import { pageIds, pageName } from './layout'
import type { LayoutPage } from './model'
import { countFor, PRESETS, type Preset } from './presets'

/** The icons a page can have, by the name saved with it. */
export const PAGE_ICONS: Record<string, LucideIcon> = {
  home: House,
  sailboat: Sailboat,
  wind: Wind,
  compass: Compass,
  map: Map,
  anchor: Anchor,
  gauge: Gauge,
  battery: BatteryMedium,
  droplet: Droplet,
  engine: Cog,
  thermometer: Thermometer,
  cloud: Cloud,
  lightbulb: Lightbulb,
  fish: Fish,
  wrench: Wrench,
  star: Star
}

/** What each icon is called where it is chosen. */
const ICON_NAMES: Record<string, string> = {
  home: 'House',
  sailboat: 'Sailboat',
  wind: 'Wind',
  compass: 'Compass',
  map: 'Map',
  anchor: 'Anchor',
  gauge: 'Gauge',
  battery: 'Battery',
  droplet: 'Drop',
  engine: 'Engine',
  thermometer: 'Thermometer',
  cloud: 'Cloud',
  lightbulb: 'Light',
  fish: 'Fish',
  wrench: 'Wrench',
  star: 'Star'
}

/**
 * The name of the icon saved with a page, if it is one this version has. The first page is Home until it is made
 * something else, so it has a house until it is given another.
 */
const iconOf = (page?: LayoutPage, index?: number) =>
  typeof page?.icon === 'string' && Object.hasOwn(PAGE_ICONS, page.icon) ? page.icon : index === 0 ? 'home' : undefined

/** A page's icon, or nothing for a page without one. `index` is its place among the pages, where it has one. */
export function PageIcon({ page, index, className }: { page?: LayoutPage; index?: number; className?: string }) {
  const Icon = PAGE_ICONS[iconOf(page, index) ?? '']
  return Icon ? <Icon aria-hidden className={className} /> : null
}

interface PageDotsProps {
  pages: LayoutPage[]
  current: number
  onGo: (index: number) => void
  /** Adds a page after the last. Offered only while editing. */
  onAdd?: () => void
  /** While pages are being arranged, arrows at either end move the page that is showing. */
  isArranging?: boolean
  /** Missing where the page can't move that way. */
  onEarlier?: () => void
  onLater?: () => void
}

/** A dot for each page, with the one showing marked. A touch on a dot goes to its page. */
const DOT_BUTTON =
  'flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-35'

export function PageDots({ pages, current, onGo, onAdd, isArranging, onEarlier, onLater }: PageDotsProps) {
  if (pages.length < 2 && !onAdd) return null
  return (
    <nav
      aria-label="Pages"
      data-glass
      className="pointer-events-auto flex items-center gap-0.5 rounded-full bg-card px-1.5 shadow-card in-data-photo:bg-black/35"
    >
      {isArranging && (
        <button
          type="button"
          aria-label="Move page earlier"
          title="Move page earlier"
          disabled={!onEarlier}
          onClick={onEarlier}
          className={DOT_BUTTON}
        >
          <ArrowLeft className="size-4" strokeWidth={2.5} />
        </button>
      )}
      {pages.map((page, index) => (
        <button
          // A page's place is the one thing every page has, and the dots are in that order.
          key={index}
          type="button"
          aria-label={pageName(page, index)}
          aria-current={index === current ? 'page' : undefined}
          onClick={() => onGo(index)}
          className="group flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="size-2 rounded-full bg-foreground/30 transition-[background-color,scale] group-hover:bg-foreground/60 group-aria-[current]:scale-125 group-aria-[current]:bg-foreground motion-reduce:transition-none" />
        </button>
      ))}
      {isArranging && (
        <button
          type="button"
          aria-label="Move page later"
          title="Move page later"
          disabled={!onLater}
          onClick={onLater}
          className={DOT_BUTTON}
        >
          <ArrowRight className="size-4" strokeWidth={2.5} />
        </button>
      )}
      {onAdd && (
        <button type="button" aria-label="Add page" title="Add page" onClick={onAdd} className={DOT_BUTTON}>
          <Plus className="size-4" strokeWidth={2.5} />
        </button>
      )}
    </nav>
  )
}

// Wide enough for a tab to each page beside the page's buttons. Narrower than this, a dot stands for each page.
const WIDE_PX = 700

/** Whether `box` has room for tabs. It is the room Home has that counts, which a menu beside it takes from. */
export function useIsWide(box: RefObject<HTMLElement | null>) {
  const [isWide, setIsWide] = useState(() => typeof innerWidth === 'number' && innerWidth >= WIDE_PX)
  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setIsWide(entry!.contentRect.width >= WIDE_PX))
    observer.observe(element)
    return () => observer.disconnect()
  }, [box])
  return isWide
}

interface PageTabsProps {
  pages: LayoutPage[]
  current: number
  onGo: (index: number) => void
  /** Adds a page after the last. Offered only while editing. */
  onAdd?: () => void
  /** Given while editing: a tab dragged from one place to another. */
  onMove?: (from: number, to: number) => void
  /** Given while editing: a change to the name or icon of the page that is showing. */
  onChange?: (change: { name?: string; icon?: string }) => void
}

const TAB =
  'flex h-9 flex-none items-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current]:bg-foreground/15 aria-[current]:text-foreground'

const TAB_BUTTON =
  'flex size-9 flex-none items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-35'

/**
 * A tab for each page, with its icon and name, where there is room for them. While Home is edited a tab is dragged to move its
 * page, and the tab of the page that is showing is touched again to change its name and icon.
 */
export function PageTabs({ pages, current, onGo, onAdd, onMove, onChange }: PageTabsProps) {
  // The page being named, so that turning to another page ends it.
  const [naming, setNaming] = useState<number>()
  // A tab that is let go of after a drag is also clicked, which isn't a touch on it.
  const dragged = useRef(false)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  )
  const ids = pageIds(pages)
  if (pages.length < 2 && !onChange) return null
  return (
    <nav
      aria-label="Pages"
      data-glass
      className="flex max-w-full items-center gap-0.5 rounded-full bg-card p-1 shadow-card in-data-photo:bg-black/35"
    >
      {/* A drag fails on a wet screen and can't be done from a keyboard, so the page that is showing also moves by arrow. */}
      {onMove && pages.length > 1 && (
        <button
          type="button"
          aria-label="Move page earlier"
          title="Move page earlier"
          disabled={current === 0}
          onClick={() => onMove(current, current - 1)}
          className={TAB_BUTTON}
        >
          <ArrowLeft className="size-4" strokeWidth={2.5} />
        </button>
      )}
      {/* Only the tabs scroll when the row is too long, so the buttons at either end stay in reach. */}
      <div data-tabs className="flex min-w-0 [scrollbar-width:none] items-center gap-0.5 overflow-x-auto rounded-full">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={() => (dragged.current = true)}
          onDragCancel={() => (dragged.current = false)}
          onDragEnd={({ active, over }) => {
            setTimeout(() => (dragged.current = false))
            const [from, to] = [ids.indexOf(String(active.id)), over ? ids.indexOf(String(over.id)) : -1]
            if (from >= 0 && to >= 0 && from !== to) onMove?.(from, to)
          }}
        >
          <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
            {pages.map((page, index) => (
              <PageTab
                key={ids[index]}
                id={ids[index]!}
                page={page}
                index={index}
                isCurrent={index === current}
                isNaming={!!onChange && naming === index && index === current}
                canMove={!!onMove}
                onChange={onChange}
                onDone={() => setNaming(undefined)}
                onTouch={() => {
                  if (dragged.current) return
                  if (onChange && index === current) return setNaming(index)
                  // Leaving a page ends its naming, so coming back to it shows its tab and not the field.
                  setNaming(undefined)
                  onGo(index)
                }}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
      {onMove && pages.length > 1 && (
        <button
          type="button"
          aria-label="Move page later"
          title="Move page later"
          disabled={current === pages.length - 1}
          onClick={() => onMove(current, current + 1)}
          className={TAB_BUTTON}
        >
          <ArrowRight className="size-4" strokeWidth={2.5} />
        </button>
      )}
      {onAdd && (
        <button type="button" aria-label="Add page" title="Add page" onClick={onAdd} className={TAB_BUTTON}>
          <Plus className="size-4" strokeWidth={2.5} />
        </button>
      )}
    </nav>
  )
}

interface PageTabProps {
  id: string
  page: LayoutPage
  index: number
  isCurrent: boolean
  isNaming: boolean
  canMove: boolean
  onChange?: (change: { name?: string; icon?: string }) => void
  onDone: () => void
  onTouch: () => void
}

function PageTab({ id, page, index, isCurrent, isNaming, canMove, onChange, onDone, onTouch }: PageTabProps) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !canMove || isNaming
  })
  const tab = useRef<HTMLElement | null>(null)
  // The tab of the page that is showing is kept in sight in a row too long to show whole. Only the row is scrolled:
  // scrollIntoView would also move the page under it, and lose the place someone came back to.
  useEffect(() => {
    const element = tab.current
    const row = element?.closest<HTMLElement>('[data-tabs]')
    if (!isCurrent || !element || !row) return
    const [inner, outer] = [element.getBoundingClientRect(), row.getBoundingClientRect()]
    if (inner.left < outer.left) row.scrollLeft -= outer.left - inner.left
    else if (inner.right > outer.right) row.scrollLeft += inner.right - outer.right
  }, [isCurrent])
  const place = (element: HTMLElement | null) => {
    tab.current = element
    setNodeRef(element)
  }
  // A tab moves along its row and never out of it.
  const style = { transform: CSS.Translate.toString(transform && { ...transform, y: 0 }), transition }
  if (isNaming && onChange)
    return (
      <div ref={place} style={style} className="flex-none">
        <PageField page={page} index={index} onChange={onChange} onDone={onDone} isSmall />
      </div>
    )
  return (
    <button
      ref={place}
      style={style}
      type="button"
      aria-current={isCurrent ? 'page' : undefined}
      title={onChange && isCurrent ? 'Change the name and icon' : undefined}
      onClick={onTouch}
      className={cn(TAB, isDragging && 'z-10 opacity-80', canMove && 'touch-manipulation')}
      {...listeners}
    >
      <PageIcon page={page} index={index} className="-ml-0.5 size-4 flex-none opacity-80" />
      {pageName(page, index)}
      {onChange && isCurrent && <Pencil aria-hidden className="size-3.5 opacity-60" />}
    </button>
  )
}

// Far enough to be meant, and much more sideways than down, so scrolling a page never turns it.
const SWIPE_PX = 56
const SIDEWAYS = 1.8
// A swipe from the very edge of a phone belongs to the browser, which goes back and forward with it.
const EDGE_PX = 24
// How far two fingers travel across a trackpad before the page turns, and how long the scroll must be still before
// the next one counts. A trackpad keeps scrolling after the fingers lift, and that coasting is still the same turn.
const SCROLL_PX = 48
const SCROLL_REST_MS = 140

/** Whether something between `from` and `box` scrolls sideways itself, and so is what a sideways scroll is for. */
function scrollsAcross(from: EventTarget | null, box: HTMLElement) {
  for (let each = from instanceof Element ? from : null; each && each !== box; each = each.parentElement) {
    if (each.scrollWidth > each.clientWidth && /auto|scroll/.test(getComputedStyle(each).overflowX)) return true
  }
  return false
}

/**
 * Turns the page when a finger swipes sideways across `box`, or a trackpad or wheel scrolls sideways over it. `turn`
 * gets 1 for the next page and -1 for the one before. With `isOff`, a swipe is left alone, as while editing, when a
 * moving finger is carrying something. A sideways scroll carries nothing, so it turns the page then too. With
 * `isAlone` there is no page to turn to, and a sideways scroll is left to the browser, which goes back with it.
 */
export function useSwipe(
  box: RefObject<HTMLElement | null>,
  turn: (by: 1 | -1) => void,
  isOff: boolean,
  isAlone: boolean
) {
  const latest = useRef({ turn, isOff, isAlone })
  useEffect(() => {
    latest.current = { turn, isOff, isAlone }
  })
  useEffect(() => {
    const element = box.current
    if (!element) return
    let start: { x: number; y: number; id: number } | undefined
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      // A second finger makes it a pinch, which isn't a swipe.
      if (!touch || event.touches.length > 1) return void (start = undefined)
      const fromEdge = Math.min(touch.clientX, innerWidth - touch.clientX)
      const isElsewhere = fromEdge < EDGE_PX || scrollsAcross(event.target, element)
      start = isElsewhere ? undefined : { x: touch.clientX, y: touch.clientY, id: touch.identifier }
    }
    const onEnd = (event: TouchEvent) => {
      const touch = [...event.changedTouches].find((each) => each.identifier === start?.id)
      const began = start
      start = undefined
      // Editing can begin in the middle of a touch, when a held app is picked up.
      if (!touch || !began || latest.current.isOff) return
      const across = touch.clientX - began.x
      const down = touch.clientY - began.y
      if (Math.abs(across) < SWIPE_PX || Math.abs(across) < Math.abs(down) * SIDEWAYS) return
      latest.current.turn(across < 0 ? 1 : -1)
    }
    const onCancel = () => (start = undefined)
    let across = 0
    let isTurned = false
    let rest: ReturnType<typeof setTimeout> | undefined
    const onWheel = (event: WheelEvent) => {
      // With the control key it is a pinch, which zooms.
      if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
      if (latest.current.isAlone || scrollsAcross(event.target, element)) return
      // Kept from the browser, which goes back and forward in history with it.
      event.preventDefault()
      clearTimeout(rest)
      rest = setTimeout(() => {
        across = 0
        isTurned = false
      }, SCROLL_REST_MS)
      if (isTurned) return
      across += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaX : event.deltaX * SCROLL_PX
      if (Math.abs(across) < SCROLL_PX) return
      isTurned = true
      latest.current.turn(across > 0 ? 1 : -1)
    }
    // Not passive, so the scroll can be kept from the browser.
    element.addEventListener('wheel', onWheel, { passive: false })
    element.addEventListener('touchstart', onStart, { passive: true })
    element.addEventListener('touchend', onEnd, { passive: true })
    element.addEventListener('touchcancel', onCancel, { passive: true })
    return () => {
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchend', onEnd)
      element.removeEventListener('touchcancel', onCancel)
      element.removeEventListener('wheel', onWheel)
      clearTimeout(rest)
    }
  }, [box])
}

interface PageFieldProps {
  page: LayoutPage
  index: number
  /** Only what was changed, so a name or icon this version can't show stays as it was saved. */
  onChange: (change: { name?: string; icon?: string }) => void
  /** Sized to sit in a row of tabs, and ready to type in as soon as it shows. */
  isSmall?: boolean
  /** Called when Enter or Escape says the name is finished. */
  onDone?: () => void
}

/**
 * A page's icon and name as a field, which is what its heading becomes while Home is edited. The icon opens the
 * icons to choose from, and the name is typed where it stands.
 */
export function PageField({ page, index, onChange, isSmall, onDone }: PageFieldProps) {
  // What is typed is kept as typed. The page's saved name is trimmed, and would take a space away as it is typed.
  const [name, setName] = useState(typeof page.name === 'string' ? page.name : '')
  const [isChoosing, setIsChoosing] = useState(false)
  const icon = iconOf(page, index)
  return (
    <div
      data-glass
      // Drawn around the heading where it stands, so starting to edit moves nothing: the icon and the name stay put.
      className={cn(
        'flex items-center bg-card font-[inherit] focus-within:ring-3 focus-within:ring-ring/50',
        isSmall
          ? 'h-9 gap-0.5 rounded-full pr-3 pl-1 text-sm'
          : '-my-1.5 -ml-2 h-12 w-full max-w-md gap-1 rounded-xl pr-3 pl-1.5 shadow-card'
      )}
    >
      <Popover open={isChoosing} onOpenChange={setIsChoosing}>
        <PopoverTrigger
          aria-label={icon ? `Icon: ${ICON_NAMES[icon]}` : 'Choose an icon'}
          className={cn(
            'flex flex-none items-center justify-center text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
            isSmall ? 'size-7 rounded-full' : 'size-10 rounded-lg'
          )}
        >
          {icon ? (
            <PageIcon page={page} index={index} className={isSmall ? 'size-4' : 'size-7'} />
          ) : (
            <SmilePlus className={cn('opacity-70', isSmall ? 'size-4' : 'size-7')} />
          )}
        </PopoverTrigger>
        <PopoverContent align="start" aria-label="Icon" className="w-80 p-3">
          <div className="grid grid-cols-6 gap-1.5">
            {Object.entries(PAGE_ICONS).map(([key, Icon]) => (
              <button
                key={key}
                type="button"
                aria-label={ICON_NAMES[key]}
                aria-pressed={icon === key}
                // Touching the chosen one again leaves the page without an icon.
                onClick={() => {
                  onChange({ icon: icon === key ? undefined : key })
                  setIsChoosing(false)
                }}
                className="flex aspect-square items-center justify-center rounded-lg bg-muted text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              >
                <Icon className="size-5" />
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <input
        aria-label="Page name"
        value={name}
        placeholder={pageName(undefined, index)}
        maxLength={40}
        autoComplete="off"
        enterKeyHint="done"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- Asked for by touching the tab, so typing is what comes next.
        autoFocus={isSmall}
        // As wide as the name, so the row of tabs doesn't jump as one becomes a field.
        size={isSmall ? Math.max(name.length, 6) : undefined}
        className={cn(
          'h-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground',
          isSmall ? 'font-semibold' : 'flex-1 font-bold tracking-tight'
        )}
        onChange={(event) => {
          setName(event.target.value)
          onChange({ name: event.target.value })
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return
          // Escape ends the naming, and goes no further to end the editing of Home with it.
          if (onDone) event.stopPropagation()
          event.currentTarget.blur()
          onDone?.()
        }}
      />
    </div>
  )
}

interface AddPageProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pages: LayoutPage[]
  items: readonly Item[]
  /** Adds an empty page, or a ready-made one. */
  onAdd: (preset?: Preset) => void
}

/**
 * The pages there are to add: an empty one to arrange by hand, and the ready-made ones that would have something to
 * show on this boat and aren't on Home already.
 */
export function AddPage({ open, onOpenChange, pages, items, onAdd }: AddPageProps) {
  const has = new Set(pages.map((page) => page.preset))
  const offered = PRESETS.map((preset) => ({ preset, count: countFor(preset, items) })).filter(
    ({ preset, count }) => count > 0 && !has.has(preset.preset)
  )
  const row =
    'flex w-full items-center gap-4 px-5 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset'
  return (
    <Sheet label="Add a page" open={open} onOpenChange={onOpenChange}>
      <div className="flex flex-none items-center justify-between gap-2 p-3 pl-5">
        <h2 className="text-base font-semibold">Add a page</h2>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
      </div>
      <ul className="min-h-0 flex-1 divide-y overflow-y-auto border-t pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <li>
          <button type="button" onClick={() => onAdd()} className={row}>
            <Plus className="size-6 flex-none text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium">Empty page</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">Apps and widgets you arrange yourself.</span>
            </span>
          </button>
        </li>
        {offered.map(({ preset, count }) => (
          <li key={preset.preset}>
            <button type="button" onClick={() => onAdd(preset)} className={row}>
              <PageIcon page={{ icon: preset.icon, items: [] }} className="size-6 flex-none text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium">{preset.name}</span>
                <span className="mt-0.5 block text-sm text-pretty text-muted-foreground">{preset.description}</span>
              </span>
              <span className="flex-none text-sm text-muted-foreground tabular-nums">{count} found</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
