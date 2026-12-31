import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from 'cn'
import { withinTurn } from '@/data/angles'
import type { Size } from '@/home/model'
import { Sided } from '@/components/Sided'
import { LEVEL_ICONS } from '@/notifications/levels'
import { Switch } from './Control'
import { Graph, Keys } from './Graph'
import { useFitting, useHeld } from './fit'
import { WIDGET_ICONS } from './icons'
import { saidOf, severityOf, shareOf, type SlotData, type State } from './slots'
import { isPart, roleFor, slotsIn, textOf, type Part, type Role, type Scope } from './tree'

/** The color each role is drawn in. A widget names a role and never a color, so it follows light, dark and night. */
const ROLE_COLORS: Record<Role, string> = {
  text: 'var(--foreground)',
  muted: 'var(--muted-foreground)',
  accent: 'var(--primary)',
  nominal: 'var(--primary)',
  alert: 'var(--warning)',
  warn: 'var(--warning)',
  alarm: 'var(--destructive)',
  emergency: 'var(--destructive)'
}

/** The color a state is drawn in. A value outside every zone takes the color of the words around it. */
const COLORS: Record<State, string> = { normal: ROLE_COLORS.accent, ...ROLE_COLORS }
export const isOff = (state: State) => state !== 'normal' && state !== 'nominal'

/** The shape of an alarm zone, in its color. What it is on says the state in words, so a screen reader skips it. */
export function StateMark({ state, className }: { state: State; className?: string }) {
  if (state === 'normal' || state === 'nominal') return null
  const Icon = LEVEL_ICONS[state]
  return <Icon aria-hidden data-mark={state} className={className} style={{ color: COLORS[state] }} />
}

export interface Drawing extends Scope {
  size: Size
  /** The slots a widget can do without that the boat doesn't report. What draws from one is left out. */
  absent: ReadonlySet<string>
}

/** The slot a part shows, when it names one that the widget has. */
const slotOf = (part: Part, { slots }: Scope) => (typeof part.value === 'string' ? slots[part.value] : undefined)

/** The slot a part's value is a share of, such as a tank's capacity. */
const wholeOf = (part: Part, { slots, absent }: Drawing) =>
  typeof part.of === 'string' && !absent.has(part.of) ? slots[part.of] : undefined

// The parts that are drawn to fill what room there is. Words and marks take only what they need.
const GROWS = new Set(['stack', 'value', 'readings', 'equals', 'bar', 'gauge', 'switch', 'graph'])
/** How a part shares a stack's room with its siblings. */
const room = (part: Part): CSSProperties => {
  const grow = typeof part.grow === 'number' && part.grow >= 0 ? part.grow : GROWS.has(part.is) ? 1 : 0
  return grow ? { flex: `${grow} 1 0` } : { flex: 'none' }
}

/**
 * One part of a widget's body, and whatever is inside it. The list of parts is closed, and one this version doesn't
 * know is an empty box: the rest of the widget still draws.
 */
export function PartView({ part, drawing }: { part: unknown; drawing: Drawing }): ReactNode {
  if (!isPart(part) || isLeftOut(part, drawing)) return null
  const draw = PARTS[part.is]
  if (!draw)
    return <span data-unknown-part={part.is} style={room(part)} className="min-h-4 rounded-md border border-dashed" />
  return draw(part, drawing)
}

/**
 * Whether a part has nothing to show on this boat: it draws from a slot the boat doesn't report, or everything
 * inside it does. A battery that reports no temperature so has no gap where the temperature would be.
 */
function isLeftOut(part: Part, drawing: Drawing): boolean {
  if (part.is === 'stack' || part.is === 'readings' || part.is === 'equals') {
    // Words written into the body, such as "Oil" before a pressure, go when what they are about goes.
    const drawn = (Array.isArray(part.children) ? part.children : []).filter((child) => slotsIn(child).length > 0)
    return drawn.length > 0 && drawn.every((child) => !isPart(child) || isLeftOut(child, drawing))
  }
  const isAbsent = (slot: unknown) => typeof slot === 'string' && drawing.absent.has(slot)
  // A part of something is shown without its whole, and a portion can show the whole alone.
  if (part.of !== undefined) return isAbsent(part.value) || (part.value === undefined && isAbsent(part.of))
  return slotsIn(part).some(isAbsent)
}

/** Whether a body has a part this version can't draw, so the tile can say it needs a newer one. */
export function hasUnknownPart(part: unknown): boolean {
  if (!isPart(part)) return false
  if (!PARTS[part.is]) return true
  const inside = Array.isArray(part.children) ? part.children : part.child ? [part.child] : []
  return inside.some(hasUnknownPart)
}

const ALIGN: Record<string, string> = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch'
}

function stack(part: Part, drawing: Drawing) {
  const isRow = part.direction === 'row'
  const children = Array.isArray(part.children) ? part.children : []
  return (
    <span
      style={room(part)}
      className={cn(
        // It takes the whole of the stack it is in, so what is measured inside it has something to measure.
        'flex min-h-0 min-w-0 gap-2 self-stretch',
        isRow ? 'flex-row' : 'flex-col',
        ALIGN[typeof part.align === 'string' ? part.align : ''] ?? (isRow ? 'items-center' : 'items-stretch')
      )}
    >
      {children.map((child, index) => (
        // A body's parts never change places, so where one is says which it is.
        <PartView key={index} part={child} drawing={drawing} />
      ))}
    </span>
  )
}

/** How wide Roboto Flex's characters are, less the letter spacing, as a share of their size. Anything else is about as wide as a digit. */
const WIDTHS: Record<string, number> = { '.': 0.28, ',': 0.28, '-': 0.32, '%': 0.9, '°': 0.35 }
const DIGIT = 0.54
const widthOf = (text: string) => [...text].reduce((sum, character) => sum + (WIDTHS[character] ?? DIGIT), 0)
/** The room of the chevrons beside a number. */
const CHEVRONS = 1.2
/** How wide a number is drawn, or the widest it gets, as a share of its size. */
export const roomOf = ({ text, side, widest = text }: Pick<SlotData, 'text' | 'side' | 'widest'>) =>
  widthOf(widest) + (side === undefined ? 0 : CHEVRONS)

/** The room a number is sized for, as a figure's size reads it. */
const ROOM = 'var(--figure-room)'
/** Anything up to four digits is sized alike, so a speed passing 10 doesn't change size. */
const SHORTEST = 4 * DIGIT

/** As large as fits the width for its length, and no taller than a share of its box. */
const fit = (widthShare: number, heightShare: number): CSSProperties => ({
  fontSize: `min(${widthShare}cqw / max(${ROOM}, ${SHORTEST}), ${heightShare}cqh)`
})

interface FigureProps {
  slot: SlotData
  /** How wide the number is, or the longest of those it is sized with, as a share of its size. */
  room: number
  /** Its size, which reads the room from `ROOM`. */
  style: CSSProperties
  /** What the room is of, when it is that of several numbers sized together and held for them all. */
  of?: string
  /** The size of the tile a number sized by itself is in. */
  tile?: Size
  /** Its unit, or the line under it, which is drawn as a share of the number's own size. */
  small?: ReactNode
  /** Puts that text under the number, where it is otherwise after it. */
  isUnder?: boolean
  className?: string
}

/** How wide a unit is after its number, as a share of the number's size. */
const unitRoom = (unit = '') =>
  unit
    ? Number(
        (
          [...unit].reduce((sum, letter) => sum + (/[A-Zmw]/.test(letter) ? WIDE : widthOf(letter) * NOTE_WIDER), 0) *
          UNIT_SHARE
        ).toFixed(2)
      )
    : 0
/** A capital, an m or a w, as a share of its size. */
const WIDE = 0.88
/** Between a number and the unit after it, in rem. */
const UNIT_GAP = 0.25
/** Letters are not all as narrow as digits. A unit or a line of words is about this much wider than as many digits. */
const NOTE_WIDER = 1.15

/** A unit after its number is this much of the number's size, and one under its number this much. Never under 12px. */
const UNIT_SHARE = 0.5
const UNIT_AFTER = 'font-medium tracking-normal text-muted-foreground text-[length:max(0.75rem,0.5em)]'
const UNIT_UNDER = 'font-medium tracking-normal text-muted-foreground text-[length:max(0.75rem,0.25em)]'

/** A number, in the room of several sized together when it is one of them, or else in its own, held. */
function Figure(props: FigureProps) {
  return props.of === undefined ? <Alone {...props} /> : <Drawn {...props} />
}

/** A number sized by itself. Another value, the same one written another way, or a tile of another size is sized afresh. */
function Alone({ room, tile, ...props }: FigureProps) {
  return <Drawn {...props} room={useHeld(room, `${tile ?? ''} ${props.slot.format ?? ''}`)} />
}

/**
 * A number in the room it is given. More room for a longer number is taken at once, so it is never wider than its
 * tile. Less room is eased to, so a number doesn't jump to a larger size.
 */
function Drawn({ slot, room, style, small, isUnder, className }: FigureProps) {
  const [last, setLast] = useState({ room, isLonger: false })
  if (last.room !== room) setLast({ room, isLonger: room > last.room })
  const isLonger = last.room === room ? last.isLonger : room > last.room
  return (
    <span
      style={
        {
          ...style,
          '--figure-room': Number(room.toFixed(2)),
          color: isOff(slot.state) ? COLORS[slot.state] : undefined
        } as CSSProperties
      }
      className={cn(
        'flex leading-none whitespace-nowrap',
        isUnder ? 'max-w-full min-w-0 flex-col gap-[0.08em]' : 'flex-none items-baseline gap-1',
        !isLonger && 'transition-[--figure-room] duration-300 ease-out motion-reduce:transition-none',
        className
      )}
    >
      <span className="font-semibold tracking-tight tabular-nums">
        {slot.side === undefined ? slot.text : <Sided side={slot.side ?? undefined}>{slot.text}</Sided>}
      </span>
      {small}
    </span>
  )
}

// A box that is measured has no size of its own, so it takes the whole of the row or column it is in. Left to the
// stack's alignment it would be nothing tall, and what is sized from it would be nothing too.
const MEASURED = 'min-h-0 min-w-0 self-stretch'

const ITEMS = { start: 'items-start', center: 'items-center', end: 'items-end' }
const JUSTIFY = { start: 'justify-start', center: 'justify-center', end: 'justify-end' }

function value(part: Part, drawing: Drawing) {
  const slot = slotOf(part, drawing)
  if (!slot) return null
  const read = typeof part.decimals === 'number' ? slot.read(part.decimals) : slot
  const shown: SlotData = { ...slot, ...read }
  const unit = part.unit === 'inline' || part.unit === 'none' ? part.unit : 'below'
  const align = part.align === 'start' || part.align === 'end' ? part.align : 'center'
  // The box is measured, so the number is sized to the room this part has and not to the whole tile.
  const box = { ...room(part), containerType: 'size' } as CSSProperties
  const whole = wholeOf(part, drawing)
  if (unit === 'below')
    return (
      <Stacked
        slot={shown}
        note={noteOf(
          part.label === undefined ? '' : textOf(part.label, drawing),
          // The whole says the unit of both, unless they differ.
          whole && whole.unit === shown.unit ? '' : shown.unit,
          whole && `of ${saidOf(whole)}`
        )}
        align={align}
        noteState={whole?.state}
        tile={drawing.size}
        style={room(part)}
      />
    )
  return (
    <span style={box} className={cn(MEASURED, 'flex items-center', JUSTIFY[align])}>
      <Inline
        slot={shown}
        room={roomOf(shown)}
        tile={drawing.size}
        // A 12px unit has the room left for it. A larger one takes its share of the width from the number.
        style={{
          fontSize:
            shown.unit && unit === 'inline'
              ? `min(72cqw / max(${ROOM}, ${SHORTEST}), (88cqw - ${UNIT_GAP}rem) / (max(${ROOM}, ${SHORTEST}) + ${unitRoom(shown.unit)}), 72cqh)`
              : fit(88, 72).fontSize
        }}
        hasUnit={unit === 'inline'}
      />
    </span>
  )
}

/** About how wide a word or a unit is, set small, with the gap beside it. In rem, as the text is. */
export const smallWidth = (text: string, gap: number) => (text ? text.length * DIGIT * 0.75 + gap : 0)

/** Between two columns of readings, so a word is plainly nearer its own number than the one before it. */
const COLUMN_GAP = 1.25
const ROW_GAP = 0.5
/** The smallest a reading's number is drawn beside its word, in rem. With less room than that the word goes under it. */
const SMALLEST = 0.875
/** Numbers up to this wide are sized alike, so one that gains a digit or a sign doesn't change the size of them all. */
export const USUAL = widthOf('-88.8')

/** The values inside a part that the boat reports, each with its word when it has one. */
const shownIn = (part: Part, drawing: Drawing) =>
  (Array.isArray(part.children) ? part.children : []).flatMap((child) => {
    const slot = isPart(child) && !isLeftOut(child, drawing) && slotOf(child, drawing)
    return slot ? [{ child, slot, word: child.label === undefined ? '' : textOf(child.label, drawing) }] : []
  })
const widestOf = (shown: { slot: SlotData }[]) => Math.max(USUAL, ...shown.map(({ slot }) => roomOf(slot)))
/**
 * The room of the longest of several numbers, held for them all at once: they keep one size while one of them is
 * held, and the hold outlasts a number that is drawn anew. It is of everything the widget reads and not only of what
 * shows, so it also outlasts an alarm that puts one reading in another's place.
 */
function useWidest(shown: { slot: SlotData }[], { slots, size }: Drawing) {
  // A tile of another size shows other readings, and is sized afresh.
  const of = [
    size,
    ...Object.keys(slots)
      .sort()
      .map((name) => slots[name]?.format ?? '')
  ].join('\n')
  return { widest: useHeld(widestOf(shown), of), of }
}

/** Between numbers centered in columns of their own. It grows with them, so two large ones never read as one. */
const CENTERED_GAP = 'max(1rem, 12%)'

/** Several values that matter alike, side by side in numbers of one size, each over its word and unit. */
function Equals({ part, drawing }: { part: Part; drawing: Drawing }) {
  const shown = shownIn(part, drawing)
  const { widest, of } = useWidest(shown, drawing)
  return (
    <span
      style={{
        ...room(part),
        columnGap: CENTERED_GAP,
        rowGap: `${ROW_GAP}rem`,
        gridTemplateColumns: `repeat(${part.columns === 2 ? 2 : 1}, minmax(0, 1fr))`,
        gridAutoRows: 'minmax(0, 1fr)'
      }}
      className={cn(MEASURED, 'grid')}
    >
      {shown.map(({ slot, word }, index) => (
        <Stacked key={index} slot={slot} note={noteOf(word, slot.unit)} widest={widest} of={of} />
      ))}
    </span>
  )
}

/** Several values that matter alike, in one or two columns, each with its word when it has one, in numbers of one size. */
function Readings({ part, drawing }: { part: Part; drawing: Drawing }) {
  const box = useRef<HTMLSpanElement>(null)
  const shown = shownIn(part, drawing)
  const count = part.columns === 2 ? 2 : 1
  // What each column gives its longest word, and all of them their longest unit. The rest is the numbers', in equal parts.
  const words = Array.from({ length: count }, (_, column) =>
    Math.max(0, ...shown.filter((_, index) => index % count === column).map(({ word }) => smallWidth(word, 0.5)))
  )
  const taken = words.reduce((a, b) => a + b, 0) + COLUMN_GAP * (count - 1)
  const unit = Math.max(0, ...shown.map(({ slot }) => smallWidth(slot.unit ?? '', 0.25)))
  // How wide the longest unit is beside its number, as a share of the number's size.
  const unitShare = Math.max(0, ...shown.map(({ slot }) => unitRoom(slot.unit)))
  const { widest, of } = useWidest(shown, drawing)
  const hasWords = words.some(Boolean)
  // The narrowest it can be with words beside the numbers.
  const needed = taken + count * (unit + SMALLEST * widest)
  const [isNarrow, setNarrow] = useState(false)
  useLayoutEffect(() => {
    const outer = box.current
    if (!outer || !hasWords) return
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      if (outer.clientWidth) setNarrow(outer.clientWidth < needed * rem)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watching = new ResizeObserver(measure)
    watching.observe(outer)
    return () => watching.disconnect()
  }, [hasWords, needed])
  const isUnder = hasWords && isNarrow
  // The gaps between rows are on top of its share of the room, as they are between the parts of a stack.
  const gaps = ROW_GAP * (Math.ceil(shown.length / count) - 1)
  return (
    <span
      ref={box}
      style={{
        flex: `${typeof part.grow === 'number' ? part.grow : 1} 1 ${gaps}rem`,
        columnGap: `${isUnder ? ROW_GAP : COLUMN_GAP}rem`,
        rowGap: `${isUnder ? ROW_GAP / 2 : ROW_GAP}rem`,
        gridTemplateColumns: isUnder
          ? `repeat(${count}, minmax(0, 1fr))`
          : words.map((word) => `calc(${word}rem + (100% - ${taken}rem) / ${count})`).join(' '),
        gridAutoRows: 'minmax(0, 1fr)'
      }}
      className={cn(MEASURED, 'grid')}
    >
      {shown.map(({ child, slot, word }, index) => {
        const align = child.align === 'start' || child.align === 'end' ? child.align : 'center'
        return (
          <span key={index} style={{ containerType: 'size' }} className={cn(MEASURED, 'flex items-center')}>
            {isUnder ? (
              <span className={cn('flex min-w-0 flex-1 flex-col', ITEMS[align])}>
                <Figure
                  slot={slot}
                  room={widest}
                  of={of}
                  style={{ fontSize: `min(100cqw / ${ROOM}, 100cqh - 0.875rem, 1.5rem)` }}
                />
                <span className="max-w-full truncate text-xs leading-[0.875rem] text-muted-foreground">
                  {word && <span>{word}</span>}
                  {word && slot.unit && ' '}
                  {slot.unit}
                </span>
              </span>
            ) : (
              <span
                className={cn('flex min-w-0 flex-1 items-baseline', word ? 'justify-between gap-2' : JUSTIFY[align])}
              >
                {word && <span className="min-w-0 truncate text-xs leading-tight text-muted-foreground">{word}</span>}
                <Inline
                  slot={slot}
                  room={widest}
                  of={of}
                  // The unit takes the wider of its 12px and its share of the number.
                  style={{
                    fontSize: `min((100cqw - ${words[index % count]! + unit}rem) / ${ROOM}, (100cqw - ${words[index % count]! + UNIT_GAP}rem) / (${ROOM} + ${unitShare}), 72cqh)`
                  }}
                />
              </span>
            )}
          </span>
        )
      })}
    </span>
  )
}

const noteOf = (...words: (string | false | undefined)[]) => words.filter(Boolean).join(' ')

interface StackedProps {
  slot: SlotData
  /** The small text under it. */
  note: string
  /** The state of what the small text says, which colors it when something is wrong. */
  noteState?: State
  align?: keyof typeof ITEMS
  /** The room of the longest number it is one of, so that they all come out one size. */
  widest?: number
  /** What that room is of. */
  of?: string
  tile?: Size
  style?: CSSProperties
}

/** A number with its unit under it, as large as fits its box. */
function Stacked({
  slot,
  note,
  noteState = 'normal',
  align = 'center',
  widest = roomOf(slot),
  of,
  tile,
  style
}: StackedProps) {
  return (
    <span
      style={{ ...style, containerType: 'size' }}
      className={cn(MEASURED, 'flex flex-col justify-center', ITEMS[align])}
    >
      <Figure
        slot={slot}
        room={widest}
        of={of}
        tile={tile}
        isUnder
        className={ITEMS[align]}
        // No taller than what the line under it leaves. In a tile too short for both, the number keeps half the height
        // and the line runs out of the box.
        style={{ fontSize: `min(100cqw / max(${ROOM}, ${SHORTEST}), 64cqh, max((95cqh - 1rem) / 1.08, 50cqh))` }}
        small={
          // Kept even when empty, so the number sits at the same height in every tile.
          <span
            style={{
              color: isOff(noteState) ? COLORS[noteState] : undefined,
              // A line longer than a unit is no larger than fits the width.
              fontSize: `max(0.75rem, min(0.25em, 100cqw / ${Number((widthOf(note) * NOTE_WIDER).toFixed(2)) || 1}))`
            }}
            className={cn(UNIT_UNDER, 'h-[1.333em] max-w-full flex-none truncate leading-[1.333em]')}
          >
            {note}
          </span>
        }
      />
    </span>
  )
}

/** A number with its unit after it. */
function Inline({ slot, room, style, of, tile, hasUnit = true }: FigureProps & { hasUnit?: boolean }) {
  return (
    <Figure
      slot={slot}
      room={room}
      of={of}
      tile={tile}
      style={style}
      small={hasUnit && slot.unit ? <span className={UNIT_AFTER}>{slot.unit}</span> : undefined}
    />
  )
}

function label(part: Part, drawing: Drawing) {
  const role = roleFor(part.color, drawing) ?? 'muted'
  return (
    <span
      style={{ ...room(part), color: ROLE_COLORS[role] }}
      className={cn(
        'min-w-0 truncate text-xs leading-tight',
        part.align === 'center' && 'text-center',
        part.align === 'end' && 'text-end'
      )}
    >
      {textOf(part.text, drawing)}
    </span>
  )
}

/** How much there is of a whole, as small text on one line: "124 L of 200 L", or as much of that as fits. */
function Portion({ part, drawing }: { part: Part; drawing: Drawing }) {
  const slot = slotOf(part, drawing)
  const whole = wholeOf(part, drawing)
  const word = part.label === undefined ? '' : textOf(part.label, drawing)
  const { box, wording } = useFitting(wordingsOf(slot, whole, word))
  const worst = [slot, whole].reduce((a, b) => (severityOf(b?.state) > severityOf(a?.state) ? b : a))
  const state = worst?.state ?? 'normal'
  return (
    <span
      ref={box}
      style={{ ...room(part), color: isOff(state) ? COLORS[state] : undefined }}
      className={cn(
        'min-w-0 truncate text-xs leading-tight text-muted-foreground tabular-nums',
        part.align === 'center' && 'text-center',
        part.align === 'end' && 'text-end'
      )}
    >
      {wording}
    </span>
  )
}

/** The ways to say a portion, longest first. */
function wordingsOf(slot: SlotData | undefined, whole: SlotData | undefined, word: string) {
  const ofWhole = whole && `of ${saidOf(whole)}`
  // On its own, a whole can't be left as a number that reads as how much there is.
  if (!slot) return ofWhole ? [`${word} ${saidOf(whole)}`.trim(), ofWhole] : []
  const own = saidOf(slot)
  // The shortest keeps the one that is in an alarm zone, which the line is colored for.
  const shortest = ofWhole && severityOf(whole.state) > severityOf(slot.state) ? ofWhole : own
  const all = ofWhole
    ? [`${own} ${ofWhole}`, ...(slot.unit === whole.unit ? [`${slot.text} ${ofWhole}`] : []), shortest]
    : [own]
  return word ? [`${word} ${all[0]}`, ...all] : all
}

function icon(part: Part, drawing: Drawing) {
  const Icon = WIDGET_ICONS[typeof part.name === 'string' ? part.name : '']
  if (!Icon) return null
  const role = roleFor(part.color, drawing) ?? 'muted'
  return <Icon aria-hidden style={{ ...room(part), color: ROLE_COLORS[role] }} className="size-4" />
}

function bar(part: Part, drawing: Drawing) {
  const slot = slotOf(part, drawing)
  if (!slot) return null
  const isUp = part.direction === 'up'
  const share = shareOf(slot)
  // With no range to draw against, an empty track would read as an empty tank.
  if (!slot.scale) return null
  /** How far of its own length the fill is out of the track, in percent. */
  const offset = share === undefined ? 0 : Number(((1 - share) * 100).toFixed(2))
  const track = (
    <span
      role="presentation"
      className={cn(
        'relative block flex-none overflow-hidden rounded-full bg-muted',
        isUp ? 'min-h-0 w-1/3 flex-1' : 'h-3 w-full'
      )}
    >
      {share !== undefined && (
        <span
          // Moved, not resized: a size that eases is laid out again for every frame. Done before live data draws again,
          // or the fill would never rest.
          className="absolute inset-0 rounded-full transition-transform duration-200 motion-reduce:transition-none"
          style={{
            translate: isUp ? `0 ${offset}%` : `${-offset}%`,
            background: COLORS[slot.state]
          }}
        />
      )}
    </span>
  )
  // A level that stands up fills the room it is given. One that lies down is as thick as a level is.
  if (isUp)
    return (
      <span style={room(part)} className="flex min-h-0 flex-col items-center">
        {track}
      </span>
    )
  return track
}

/** How much of a circle a dial covers, in degrees clockwise from the top. An angle can run the other way. */
interface Dial {
  start: number
  sweep: number
}

/** Three quarters of a circle, open at the bottom. */
const OPEN: Dial = { start: -135, sweep: 270 }

const toDegrees = (radians: number) => (radians * 180) / Math.PI

/** An angle's own size, so a degree is as wide on every dial. Starboard is to the right of zero wherever zero is. */
function dialOf({ scale, zero }: SlotData): Dial {
  if (!zero || !scale) return OPEN
  const { lower, upper } = withinTurn(scale)
  const sweep = toDegrees(upper - lower)
  const from = toDegrees(lower)
  return zero === 'top' ? { start: from, sweep } : { start: 180 - from, sweep: -sweep }
}

const RADIUS = 40
const pointAt = (radius: number, { start, sweep }: Dial, share: number) => {
  const radians = ((start + sweep * share - 90) * Math.PI) / 180
  return [50 + radius * Math.cos(radians), 50 + radius * Math.sin(radians)] as const
}
const point = (radius: number, dial: Dial, share: number) =>
  pointAt(radius, dial, share)
    .map((n) => n.toFixed(2))
    .join(' ')
/** Part of the dial, between two shares of it from 0 to 1. In two halves, since one arc can't go all the way around. */
const arc = (radius: number, dial: Dial, from: number, to: number) => {
  const half = `A ${radius} ${radius} 0 0 ${dial.sweep > 0 ? 1 : 0}`
  return `M ${point(radius, dial, from)} ${half} ${point(radius, dial, (from + to) / 2)} ${half} ${point(radius, dial, to)}`
}

function gauge(part: Part, drawing: Drawing) {
  const slot = slotOf(part, drawing)
  if (!slot) return null
  const isSmall = drawing.size === '1x1'
  const share = shareOf(slot)
  const isAngle = !!slot.zero
  const dial = dialOf(slot)
  const [x, y] = pointAt(RADIUS, dial, share ?? 0)
  const { fontSize } = fit(isAngle ? 60 : 46, isSmall ? 30 : 26)
  return (
    <span style={{ ...room(part), containerType: 'size' }} className={cn(MEASURED, 'relative')}>
      <svg viewBox={isAngle ? '0 0 100 100' : '0 0 100 92'} className="absolute inset-0 size-full" aria-hidden>
        <path d={arc(RADIUS, dial, 0, 1)} fill="none" stroke="var(--muted)" strokeWidth="7" strokeLinecap="round" />
        {/* An angle is a direction to point in, where anything else is an amount to fill up to. */}
        {share !== undefined && isAngle && (
          <circle cx={x} cy={y} r="6" fill={COLORS[slot.state]} stroke="var(--card)" strokeWidth="2.5" />
        )}
        {!!share && !isAngle && (
          <path
            d={arc(RADIUS, dial, 0, share)}
            fill="none"
            stroke={COLORS[slot.state]}
            strokeWidth="7"
            strokeLinecap="round"
          />
        )}
        {slot.scale && !isAngle && (
          // Left out where the dial is too small for them to be read.
          <g
            className="[@container_(max-height:6.5rem)]:hidden [@container_(max-width:6.5rem)]:hidden"
            fill="var(--muted-foreground)"
            fontSize="7"
            textAnchor="middle"
          >
            <text x="22" y="90">
              {slot.shown(slot.scale.lower)}
            </text>
            <text x="78" y="90">
              {slot.shown(slot.scale.upper)}
            </text>
          </g>
        )}
      </svg>
      <span className={cn('absolute inset-0 flex flex-col items-center justify-center', !isAngle && 'pt-[7cqh]')}>
        <Figure
          slot={slot}
          room={roomOf(slot)}
          tile={drawing.size}
          // A long number in a phone's smallest tile comes closer to the dial instead of being too small to read, and
          // shrinks further only when it is wider than the tile.
          style={{
            // The dial is as wide as the shorter side, which a long number has to fit within.
            fontSize: `max(min(0.75rem, 100cqw / ${ROOM}), min(${fontSize}, 60cqmin / ${ROOM}))`
          }}
          isUnder
          className="items-center"
          small={(slot.unit || !isAngle) && <span className={cn(UNIT_UNDER, 'leading-none')}>{slot.unit}</span>}
        />
      </span>
    </span>
  )
}

/** The zone a value is in, as a mark in its color and what the zone says. Nothing while all is well. */
function state(part: Part, drawing: Drawing) {
  const slot = slotOf(part, drawing)
  if (!slot || !isOff(slot.state)) return null
  return (
    <span
      style={{ ...room(part), color: COLORS[slot.state] }}
      className="flex min-w-0 items-center gap-1.5 text-xs leading-tight"
    >
      <span className="size-2 flex-none rounded-full bg-current" />
      <span className="truncate">{slot.message || slot.state}</span>
    </span>
  )
}

/** What a graph and its key draw from: the first line's slot, then the others' that the boat reports. */
function graphOf(part: Part, { slots, absent, options, size }: Drawing) {
  const names = [part.value, ...(Array.isArray(part.lines) ? part.lines : [])]
  return {
    slots: names.flatMap((name) => {
      const slot = typeof name === 'string' && !absent.has(name) ? slots[name] : undefined
      return slot ? [slot] : []
    }),
    span: typeof part.span === 'number' ? part.span : 0,
    isVertical: part.direction === 'vertical',
    options,
    size
  }
}

const PARTS: Record<string, (part: Part, drawing: Drawing) => ReactNode> = {
  stack,
  value,
  readings: (part, drawing) => <Readings part={part} drawing={drawing} />,
  equals: (part, drawing) => <Equals part={part} drawing={drawing} />,
  label,
  portion: (part, drawing) => <Portion part={part} drawing={drawing} />,
  icon,
  bar,
  gauge,
  state,
  switch: (part, drawing) => <Switch part={part} drawing={drawing} />,
  graph: (part, drawing) => <Graph {...graphOf(part, drawing)} style={room(part)} />,
  keys: (part, drawing) => <Keys {...graphOf(part, drawing)} />
}
