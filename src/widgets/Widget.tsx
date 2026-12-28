import { type ReactNode } from 'react'
import { cn } from 'cn'
import { LEVEL_NAMES } from '@/data/meta'
import type { Size, WidgetItem } from '@/home/model'
import { hasUnknownPart, isOff, PartView, StateMark } from './Body'
import { typeOf } from './catalog'
import { layOut } from './fields'
import { useFitting } from './fit'
import {
  choiceFor,
  optionsOf,
  readWidget,
  saidOf,
  severityOf,
  sizeOf,
  type Context,
  type Reading,
  type SlotData
} from './slots'
import { partFor, slotsIn } from './tree'
import type { WidgetType } from './types'

/** What a widget draws at its size, with what the boat reports. */
function bodyOf(item: WidgetItem, type: WidgetType | undefined, { absent, slots }: Reading) {
  const size = sizeOf(item, type)
  if (!type?.fields) return partFor(type?.body, size)
  return layOut(type.fields, size, absent, (slot) => severityOf(slots[slot]?.state))
}

/** What a widget says in words, for a screen reader and for the menus that name it, and the value a touch opens. */
export function describe(item: WidgetItem, context: Context) {
  const type = typeOf(item.widget)
  const reading = readWidget(item, type, context)
  const name = reading.name || type?.name || 'Widget'
  if (!type) return { name, text: 'Unknown widget' }
  if (!reading.isSet) return { name, text: 'Not set up' }
  // What something last was isn't how it stands.
  const said = ({ value, raw, isStale }: SlotData) => value !== undefined || (typeof raw === 'boolean' && !isStale)
  const has = (slot: string) => !reading.absent.has(slot) && !!reading.slots[slot] && said(reading.slots[slot])
  const values = Object.entries(reading.slots).flatMap(([slot, data]) => {
    if (!has(slot)) return []
    const field = type.fields?.find(({ id }) => id === slot)
    const part = type.fields?.find(({ of }) => of === slot)
    // A whole is said with its part. Without one it says what it is.
    if (part && has(part.id)) return []
    const whole = field?.of && has(field.of) && `of ${saidOf(reading.slots[field.of]!)}`
    return [[part ? type.slots[slot]?.title : field?.label, saidOf(data), whole].filter(Boolean).join(' ')]
  })
  // One in an alarm zone can take the first one's place, and a tap opens what is drawn.
  const first = slotsIn(bodyOf(item, type, reading)).find((slot) => !reading.absent.has(slot))
  const text = values.length ? values.join(', ') : reading.isStale ? 'Not heard lately' : 'No value'
  const level = reading.state !== 'normal' && isOff(reading.state) && reading.state
  return {
    name,
    text: [text, ...(level ? [LEVEL_NAMES[level], reading.message] : [])].filter(Boolean).join(', '),
    opens: (first && choiceFor(item, type, first)) || reading.main?.choice
  }
}

/**
 * One widget, drawn to fill whatever holds it. It reads its sizes from that box, so the same widget fits a phone's
 * grid and a tablet's. The frame, the name and the states a widget can't draw for itself are the host's. What is
 * inside is the type's body, a tree of parts.
 */
export function Widget({ item, context }: { item: WidgetItem; context: Context }) {
  const type = typeOf(item.widget)
  const size = sizeOf(item, type)
  const reading = readWidget(item, type, context)
  const options = optionsOf(item)
  const part = bodyOf(item, type, reading)
  const isTall = size === '1x2' && options.name !== 'full'
  const hasNothing = !!type && Object.keys(type.slots).every((slot) => reading.absent.has(slot))
  return (
    <div
      data-glass
      data-widget={item.widget}
      data-state={reading.state}
      style={{ containerType: 'size' }}
      className={cn(
        'flex h-full w-full flex-col overflow-hidden rounded-xl bg-card p-2.5 text-left font-widget font-medium text-card-foreground shadow-card',
        // With no space around it, it is a part of the page. Over a photo its glass stays, so it can be read.
        'in-data-[spacing=none]:rounded-none in-data-[spacing=none]:shadow-none in-[html:not([data-photo])_[data-spacing=none]]:bg-transparent',
        // What the server stopped hearing no longer reads as now.
        reading.isStale && 'opacity-55'
      )}
    >
      {!type || (!part && !hasNothing) ? (
        <Note title={options.label ?? 'Widget'}>
          {/* Naming the kind tells someone which plugin is missing. */}“{String(item.widget)}” isn’t available here.
        </Note>
      ) : !reading.isSet ? (
        <Note title={type.name}>{`Choose ${withArticle(type.device?.title ?? 'Value')}`}</Note>
      ) : hasNothing ? (
        <Note title={reading.name || type.name}>Not reported right now</Note>
      ) : (
        <>
          <span className="flex flex-none items-start gap-1">
            {/* A name on two lines keeps the mark's room at all times, so a mark never wraps it anew and moves the number. */}
            <span className={cn('min-w-0 flex-1', options.name === 'full' && !isOff(reading.state) && 'mr-5')}>
              <Name
                short={reading.short}
                show={options.name}
                isTall={isTall}
                mark={
                  isTall &&
                  isOff(reading.state) && (
                    <StateMark state={reading.state} className="float-right -mt-px -mb-1 ml-1 size-4" />
                  )
                }
              >
                {reading.name}
              </Name>
            </span>
            {/* Shorter to the layout than the name beside it, so the row is as tall without it. */}
            {!isTall && <StateMark state={reading.state} className="-mt-px -mb-1 size-4 flex-none" />}
          </span>
          <span className="mt-1.5 flex min-h-0 flex-1 flex-col">
            <PartView
              part={part}
              drawing={{ slots: reading.slots, options: item.options ?? {}, size, absent: reading.absent }}
            />
          </span>
          {hasUnknownPart(part) && (
            <span className="flex-none truncate text-[11px] leading-tight text-muted-foreground">
              Needs a newer version
            </span>
          )}
        </>
      )}
    </div>
  )
}

/** How large each size is drawn away from Home's grid, about what it gets there. */
const BOXES: Record<Size, [width: number, height: number]> = {
  '1x1': [112, 124],
  '2x1': [240, 124],
  '1x2': [112, 264],
  '2x2': [240, 264]
}

interface PreviewProps {
  item: WidgetItem
  context: Context
  size: Size
  /** How much smaller than life it is drawn, so several fit side by side. */
  scale?: number
}

/** A widget drawn as a picture of itself: the real thing, shrunk, and not for touching. */
export function Preview({ item, context, size, scale = 1 }: PreviewProps) {
  const [width, height] = BOXES[size]
  return (
    // Inert, so a control in it can't be reached by a key either: a picture of a switch must never be the switch.
    <span
      aria-hidden
      inert
      className="pointer-events-none block flex-none"
      style={{ width: width * scale, height: height * scale }}
    >
      {/* Scaled as a picture is. Safari's `zoom` leaves what a part is moved by at full size, which puts a switch's
          thumb outside its track. */}
      <span className="block origin-top-left" style={{ width, height, transform: `scale(${scale})` }}>
        <Widget item={{ ...item, size }} context={context} />
      </span>
    </span>
  )
}

/** The shape of a size, for a menu where a picture of the widget won't fit. */
export function SizeIcon({ size }: { size: Size }) {
  const [columns, rows] = size.split('x').map(Number) as [number, number]
  const [width, height] = [columns * 7, rows * 7]
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="size-4">
      <rect x={8 - width / 2} y={8 - height / 2} width={width} height={height} rx="2" fill="currentColor" />
    </svg>
  )
}

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Name>{title}</Name>
      <span className="m-auto text-center text-xs text-muted-foreground">{children}</span>
    </>
  )
}

const NAME = 'flex-none text-xs leading-tight text-muted-foreground'

/** "an engine", from the title "Engine". */
const withArticle = (title: string) => `${/^[aeiou]/i.test(title) ? 'an' : 'a'} ${title.toLowerCase()}`

/** The room a mark takes from a name, in pixels. */
const MARK = 20

interface NameProps {
  children: string
  /** What to say where the whole name doesn't fit. */
  short?: string
  /** Which to show whatever fits. Left out, it is the longest that fits on one line. */
  show?: 'short' | 'full'
  /** Whether it is in a tile with the height for another line. */
  isTall?: boolean
  /** The mark of an alarm zone, which a tall tile's name goes around. */
  mark?: ReactNode
}

/**
 * A widget's name, on one line: the whole name where the tile has room for it, its short name where it doesn't, and
 * cut off only when there is neither. The same widget so reads "Apparent wind speed" two columns wide and "AWS" at
 * one, and no name breaks in the middle. A tall tile has room to break it between words instead, since the end is
 * often what tells two apart, as in "Fresh water port" and "Fresh water starboard".
 */
function Name({ children, short, show, isTall, mark }: NameProps) {
  const { box, wording, isTight } = useFitting(
    show === 'short' ? [short ?? children] : [children, short ?? children],
    isTall ? MARK : 0
  )
  if (show === 'full') return <span className={cn(NAME, 'line-clamp-2')}>{children}</span>
  if (isTall)
    return (
      <span
        ref={box}
        data-breaks={isTight || undefined}
        className={cn(
          NAME,
          'relative block',
          // One that breaks, or would beside a mark, has room for two lines at all times, so an alarm doesn't move the
          // number. The others keep the same room, so what is under them lines up.
          '[ul:has([data-breaks])_&]:min-h-[2lh]'
        )}
      >
        {/* Around a mark it can take one more, so an alarm never hides which one it is. */}
        <span className={cn('break-words', mark ? 'line-clamp-3' : 'line-clamp-2')}>
          <span className="block">
            {mark}
            {wording}
          </span>
        </span>
      </span>
    )
  return (
    <span ref={box} className={cn(NAME, 'block truncate')}>
      {wording}
    </span>
  )
}
