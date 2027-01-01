import { useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from 'cn'
import { withinTurn } from '@/data/angles'
import type { Size } from '@/home/model'
import { Sided } from '@/components/Sided'
import { LEVEL_ICONS } from '@/notifications/levels'
import { Switch } from './Control'
import { Graph, Keys } from './Graph'
import { compose, SPARE, type Box, type Content, type Figure as Placed, type Value } from './compose'
import { useBox, useLately } from './fit'
import { WIDGET_ICONS } from './icons'
import { BASELINE, DIGIT, CHEVRONS, MINUS, numberWidth } from './metrics'
import { severityOf, shareOf, type SlotData, type State } from './slots'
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

// The parts that are drawn to fill what room there is. Words and marks take only what they need.
const GROWS = new Set(['stack', 'value', 'figures', 'switch', 'graph'])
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
  if (part.is === 'stack' || part.is === 'figures') {
    // Words written into the body, such as "Oil" before a pressure, go when what they are about goes.
    const drawn = (Array.isArray(part.children) ? part.children : []).filter((child) => slotsIn(child).length > 0)
    return drawn.length > 0 && drawn.every((child) => !isPart(child) || isLeftOut(child, drawing))
  }
  const isAbsent = (slot: unknown) => typeof slot === 'string' && drawing.absent.has(slot)
  return slotsIn(part).some(isAbsent)
}

/** Whether a body has a part this version can't draw, so the tile can say it needs a newer one. */
export function hasUnknownPart(part: unknown): boolean {
  if (!isPart(part)) return false
  if (!PARTS[part.is]) return true
  if (part.is === 'figures') return false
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

/** A number as it is drawn, with a minus sign and not a hyphen. */
const written = (text: string) => text.replace(/^-/, '−')
/** How wide a number is drawn, or the widest it gets, as a share of its size. */
export const roomOf = ({ text, side, widest = text }: Pick<SlotData, 'text' | 'side' | 'widest'>) =>
  numberWidth(written(widest)) + (side === undefined ? 0 : CHEVRONS)
/** About how wide a word or a unit is, set small, with the gap beside it. In rem, as the text is. */
export const smallWidth = (text: string, gap: number) => (text ? text.length * DIGIT * 0.75 + gap : 0)
/** Numbers up to this wide are sized alike, so one that gains a digit or a sign doesn't change the size of them all. */
export const USUAL = numberWidth('−88.8')

const NUMBER = 'font-semibold tracking-tight whitespace-nowrap tabular-nums leading-none'
const SMALL = 'font-medium whitespace-nowrap leading-none'

const JUSTIFY = { start: 'justify-start', center: 'justify-center', end: 'justify-end' }

/** A number by itself, with its unit after it, as large as fits the room the part has. */
function Lone({ part, drawing }: { part: Part; drawing: Drawing }) {
  const given = slotOf(part, drawing)
  const of = `${drawing.size} ${given?.format ?? ''}`
  const [slot] = useDecimals(given ? [given] : [], of)
  const [held] = useLately([slot ? roomOf(slot) : 0], of, SPARE + MINUS)
  if (!slot) return null
  const align = part.align === 'start' || part.align === 'end' ? part.align : 'center'
  // Anything up to four digits is sized alike.
  const width = Math.max(held!, 4 * DIGIT)
  const unit = slot.unit ? numberWidth(slot.unit) / 2 : 0
  return (
    // The box is measured, so the number is sized to the room this part has and not to the whole tile.
    <span
      style={{ ...room(part), containerType: 'size' }}
      className={cn('flex min-h-0 min-w-0 items-center self-stretch', JUSTIFY[align])}
    >
      <span
        style={{
          fontSize: `min(${slot.unit ? 72 : 88}cqw / ${width}, (88cqw - 0.25rem) / ${width + unit}, 72cqh)`,
          color: isOff(slot.state) ? COLORS[slot.state] : undefined
        }}
        className="flex flex-none items-baseline gap-1 leading-none whitespace-nowrap"
      >
        {/* Its digits end in one place in the room it lately needed. */}
        <Digits slot={slot} style={{ minWidth: `${held}em` }} className="text-end" />
        {slot.unit && (
          <span className={cn(SMALL, 'text-[length:max(0.75rem,0.5em)] text-muted-foreground')}>{slot.unit}</span>
        )}
      </span>
    </span>
  )
}

function Digits({ slot, style, className }: { slot: SlotData; style?: CSSProperties; className?: string }) {
  return (
    <span data-number style={style} className={cn(NUMBER, className)}>
      {slot.side === undefined ? written(slot.text) : <Sided side={slot.side ?? undefined}>{slot.text}</Sided>}
    </span>
  )
}

/** How large a widget's body is before it is measured, in pixels: about what Home's grid gives each size. */
const USUAL_BOXES: Record<Size, { width: number; height: number }> = {
  '1x1': { width: 92, height: 83 },
  '2x1': { width: 220, height: 83 },
  '1x2': { width: 92, height: 223 },
  '2x2': { width: 220, height: 223 }
}

/** The digits before a number's point, and after it. Not for one with an exponent, which has no decimals to add to. */
function digitsOf(text: string) {
  const [, whole = '', decimals = ''] = /^-?(\d+)(?:\.(\d+))?(?![\d.e])/.exec(text) ?? []
  return { whole: whole.length, decimals: decimals.length }
}
/** The most digits a number is filled up to. A value that nobody chose decimals for is read to as many. */
const DIGITS = 6

/** Numbers with the most decimals each has lately had, so one that has no set number of them doesn't gain and lose them. */
function useDecimals(slots: readonly SlotData[], of: string): SlotData[] {
  const lately = useLately(
    slots.map(({ text }) => digitsOf(text).decimals),
    of
  )
  return slots.map((slot, index) => {
    const { whole, decimals } = digitsOf(slot.text)
    const wanted = Math.min(lately[index]!, DIGITS - whole)
    return whole && wanted > decimals && slot.value !== undefined ? { ...slot, ...slot.read(wanted) } : slot
  })
}

interface Shown {
  slot: SlotData
  /** What it is, where its unit doesn't say. */
  label: string
}

/**
 * A widget's numbers, and the bar, dial or graph of the main one, placed together so that their sizes and the space
 * between them follow from the tile. Each number keeps the room it has lately needed, so it stays where it is as it
 * changes. `compose` says where everything goes.
 */
function Figures({ part, drawing }: { part: Part; drawing: Drawing }) {
  const { slots, size } = drawing
  const { ref, box } = useBox(USUAL_BOXES[size])
  const shown = (Array.isArray(part.children) ? part.children : []).flatMap((child): Shown[] => {
    const slot = isPart(child) && !isLeftOut(child, drawing) && slotOf(child, drawing)
    return slot ? [{ slot, label: child.label === undefined ? '' : textOf(child.label, drawing) }] : []
  })

  // It is of everything the widget reads and not only of what shows, so it outlasts an alarm that puts one reading in
  // another's place. A tile of another size shows other readings, and starts afresh.
  const of = [
    size,
    ...Object.keys(slots)
      .sort()
      .map((name) => slots[name]?.format ?? '')
  ].join('\n')
  // Decimals are a reading's own, so another in its place doesn't get them.
  const slotsRead = useDecimals(
    shown.map(({ slot }) => slot),
    [size, ...shown.map(({ slot }) => slot.format)].join('\n')
  )
  const read = shown.map((each, index) => ({ ...each, slot: slotsRead[index]! }))
  const main = part.show === 'alike' ? undefined : read[0]
  const widths = read.map(({ slot }) => numberWidth(slot.text.replace(/^-/, '')))
  const spared = useLately(widths, of, SPARE)
  const held = useLately(widths, of)
  // A large number far shorter than its room would look off center. In a small one that is a few pixels.
  const rooms = widths.map((_, index) => (main && index ? held : spared)[index]!)
  const signs = useLately(
    read.map(({ slot }) => (slot.text.startsWith('-') ? MINUS : 0)),
    of
  )
  const values = read.map(({ slot, label }, index): Value => ({
    room: rooms[index]!,
    isSigned: signs[index]! > 0,
    isSided: slot.side !== undefined,
    severity: severityOf(slot.state),
    ...(slot.widest && { widest: numberWidth(slot.widest) }),
    ...(slot.unit && { unit: slot.unit }),
    ...(label && { label })
  }))
  const graph = part.show === 'graph' && graphOf(part, drawing)
  const content: Content = {
    ...(main && {
      lead: {
        ...values[0]!,
        show: part.show === 'level' || part.show === 'gauge' || part.show === 'graph' ? part.show : 'number',
        hasScale: !!main.slot.scale,
        isAngle: !!main.slot.zero,
        ...(graph && part.hasKeys === true && { keys: graph.slots.length - 1 })
      }
    }),
    rest: main ? values.slice(1) : values
  }
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const placed = compose(content, size, box, rem / 16)

  // Less room is eased to, so numbers don't jump to a larger size. More is taken at once, so none is ever cut, and so
  // is a tile's new size.
  const needs = [box.width, box.height, ...rooms, ...signs]
  const key = needs.join(' ')
  const [last, setLast] = useState({ key, needs, isEased: false })
  const isEased = (from: typeof last) =>
    from.needs.length === needs.length &&
    from.needs[0] === needs[0] &&
    from.needs[1] === needs[1] &&
    from.needs.every((need, index) => need >= needs[index]!)
  if (last.key !== key) setLast({ key, needs, isEased: isEased(last) })
  const eases = last.key === key ? last.isEased : isEased(last)
  const easing = eases && 'transition-[top,left,right,font-size] duration-300 ease-out motion-reduce:transition-none'

  const figures = main ? [placed.lead, ...placed.rest] : placed.rest
  return (
    <span ref={ref} style={room(part)} className="relative block min-h-0 min-w-0 self-stretch">
      {main && placed.dial && <Dial slot={main.slot} at={placed.dial} />}
      {main && placed.bar && <Bar slot={main.slot} at={placed.bar} />}
      {graph && placed.graph && (
        <span style={within(placed.graph)} className="absolute flex">
          <Graph {...graph} style={{ flex: '1 1 0' }} />
        </span>
      )}
      {graph && placed.keys && (
        // Beside its lines a number starts at the edge, and so does its key.
        <span style={within(placed.keys)} className={cn('absolute flex', !placed.graph?.x && 'justify-center')}>
          <Keys {...graph} />
        </span>
      )}
      {read.map(({ slot, label }, index) => {
        const at = figures[index]
        return at && <Figure key={index} slot={slot} label={label} at={at} width={box.width} easing={easing} />
      })}
    </span>
  )
}

const within = ({ x, y, width, height }: Box): CSSProperties => ({ left: x, top: y, width, height })

interface FigureProps {
  slot: SlotData
  label: string
  at: Placed
  /** How wide the body is, since a number is placed by where it ends. */
  width: number
  easing?: string | false
}

/** A number with its digits ending where they are placed, its unit, and its label. */
function Figure({ slot, label, at, width, easing }: FigureProps) {
  const { x, y, size } = at
  // The last digit's own spacing is after it. A chevron has its room beside the digits on both sides.
  const end = x + (slot.side === undefined ? 0 : (CHEVRONS / 2) * size)
  const small = ({ x, y, size }: NonNullable<Placed['unit']>) => ({ left: x, top: y - size * BASELINE, fontSize: size })
  const look = ({ isCentered }: NonNullable<Placed['unit']>) =>
    cn(SMALL, 'absolute text-muted-foreground', isCentered && '-translate-x-1/2', easing)
  return (
    <span data-figure style={{ color: isOff(slot.state) ? COLORS[slot.state] : undefined }}>
      {at.label && (
        <span data-label style={small(at.label)} className={look(at.label)}>
          {label}
        </span>
      )}
      <Digits
        slot={slot}
        style={{ right: width - end, top: y - size * BASELINE, fontSize: size }}
        className={cn('absolute', easing)}
      />
      {at.unit && slot.unit && (
        <span data-unit style={small(at.unit)} className={look(at.unit)}>
          {slot.unit}
        </span>
      )}
    </span>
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

function icon(part: Part, drawing: Drawing) {
  const Icon = WIDGET_ICONS[typeof part.name === 'string' ? part.name : '']
  if (!Icon) return null
  const role = roleFor(part.color, drawing) ?? 'muted'
  return <Icon aria-hidden style={{ ...room(part), color: ROLE_COLORS[role] }} className="size-4" />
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

/** A level's track, filled as far as its value is in its range. */
function Bar({ slot, at }: { slot: SlotData; at: Box & { isUpright: boolean } }) {
  const share = shareOf(slot)
  /** How far of its own length the fill is out of the track, in percent. */
  const offset = share === undefined ? 0 : Number(((1 - share) * 100).toFixed(2))
  return (
    <span role="presentation" style={within(at)} className="absolute overflow-hidden rounded-full bg-muted">
      {share !== undefined && (
        <span
          // Moved, not resized: a size that eases is laid out again for every frame. Done before live data draws again,
          // or the fill would never rest.
          className="absolute inset-0 rounded-full transition-transform duration-200 motion-reduce:transition-none"
          style={{
            translate: at.isUpright ? `0 ${offset}%` : `${-offset}%`,
            background: COLORS[slot.state]
          }}
        />
      )}
    </span>
  )
}

function Dial({ slot, at }: { slot: SlotData; at: NonNullable<ReturnType<typeof compose>['dial']> }) {
  const share = shareOf(slot)
  const isAngle = !!slot.zero
  const dial = dialOf(slot)
  const [x, y] = pointAt(RADIUS, dial, share ?? 0)
  const tall = isAngle ? 100 : 92
  return (
    <svg
      viewBox={`0 0 100 ${tall}`}
      style={{ left: at.x, top: at.y, width: at.size, height: (at.size * tall) / 100 }}
      className="absolute overflow-visible"
      aria-hidden
    >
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
      {slot.scale && at.ends && (
        <g fill="var(--muted-foreground)" fontSize={(at.ends.size / at.size) * 100} textAnchor="middle">
          <text x="22" y={((at.ends.y - at.y) / at.size) * 100}>
            {slot.shown(slot.scale.lower)}
          </text>
          <text x="78" y={((at.ends.y - at.y) / at.size) * 100}>
            {slot.shown(slot.scale.upper)}
          </text>
        </g>
      )}
    </svg>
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
  value: (part, drawing) => <Lone part={part} drawing={drawing} />,
  figures: (part, drawing) => <Figures part={part} drawing={drawing} />,
  label,
  icon,
  state,
  switch: (part, drawing) => <Switch part={part} drawing={drawing} />,
  graph: (part, drawing) => <Graph {...graphOf(part, drawing)} style={room(part)} />,
  keys: (part, drawing) => <Keys {...graphOf(part, drawing)} />
}
