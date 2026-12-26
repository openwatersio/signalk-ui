import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
  type ReactNode
} from 'react'
import { cn } from 'cn'
import { Sided } from '@/components/Sided'
import { roomOf, smallWidth, StateMark, USUAL } from '@/widgets/Body'
import { typeOf } from '@/widgets/catalog'
import { optionsOf, readWidget, type Context, type Reading, type State } from '@/widgets/slots'
import { describe } from '@/widgets/Widget'
import type { WidgetItem } from './model'

// As many as fit across a phone, in numbers large enough to read at arm's length.
const SHOWN = 4
// How much of what it opens over an open panel can cover. Some of it always shows, and the handle is never pushed off the top.
const COVERS = 0.75
// In rem: the handle, and what shows under it while the panel is closed.
const HANDLE = 1.5
const CLOSED = 3.5
// A finger that has moved this far is dragging, and one that moves this fast is flicking.
const SLIP_PX = 6
const FLICK_PX_MS = 0.4

/** How far open a panel being dragged comes to rest: all the way or not at all. */
export const settles = (open: number, speed: number) => (Math.abs(speed) > FLICK_PX_MS ? speed > 0 : open > 0.5)

interface PanelProps {
  /** What it opens over. */
  over: RefObject<HTMLElement | null>
  /** The widgets whose main values show while it is closed. */
  summary: WidgetItem[]
  context: Context
  /** A finger on something inside is then moving it, and not the panel. */
  isEditing: boolean
  /** Stays at the bottom, open or closed. */
  foot?: ReactNode
  children: ReactNode
}

/**
 * The widgets of a page whose app frame fills a phone. Closed, it shows the main value of the first few. It is pulled up,
 * touched or opened with its handle to show them all. It opens over the frame, which keeps its size.
 */
export function Panel({ over, summary, context, isEditing, foot, children }: PanelProps) {
  const [isOpen, setIsOpen] = useState(false)
  // How far open it is while a finger has it, from 0 to 1.
  const [held, setHeld] = useState<number>()
  const open = held ?? (isOpen ? 1 : 0)
  const id = useId()
  const box = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const { height, scrolls } = useOpenHeight(over, body)

  const drag = useRef<{ id: number; x: number; y: number; from: number; at: number; time: number; speed: number }>(
    undefined
  )
  // Until the next press, so the click and the swipe that end a drag are known for what they are.
  const wasDragged = useRef(false)
  const onPointerDown = (event: PointerEvent) => {
    // Another finger, or a mouse meanwhile, leaves the drag to the one that began it.
    if (!event.isPrimary || event.button !== 0 || held !== undefined) return
    wasDragged.current = false
    drag.current = undefined
    const isInside = isOpen && !!body.current?.contains(event.target as Node)
    if (isInside && (isEditing || scrolls)) return
    // Holds on to a mouse that goes over the app, whose frame would otherwise take the rest of the drag. What was
    // pressed is what holds it, so letting go is still a click there.
    ;(event.target as Element).setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: isOpen ? 1 : 0,
      at: event.clientY,
      time: event.timeStamp,
      speed: 0
    }
  }
  const onPointerMove = (event: PointerEvent) => {
    const began = drag.current
    if (began?.id !== event.pointerId) return
    const [across, up] = [event.clientX - began.x, began.y - event.clientY]
    if (held === undefined) {
      if (Math.hypot(across, up) < SLIP_PX) return
      // Sideways is a swipe to another page.
      if (Math.abs(across) > Math.abs(up)) return void (drag.current = undefined)
      wasDragged.current = true
    }
    const since = event.timeStamp - began.time
    if (since > 0) began.speed = (began.at - event.clientY) / since
    began.at = event.clientY
    began.time = event.timeStamp
    const closed = height.closed
    setHeld(Math.max(0, Math.min(1, began.from + up / Math.max(1, height.open - closed))))
  }
  const onPointerEnd = (event: PointerEvent) => {
    const began = drag.current
    if (began?.id !== event.pointerId) return
    drag.current = undefined
    if (held === undefined) return
    // A finger that stopped before it let go isn't flicking.
    const speed = event.timeStamp - began.time > 80 ? 0 : began.speed
    setIsOpen(event.type === 'pointercancel' ? began.from === 1 : settles(held, speed))
    setHeld(undefined)
  }
  // A value can be drawn anew under the finger that holds the panel by it. The browser then lets go of it, and says so to
  // the document alone.
  useEffect(() => {
    const onLost = (event: globalThis.PointerEvent) => {
      if (drag.current?.id !== event.pointerId) return
      drag.current = undefined
      setHeld(undefined)
    }
    document.addEventListener('lostpointercapture', onLost)
    return () => document.removeEventListener('lostpointercapture', onLost)
  }, [])
  // Heard before Home, which turns the page when a finger has gone far enough sideways.
  useEffect(() => {
    const element = box.current!
    const onEnd = (event: TouchEvent) => wasDragged.current && event.stopPropagation()
    element.addEventListener('touchend', onEnd, { passive: true })
    return () => element.removeEventListener('touchend', onEnd)
  }, [])

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape closes it from anywhere inside.
    <section
      ref={box}
      aria-label="Widgets"
      className="relative z-10 flex-none"
      onKeyDown={(event) => {
        // A menu opened from inside hears its own keys here too, though it is drawn elsewhere.
        const isHere = event.currentTarget.contains(event.target as Node)
        if (event.key !== 'Escape' || !isOpen || isEditing || !isHere || event.defaultPrevented) return
        event.stopPropagation()
        // What had the keyboard is about to be hidden.
        event.currentTarget.querySelector('button')?.focus()
        setIsOpen(false)
      }}
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(event) => {
          if (!wasDragged.current) return
          wasDragged.current = false
          event.preventDefault()
          event.stopPropagation()
        }}
      >
        {/* As tall as the panel is closed, so opening it changes nothing about the app. */}
        <div className="relative" style={{ height: `${HANDLE + CLOSED}rem` }}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-(--solid) shadow-[0_-2px_12px_rgb(0_0_0/0.18)]">
            <button
              type="button"
              aria-label="All widgets"
              aria-expanded={isOpen}
              aria-controls={id}
              onClick={() => setIsOpen(!isOpen)}
              style={{ height: `${HANDLE}rem` }}
              className="flex w-full touch-none items-center justify-center rounded-t-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <span className="h-1 w-9 rounded-full bg-foreground/30" />
            </button>
            <div
              style={{ height: `calc(${CLOSED}rem + ${open} * (${height.open}px - ${CLOSED}rem))` }}
              className={cn(
                'relative overflow-hidden',
                held === undefined && 'transition-[height] duration-300 ease-out motion-reduce:transition-none'
              )}
            >
              <Summary
                items={summary.slice(0, SHOWN)}
                context={context}
                isHidden={open === 1}
                // It has gone before the widgets that repeat it have come.
                opacity={1 - open * 3}
                onOpen={() => setIsOpen(true)}
              />
              <div
                id={id}
                inert={open === 0}
                style={{ opacity: open * 1.5 - 0.5, height: height.open }}
                className={cn(
                  'absolute inset-x-0 top-0',
                  scrolls ? 'touch-pan-y overflow-y-auto overscroll-contain' : 'touch-none overflow-hidden',
                  // Out of sight and out of reach, and only once it has finished closing.
                  open === 0 && 'invisible',
                  held === undefined && 'transition-[opacity,visibility] duration-300 motion-reduce:transition-none'
                )}
              >
                {/* Glass takes its color from a photo behind it. Here there is only the panel, so a widget is a lighter part of it. */}
                <div ref={body} className="px-3 pt-2 pb-2 in-data-photo:[--card:rgb(255_255_255/0.08)]">
                  {children}
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* The dots stand on the panel, so they need no surface of their own. */}
        <div className="relative flex min-h-2 flex-col items-center bg-(--solid) [&_nav]:mb-2 [&_nav]:bg-transparent! [&_nav]:shadow-none [&_nav]:backdrop-filter-none!">
          {foot}
        </div>
      </div>
    </section>
  )
}

/** How tall what is inside is when open, held to a share of what it opens over, and whether it then scrolls. */
function useOpenHeight(under: RefObject<HTMLElement | null>, body: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ content: 0, room: 0, closed: 0 })
  useLayoutEffect(() => {
    const over = under.current!
    const measure = () => {
      const closed = CLOSED * parseFloat(getComputedStyle(document.documentElement).fontSize)
      setSize({ content: body.current!.offsetHeight, room: closed + over.clientHeight * COVERS, closed })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(over)
    observer.observe(body.current!)
    return () => observer.disconnect()
  }, [under, body])
  const { content, room, closed } = size
  return { height: { open: Math.max(closed, Math.min(content, room)), closed }, scrolls: content > room }
}

/** The color of a value in an alarm zone, as a widget draws it. */
const STATE_COLORS: Partial<Record<State, string>> = {
  alert: 'text-warning',
  warn: 'text-warning',
  alarm: 'text-destructive',
  emergency: 'text-destructive'
}

interface SummaryProps {
  items: WidgetItem[]
  context: Context
  isHidden: boolean
  opacity: number
  onOpen: () => void
}

// In rem, between two of the values.
const GAP = 0.5
/** The size at which every number fits its share of the row with its unit after it. */
function sizeFor(numbers: Reading['main'][]) {
  const share = `(100cqw - ${GAP * (numbers.length - 1)}rem) / ${numbers.length}`
  const fits = numbers.map(
    (number) =>
      `(${share} - ${smallWidth(number?.unit ?? '', 0.25)}rem) / ${Math.max(USUAL, number ? roomOf(number) : 0).toFixed(2)}`
  )
  // Under the smallest that can be read, the units go under the numbers instead.
  return `max(0.75rem, min(1.75rem, ${fits.join(', ')}))`
}

/** The main value of each widget, in one row and at one size. */
function Summary({ items, context, isHidden, opacity, onOpen }: SummaryProps) {
  const readings = items.map((item) => ({ item, reading: readWidget(item, typeOf(item.widget), context) }))
  const fontSize = sizeFor(readings.map(({ reading }) => reading.main))
  return (
    // The handle above does the same for a keyboard and a screen reader. This is a larger place to touch.
    <div
      role="presentation"
      onClick={onOpen}
      className="touch-none"
      style={{ opacity, height: `${CLOSED}rem` }}
      aria-hidden={isHidden || undefined}
    >
      <ul
        aria-label="Main values"
        style={{ gap: `${GAP}rem` }}
        className="@container flex h-full px-4 font-widget font-medium select-none"
      >
        {readings.map(({ item, reading }) => {
          const said = describe(item, context)
          const { main } = reading
          return (
            <li key={item.id} className={cn('min-w-0 flex-1 text-center', reading.isStale && 'opacity-55')}>
              <span className="sr-only">
                {said.name}: {said.text}
              </span>
              {/* From the top, so the names stay in line when only some of the units are under their numbers. */}
              <span aria-hidden className="flex h-full flex-col gap-1 pt-1">
                <span
                  className={cn(
                    'truncate text-xs leading-tight text-muted-foreground',
                    // Something else about it is wrong, and this value isn't.
                    reading.state !== main?.state && STATE_COLORS[reading.state]
                  )}
                >
                  <StateMark state={reading.state} className="-mt-0.5 mr-1 inline size-3.5" />
                  {optionsOf(item).name === 'full' ? reading.name : (reading.short ?? reading.name)}
                </span>
                <span className="flex flex-wrap items-baseline justify-center gap-x-0.5">
                  <span
                    style={{ fontSize }}
                    className={cn(
                      'leading-none font-semibold tracking-tight whitespace-nowrap tabular-nums',
                      main && STATE_COLORS[main.state]
                    )}
                  >
                    {main?.side === undefined ? (
                      (main?.text ?? '—')
                    ) : (
                      <Sided side={main.side ?? undefined}>{main.text}</Sided>
                    )}
                  </span>
                  {main?.unit && <span className="text-xs leading-tight text-muted-foreground">{main.unit}</span>}
                </span>
              </span>
            </li>
          )
        })}
        {!items.length && <li className="m-auto text-sm text-muted-foreground">Nothing to show yet</li>}
      </ul>
    </div>
  )
}
