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
import { usePublishedHeight } from '@/components/usePublishedHeight'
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

/** The heights a panel comes to rest at: only its handle, with the main values, or with every widget. */
export type Level = 0 | 1 | 2

/**
 * Where a panel that is let go of comes to rest, given the height it has, the heights it can have and how fast it was
 * going up. A flick goes on to the next one in its direction, and otherwise it is the nearest.
 */
export function settles(height: number, heights: readonly [number, number, number], speed: number): Level {
  const levels: Level[] = [0, 1, 2]
  if (speed > FLICK_PX_MS) return levels.find((level) => heights[level] > height) ?? 2
  if (speed < -FLICK_PX_MS) return levels.findLast((level) => heights[level] < height) ?? 0
  const away = (level: Level) => Math.abs(heights[level] - height)
  return levels.reduce((best, level) => (away(level) < away(best) ? level : best))
}

const KEY = 'signalk-ui.panel'
// What storage wouldn't take, which then lasts for the visit.
let unsaved: string[] | undefined
/** The dashboards whose main values are hidden on this device. */
function readHidden(): string[] {
  if (unsaved) return unsaved
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}
function saveHidden(id: string, isHidden: boolean) {
  const others = readHidden().filter((each) => each !== id)
  const hidden = isHidden ? [...others, id] : others
  try {
    localStorage.setItem(KEY, JSON.stringify(hidden))
    unsaved = undefined
  } catch {
    unsaved = hidden
  }
}

interface PanelProps {
  /** The dashboard's id. */
  on: string
  /** What it opens over. */
  over: RefObject<HTMLElement | null>
  /** The widgets whose main values show while it is closed. */
  summary: WidgetItem[]
  context: Context
  /** A finger on something inside is then moving it, and not the panel. */
  isEditing: boolean
  children: ReactNode
}

/**
 * The widgets of a page whose app frame fills a phone, in one piece with the menu's row under it. Closed, it shows the
 * main value of the first few. It is pulled up, touched or opened with its handle to show them all, over the frame, which
 * keeps its size. Pulled down, it hides them and the frame gets their room.
 */
export function Panel({ on, over, summary, context, isEditing, children }: PanelProps) {
  const [rest, setRest] = useState<Level>(() => (readHidden().includes(on) ? 0 : 1))
  const [isPulledUp, setIsPulledUp] = useState(isEditing)
  // Editing opens it, and it goes back to how it was afterwards.
  const [before, setBefore] = useState(isEditing ? { rest, isPulledUp: false } : undefined)
  if (isEditing && !before) {
    setBefore({ rest, isPulledUp })
    setIsPulledUp(true)
  } else if (!isEditing && before) {
    setBefore(undefined)
    setRest(before.rest)
    setIsPulledUp(before.isPulledUp)
  }
  const level = isPulledUp ? 2 : rest
  const isOpen = level === 2
  const setLevel = (next: Level) => {
    setIsPulledUp(next === 2)
    if (next === 2) return
    setRest(next)
    if (!isEditing) saveHidden(on, next === 0)
  }
  // How tall what is under its handle is while a finger has it.
  const [held, setHeld] = useState<number>()
  const id = useId()
  const body = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // The line of an alarm is above it. See toasts.css.
  usePublishedHeight(box, '--panel')
  const { height, scrolls } = useOpenHeight(over, body, rest === 0)
  const heights = [0, height.closed, height.open] as const
  const tall = held ?? heights[level]
  // From 0 when closed to 1.
  const span = height.open - height.closed
  // On a screen too short for more, all of them are in the room of the main values, and scroll.
  const open = span > 0 ? Math.max(0, (tall - height.closed) / span) : isOpen && held === undefined ? 1 : 0
  const isHiding = tall < height.closed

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
      from: heights[level],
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
      // Sideways it isn't meant for the panel.
      if (Math.abs(across) > Math.abs(up)) return void (drag.current = undefined)
      wasDragged.current = true
    }
    const since = event.timeStamp - began.time
    if (since > 0) began.speed = (began.at - event.clientY) / since
    began.at = event.clientY
    began.time = event.timeStamp
    setHeld(Math.max(0, Math.min(height.open, began.from + up)))
  }
  const onPointerEnd = (event: PointerEvent) => {
    const began = drag.current
    if (began?.id !== event.pointerId) return
    drag.current = undefined
    if (held === undefined) return
    // A finger that stopped before it let go isn't flicking.
    const speed = event.timeStamp - began.time > 80 ? 0 : began.speed
    if (event.type !== 'pointercancel') setLevel(settles(held, heights, speed))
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

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape closes it from anywhere inside.
    <section
      aria-label="Widgets"
      className="relative z-10 mt-(--alarm-line,0px) flex-none"
      onKeyDown={(event) => {
        // A menu opened from inside hears its own keys here too, though it is drawn elsewhere.
        const isHere = event.currentTarget.contains(event.target as Node)
        if (event.key !== 'Escape' || !isOpen || isEditing || !isHere || event.defaultPrevented) return
        event.stopPropagation()
        // What had the keyboard is about to be hidden.
        event.currentTarget.querySelector('button')?.focus()
        setLevel(rest)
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
        {/*
          As tall as the panel is closed, so opening it changes nothing about the app. The app gets the room of the main
          values before they have gone, and gives it back once they are there again, so nothing shows between the two.
        */}
        <div
          data-panel
          className={cn(
            'relative transition-[height] duration-0',
            !isHiding && held === undefined && 'delay-300 motion-reduce:delay-0'
          )}
          style={{ height: `${HANDLE + (isHiding || rest === 0 ? 0 : CLOSED)}rem` }}
        >
          <div
            ref={box}
            className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-(--solid) shadow-[0_-2px_12px_rgb(0_0_0/0.18)]"
          >
            <button
              type="button"
              aria-label="All widgets"
              aria-expanded={isOpen}
              aria-controls={id}
              onClick={() => setLevel(isOpen ? rest : 2)}
              // What a finger does by pulling it.
              onKeyDown={(event) => {
                const step = { ArrowUp: 1, ArrowDown: -1 }[event.key]
                if (!step) return
                event.preventDefault()
                setLevel(Math.max(0, Math.min(2, level + step)) as Level)
              }}
              style={{ height: `${HANDLE}rem` }}
              className="flex w-full touch-none items-center justify-center rounded-t-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <span className="h-1 w-9 rounded-full bg-foreground/30" />
            </button>
            <div
              style={{ height: tall }}
              className={cn(
                'relative overflow-hidden',
                held === undefined && 'transition-[height] duration-300 ease-out motion-reduce:transition-none'
              )}
            >
              <Summary
                items={summary}
                context={context}
                isHidden={open === 1 || tall === 0}
                // It has gone before the widgets that repeat it have come.
                opacity={isHiding ? tall / height.closed : 1 - open * 3}
                onOpen={() => setLevel(2)}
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
                <div
                  ref={body}
                  className="p-2 in-data-photo:[--card:rgb(255_255_255/0.08)] in-data-[spacing=none]:p-0 in-data-[spacing=none]:pt-px in-data-[spacing=tight]:p-1"
                >
                  {children}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

/**
 * How tall what is inside is when open, held to a share of what it opens over, and whether it then scrolls. What it opens
 * over is taller while the main values are hidden.
 */
function useOpenHeight(under: RefObject<HTMLElement | null>, body: RefObject<HTMLElement | null>, isHidden: boolean) {
  const [size, setSize] = useState({ content: 0, room: 0, closed: 0 })
  useLayoutEffect(() => {
    const over = under.current!
    const measure = () => {
      const closed = CLOSED * parseFloat(getComputedStyle(document.documentElement).fontSize)
      setSize({
        content: body.current!.offsetHeight,
        room: closed * (isHidden ? 0 : 1) + over.clientHeight * COVERS,
        closed
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(over)
    observer.observe(body.current!)
    return () => observer.disconnect()
  }, [under, body, isHidden])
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

/** The main value of the first few widgets, in one row and at one size. */
export function Summary({ items, context, isHidden, opacity, onOpen }: SummaryProps) {
  const readings = items
    .slice(0, SHOWN)
    .map((item) => ({ item, reading: readWidget(item, typeOf(item.widget), context) }))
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
