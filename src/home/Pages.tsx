import { useEffect, useRef, useState, type RefObject } from 'react'
import { cn } from 'cn'
import {
  Anchor,
  BatteryMedium,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Cog,
  Compass,
  Droplet,
  Fish,
  Gauge,
  House,
  Lightbulb,
  Map,
  Plus,
  Sailboat,
  Star,
  Thermometer,
  Wind,
  Wrench,
  type LucideIcon
} from 'lucide-react'
import { Card } from '@/components/Card'
import { BARE, Line } from '@/components/Line'
import { Sheet } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Item } from '@/data/model'
import { pageName } from './layout'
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

/** The name of the icon saved with a page, if it is one this version has. */
const iconOf = (page?: LayoutPage) =>
  typeof page?.icon === 'string' && Object.hasOwn(PAGE_ICONS, page.icon) ? page.icon : undefined

/** A page's icon, or nothing for a page without one. */
export function PageIcon({ page, className }: { page?: LayoutPage; className?: string }) {
  const Icon = PAGE_ICONS[iconOf(page) ?? '']
  return Icon ? <Icon aria-hidden className={className} /> : null
}

interface PageDotsProps {
  pages: LayoutPage[]
  current: number
  onGo: (index: number) => void
  /** Adds a page after the last. Offered only while editing. */
  onAdd?: () => void
}

/** A dot for each page, with the one showing marked. A touch on a dot goes to its page. */
export function PageDots({ pages, current, onGo, onAdd }: PageDotsProps) {
  if (pages.length < 2 && !onAdd) return null
  return (
    <nav
      aria-label="Pages"
      data-glass
      className="pointer-events-auto flex items-center gap-0.5 rounded-full bg-card px-1.5 shadow-card in-data-photo:bg-black/35"
    >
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
      {onAdd && (
        <button
          type="button"
          aria-label="Add page"
          title="Add page"
          onClick={onAdd}
          className="flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Plus className="size-4" strokeWidth={2.5} />
        </button>
      )}
    </nav>
  )
}

interface PageArrowsProps {
  /** Missing where there is no page that way. */
  onEarlier?: () => void
  onLater?: () => void
}

const ARROW =
  'pointer-events-auto absolute top-0 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-card text-foreground shadow-card outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 in-data-photo:bg-black/35 [@media(hover:hover)]:flex'

/**
 * Arrows at the sides of Home for a mouse, which can't swipe. They stay halfway down the screen as the page scrolls,
 * and are left out where there is only a finger to use.
 */
export function PageArrows({ onEarlier, onLater }: PageArrowsProps) {
  return (
    <div className="pointer-events-none sticky top-1/2 z-10 h-0">
      {onEarlier && (
        <button type="button" data-glass aria-label="Previous page" onClick={onEarlier} className={cn(ARROW, 'left-0')}>
          <ChevronLeft className="size-5" />
        </button>
      )}
      {onLater && (
        <button type="button" data-glass aria-label="Next page" onClick={onLater} className={cn(ARROW, 'right-0')}>
          <ChevronRight className="size-5" />
        </button>
      )}
    </div>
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
 * moving finger is carrying something. A sideways scroll carries nothing, so it turns the page then too.
 */
export function useSwipe(box: RefObject<HTMLElement | null>, turn: (by: 1 | -1) => void, isOff: boolean) {
  const latest = useRef({ turn, isOff })
  useEffect(() => {
    latest.current = { turn, isOff }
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
      start = fromEdge < EDGE_PX ? undefined : { x: touch.clientX, y: touch.clientY, id: touch.identifier }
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
      if (scrollsAcross(event.target, element)) return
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

interface PageSettingsProps {
  /** The page being named, or nothing while this is closed. */
  page?: LayoutPage
  index: number
  /** Only what was changed, so a name or icon this version can't show stays as it was saved. */
  onSave: (change: { name?: string; icon?: string }) => void
  onClose: () => void
}

/** A page's name and icon. */
export function PageSettings({ page, index, onSave, onClose }: PageSettingsProps) {
  return (
    <Sheet label="Page settings" open={!!page} onOpenChange={(open) => !open && onClose()}>
      {/* Made anew for each page it opens on, so it starts from that page's name. */}
      {page && <Form key={index} page={page} index={index} onSave={onSave} onClose={onClose} />}
    </Sheet>
  )
}

function Form({ page, index, onSave, onClose }: PageSettingsProps & { page: LayoutPage }) {
  const was = { name: typeof page.name === 'string' ? page.name : '', icon: iconOf(page) }
  const [name, setName] = useState(was.name)
  const [icon, setIcon] = useState(was.icon)
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        onSave({ ...(name !== was.name && { name }), ...(icon !== was.icon && { icon }) })
      }}
    >
      <div className="flex flex-none items-center justify-between gap-2 border-b p-3">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <h2 className="text-base font-semibold">Page</h2>
        <Button type="submit">Save</Button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <Card>
          <Line label="Name">
            {(id) => (
              <Input
                id={id}
                value={name}
                placeholder={pageName(undefined, index)}
                maxLength={40}
                autoComplete="off"
                className={BARE}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Line>
        </Card>
        {/* The icons need the sheet's whole width, so they get lines of their own under what they are. */}
        <div role="group" aria-label="Icon" className="space-y-2">
          <span className="px-1 font-medium">Icon</span>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5">
            {Object.entries(PAGE_ICONS).map(([key, Icon]) => (
              <button
                key={key}
                type="button"
                aria-label={ICON_NAMES[key]}
                aria-pressed={icon === key}
                // Touching the chosen one again leaves the page without an icon.
                onClick={() => setIcon(icon === key ? undefined : key)}
                className="flex aspect-square items-center justify-center rounded-lg bg-muted text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              >
                <Icon className="size-5" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </form>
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
