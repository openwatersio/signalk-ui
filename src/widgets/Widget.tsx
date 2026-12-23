import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from 'cn'
import type { Zone } from '@/data/model'
import { withUnit } from '@/data/units'
import type { Size, WidgetItem } from '@/home/model'
import { typeOf } from './catalog'
import {
  choiceOf,
  fraction,
  levelOf,
  optionsOf,
  sizeOf,
  slotData,
  type Context,
  type SlotData,
  type State
} from './slots'

/** The color a state is drawn in. A value outside every zone takes the color of the words around it. */
const COLORS: Record<State, string> = {
  normal: 'var(--primary)',
  nominal: 'var(--primary)',
  alert: 'var(--warning)',
  warn: 'var(--warning)',
  alarm: 'var(--destructive)',
  emergency: 'var(--destructive)'
}
const isOff = (state: State) => state !== 'normal' && state !== 'nominal'

/** What a widget says in words, for a screen reader and for the menus that name it. */
export function describe(item: WidgetItem, context: Context) {
  const type = typeOf(item.widget)
  const slot = read(item, context)
  const name = slot.name || type?.name || 'Widget'
  if (!type) return { name, text: 'Unknown widget' }
  if (!slot.isSet) return { name, text: 'Not set up' }
  const value =
    slot.value !== undefined ? withUnit(slot.text, slot.unit) : slot.isStale ? 'Not heard lately' : 'No value'
  return { name, text: [value, isOff(slot.state) && (slot.message || slot.state)].filter(Boolean).join(', ') }
}

// Every built-in type has one slot, called value.
const read = (item: WidgetItem, context: Context) => slotData(choiceOf(item, 'value'), context, optionsOf(item))

/**
 * One widget, drawn to fill whatever holds it. It reads its sizes from that box, so the same widget fits a phone's
 * grid and a tablet's.
 */
export function Widget({ item, context }: { item: WidgetItem; context: Context }) {
  const type = typeOf(item.widget)
  const size = sizeOf(item, type)
  const slot = read(item, context)
  // The bodies keep nothing between draws, so the one for this type is simply called.
  const draw = type && BODIES[type.id]
  return (
    <div
      data-glass
      data-widget={item.widget}
      data-state={slot.state}
      style={{ containerType: 'size' }}
      className={cn(
        'flex h-full w-full flex-col overflow-hidden rounded-xl bg-card p-2.5 text-left text-card-foreground shadow-card',
        // What the server stopped hearing no longer reads as now.
        slot.isStale && 'opacity-55'
      )}
    >
      {!draw ? (
        <Note title={optionsOf(item).label ?? 'Widget'}>
          {/* Naming the kind tells someone which add-on is missing. */}“{String(item.widget)}” isn’t available here.
        </Note>
      ) : !slot.isSet ? (
        <Note title={type.name}>Choose a value</Note>
      ) : (
        draw({
          slot,
          size,
          name: (
            <Name short={slot.short} show={optionsOf(item).name}>
              {slot.name}
            </Name>
          )
        })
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
    <span aria-hidden className="pointer-events-none block flex-none" style={{ width, height, zoom: scale }}>
      <Widget item={{ ...item, size }} context={context} />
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

interface NameProps {
  children: string
  /** What to say where the whole name doesn't fit. */
  short?: string
  /** Which to show whatever fits. Left out, it is the longest that fits on one line. */
  show?: 'short' | 'full'
}

/**
 * A widget's name, on one line: the whole name where the tile has room for it, its short name where it doesn't, and
 * cut off only when there is neither. The same widget so reads "Apparent wind speed" two columns wide and "AWS" at
 * one, and no name breaks in the middle.
 */
function Name({ children, short, show }: NameProps) {
  const box = useRef<HTMLSpanElement>(null)
  const [fits, setFits] = useState(true)
  useLayoutEffect(() => {
    const outer = box.current
    const pen = document.createElement('canvas').getContext('2d')
    if (!outer || !pen) return
    // Measured without drawing it, since the box may be showing the short name.
    const measure = () => {
      pen.font = getComputedStyle(outer).font
      setFits(pen.measureText(children).width <= outer.clientWidth)
    }
    measure()
    const watching = new ResizeObserver(measure)
    watching.observe(outer)
    // The first measure can come before the font has loaded, and is then of another font's letters.
    void document.fonts?.ready.then(measure)
    return () => watching.disconnect()
  }, [children])
  if (show === 'full') return <span className={cn(NAME, 'line-clamp-2')}>{children}</span>
  return (
    <span ref={box} className={cn(NAME, 'block truncate')}>
      {show === 'short' || !fits ? (short ?? children) : children}
    </span>
  )
}

interface BodyProps {
  slot: SlotData
  name: ReactNode
  size: Size
}

/**
 * As large as fits the width for its length, and no taller than a share of the box. Anything up to three digits and
 * a point is sized alike, so a speed passing 10 doesn't change size.
 */
const fit = (text: string, widthShare: number, heightShare: number): CSSProperties => ({
  // A digit is about 0.6 of its size wide.
  fontSize: `min(${Math.round(widthShare / (0.6 * Math.max(text.length, 4)))}cqw, ${heightShare}cqh)`
})

function Value({ slot, style, className }: { slot: SlotData; style?: CSSProperties; className?: string }) {
  return (
    <span
      style={{ ...style, color: isOff(slot.state) ? COLORS[slot.state] : undefined }}
      className={cn('leading-none font-semibold tracking-tight whitespace-nowrap tabular-nums', className)}
    >
      {slot.text}
    </span>
  )
}

function NumberBody({ slot, size, name }: BodyProps) {
  return (
    <>
      {name}
      <span className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[4cqh]">
        <Value slot={slot} style={fit(slot.text, size === '2x1' ? 62 : 88, 46)} />
        {/* Kept even when empty, so the number sits at the same height in every tile. */}
        <span className="h-4 text-xs leading-4 text-muted-foreground">{slot.unit}</span>
      </span>
    </>
  )
}

/** The parts of the zones that fall in a range, as shares of it from 0 to 1. */
function bands(zones: readonly Zone[], scale: { lower: number; upper: number }) {
  return zones.flatMap((zone) => {
    const from = fraction(zone.lower ?? scale.lower, scale)
    const to = fraction(zone.upper ?? scale.upper, scale)
    const state = levelOf(zone)
    return to > from && isOff(state) ? [{ from, to, color: COLORS[state] }] : []
  })
}

function BarBody({ slot, size, name }: BodyProps) {
  const isTall = size === '1x2'
  const share = slot.scale && slot.value !== undefined ? fraction(slot.value, slot.scale) : undefined
  const marks = slot.scale ? bands(slot.zones, slot.scale) : []
  return (
    <>
      {name}
      <span className={cn('flex min-h-0 flex-1 gap-2', isTall ? 'flex-col-reverse items-center pt-2' : 'flex-col')}>
        <span className={cn('flex items-baseline gap-1', isTall ? 'flex-none' : 'flex-1 items-center')}>
          <Value slot={slot} style={fit(slot.text, isTall ? 70 : size === '1x1' ? 62 : 34, isTall ? 12 : 34)} />
          <span className="text-xs text-muted-foreground">{slot.unit}</span>
        </span>
        <span
          role="presentation"
          className={cn(
            'relative flex-none overflow-hidden rounded-full bg-muted',
            isTall ? 'w-1/3 flex-1' : 'h-3 w-full'
          )}
        >
          {share !== undefined && (
            <span
              className="absolute rounded-full transition-[width,height] duration-500 motion-reduce:transition-none"
              style={{
                // Both, so the fill starts at the track's own corner whatever the text around it is aligned to.
                left: 0,
                [isTall ? 'bottom' : 'top']: 0,
                [isTall ? 'height' : 'width']: `${share * 100}%`,
                [isTall ? 'width' : 'height']: '100%',
                background: COLORS[slot.state]
              }}
            />
          )}
        </span>
        {/* Where the alarm zones are, beside the level they are about. */}
        {marks.length > 0 && !isTall && (
          <span role="presentation" className="relative -mt-1 h-1 w-full flex-none">
            {marks.map((mark) => (
              <span
                key={`${mark.from}-${mark.to}`}
                className="absolute h-full rounded-full"
                style={{
                  left: `${mark.from * 100}%`,
                  width: `${(mark.to - mark.from) * 100}%`,
                  background: mark.color
                }}
              />
            ))}
          </span>
        )}
      </span>
    </>
  )
}

/* The dial is three quarters of a circle, open at the bottom. */
const START = 135
const SWEEP = 270
const point = (radius: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180
  return `${(50 + radius * Math.cos(radians)).toFixed(2)} ${(50 + radius * Math.sin(radians)).toFixed(2)}`
}
/** Part of the dial, between two shares of it from 0 to 1. */
const arc = (radius: number, from: number, to: number) =>
  `M ${point(radius, START + SWEEP * from)} A ${radius} ${radius} 0 ${(to - from) * SWEEP > 180 ? 1 : 0} 1 ${point(radius, START + SWEEP * to)}`

function GaugeBody({ slot, size, name }: BodyProps) {
  const isSmall = size === '1x1'
  const share = slot.scale && slot.value !== undefined ? fraction(slot.value, slot.scale) : undefined
  const marks = slot.scale ? bands(slot.zones, slot.scale) : []
  return (
    <>
      {name}
      <span className="relative min-h-0 flex-1">
        <svg viewBox="0 0 100 92" className="absolute inset-0 size-full" aria-hidden>
          <path d={arc(40, 0, 1)} fill="none" stroke="var(--muted)" strokeWidth="7" strokeLinecap="round" />
          {marks.map((mark) => (
            <path
              key={`${mark.from}-${mark.to}`}
              d={arc(47, mark.from, mark.to)}
              fill="none"
              stroke={mark.color}
              strokeWidth="2"
            />
          ))}
          {!!share && (
            <path d={arc(40, 0, share)} fill="none" stroke={COLORS[slot.state]} strokeWidth="7" strokeLinecap="round" />
          )}
          {slot.scale && !isSmall && (
            <g fill="var(--muted-foreground)" fontSize="7" textAnchor="middle">
              <text x="22" y="90">
                {slot.shown(slot.scale.lower)}
              </text>
              <text x="78" y="90">
                {slot.shown(slot.scale.upper)}
              </text>
            </g>
          )}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-[3cqh] pt-[6cqh]">
          <Value slot={slot} style={fit(slot.text, 46, isSmall ? 24 : 22)} />
          <span className="text-xs leading-none text-muted-foreground">{slot.unit}</span>
        </span>
      </span>
    </>
  )
}

const BODIES: Record<string, (props: BodyProps) => ReactNode> = { number: NumberBody, bar: BarBody, gauge: GaugeBody }
