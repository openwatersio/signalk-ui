import { useLayoutEffect, useState, type CSSProperties } from 'react'
import type { Size } from '@/home/model'
import { useGraph, type Graphed } from './history'
import { levelOf, optionsOf, type SlotData } from './slots'
import { SPANS, type Method } from './types'

/** What Signal K calls each aggregate. */
export const METHOD_NAMES: Record<Method, string> = { average: 'Average', min: 'Min', max: 'Max' }

/**
 * How each line is drawn, the first one first. They differ in their dashes and their weight, so they are told apart
 * without color: in the Night colors, which have one, and by someone who sees no difference between two.
 */
const STROKES: { width: number; dash?: string }[] = [
  { width: 2 },
  { width: 1.5, dash: '5 3' },
  { width: 1.75, dash: '0.1 3.5' },
  { width: 1.5, dash: '8 3 0.1 3' }
]
const strokeOf = (index: number) => STROKES[Math.min(index, STROKES.length - 1)]!

const ZONE_COLORS: Record<string, string> = {
  nominal: 'var(--primary)',
  alert: 'var(--warning)',
  warn: 'var(--warning)',
  alarm: 'var(--destructive)',
  emergency: 'var(--destructive)'
}

/** The size of a box, read again whenever it changes. */
function useBox() {
  const [box, setBox] = useState<HTMLElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    if (!box) return
    const measure = () => {
      const { width, height } = box.getBoundingClientRect()
      setSize((last) => (last.width === width && last.height === height ? last : { width, height }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watching = new ResizeObserver(measure)
    watching.observe(box)
    return () => watching.disconnect()
  }, [box])
  return { box: setBox, ...size }
}

/**
 * A line as an SVG path, broken wherever nothing is known. One stretch with nothing between two that have something
 * is passed over: a provider's stretches don't start where the graph's do, so one of them can fall between two.
 */
function pathOf(values: readonly (number | undefined)[], x: (index: number) => number, y: (value: number) => number) {
  let path = ''
  let isOpen = false
  values.forEach((value, index) => {
    if (value === undefined) {
      if (values[index + 1] === undefined) isOpen = false
      return
    }
    const isAlone = !isOpen && values[index + 1] === undefined && values[index + 2] === undefined
    path += `${isOpen ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}${isAlone ? 'h0.01' : ''}`
    isOpen = true
  })
  return path
}

/** The room under a line, wherever it has a value, for the shade under the first one. */
function areaOf(
  values: readonly (number | undefined)[],
  x: (index: number) => number,
  y: (value: number) => number,
  bottom: number
) {
  let path = ''
  let start: number | undefined
  values.forEach((value, index) => {
    if (value !== undefined) {
      path += `${start === undefined ? 'M' : 'L'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`
      start ??= index
    }
    if (start !== undefined && (value === undefined || index === values.length - 1)) {
      path += `V${bottom}H${x(start).toFixed(1)}Z`
      start = undefined
    }
  })
  return path
}

/** A short piece of a line as it is drawn, to say which line a number beside it is. */
function Key({ index }: { index: number }) {
  const { width, dash } = strokeOf(index)
  return (
    <svg aria-hidden width="18" height="8" className="flex-none">
      <path
        d="M1 4H17"
        fill="none"
        stroke={index ? 'var(--foreground)' : 'var(--primary)'}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap="round"
      />
    </svg>
  )
}

const clock = (at: number, span: number) =>
  span > 86_400
    ? new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' })
    : new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

interface GraphProps {
  /** The first line's slot, then the others'. */
  slots: SlotData[]
  /** How far back the definition goes, in seconds. */
  span: number
  options: Record<string, unknown>
  size: Size
  style?: CSSProperties
}

/** What a graph is asked to draw, as the lines to find the past of and how far back. */
function useLines({ slots, span: own, options }: GraphProps) {
  const span =
    optionsOf({ options } as Parameters<typeof optionsOf>[0]).span ?? (Number.isFinite(own) && own > 0 ? own : SPANS[0])
  const lines = slots.flatMap((slot) =>
    slot.path
      ? [
          {
            path: slot.path,
            source: slot.source,
            method: slot.method ?? 'average',
            isAngle: slot.zero !== undefined,
            // What was last heard isn't a reading of now.
            value: slot.isNow ? slot.value : undefined,
            past: slot.past
          }
        ]
      : []
  )
  return { span, graphed: useGraph(lines, span) }
}

/**
 * Lines over time on one axis, with the newest at the right. A small tile has the lines alone, and a large one the
 * ends of the axis, the times it runs between and the first line's alarm zones. See "Graphs" in docs/specs/widgets.md.
 */
export function Graph(props: GraphProps) {
  const { span, graphed } = useLines(props)
  const hasAxis = props.size === '2x2'
  return (
    <span style={props.style} className="flex min-h-0 min-w-0 flex-col gap-1 self-stretch">
      <Plot graphed={graphed} first={props.slots[0]} hasAxis={hasAxis} />
      {hasAxis && (
        <span className="flex flex-none justify-between text-[11px] leading-tight text-muted-foreground tabular-nums">
          <span>{clock(graphed.from, span)}</span>
          {/* The newest stretch is still going, and it ends at now. */}
          <span>{clock(Math.min(graphed.from + span * 1000, graphed.now), span)}</span>
        </span>
      )}
    </span>
  )
}

/**
 * The lines of a graph besides its first, each as a piece of the line as it is drawn, what it is and its newest
 * value. A line of the first one's own value is named for its aggregate, and any other for its value.
 */
export function Keys(props: GraphProps) {
  const { graphed } = useLines(props)
  const [first, ...others] = props.slots
  return (
    <span className="flex min-w-0 flex-none flex-wrap items-center gap-x-3 gap-y-0.5 text-xs leading-tight">
      {others.map((slot, index) => {
        const newest = graphed.lines[index + 1]?.findLast((value) => value !== undefined)
        return (
          // A graph's lines never change places, so where one is says which it is.
          <span key={index} className="flex min-w-0 items-center gap-1">
            <Key index={index + 1} />
            {/* A narrow tile has room for the line and its number. */}
            {props.size !== '1x2' && (
              <span className="truncate text-muted-foreground">
                {slot.path === first?.path ? METHOD_NAMES[slot.method ?? 'average'] : (slot.short ?? slot.name)}
              </span>
            )}
            <span className="font-semibold tabular-nums">
              {newest === undefined ? slot.text : slot.textFor(newest)}
            </span>
          </span>
        )
      })}
    </span>
  )
}

function Plot({ graphed, first, hasAxis }: { graphed: Graphed; first?: SlotData; hasAxis: boolean }) {
  const { box, width, height } = useBox()
  const known = graphed.lines.flat().filter((value) => value !== undefined)
  const [least, most] = known.length ? [Math.min(...known), Math.max(...known)] : [0, 1]
  // A line that never moves sits in the middle, with as much room around it as its own size.
  const spread = most - least || Math.abs(most) * 0.1 || 1
  const [lower, upper] = [least - spread * 0.1, most + spread * 0.1]
  const count = graphed.lines[0]?.length ?? 0
  // The widest stroke stays inside the box.
  const x = (index: number) => 1 + (index / Math.max(1, count - 1)) * (width - 2)
  const y = (value: number) => 1 + (1 - (value - lower) / (upper - lower)) * (height - 2)
  const zones = (hasAxis ? (first?.zones ?? []) : []).flatMap((zone) => {
    const color = ZONE_COLORS[levelOf(zone)]
    const [from, to] = [Math.max(lower, zone.lower ?? lower), Math.min(upper, zone.upper ?? upper)]
    return color && to > from ? [{ color, top: y(to), bottom: y(from) }] : []
  })
  return (
    <span className="flex min-h-0 flex-1 gap-1">
      <span ref={box} data-graph className="relative min-h-0 min-w-0 flex-1 border-b border-border">
        {width > 0 && height > 0 && (
          <svg aria-hidden width={width} height={height} className="absolute inset-0 overflow-hidden">
            {zones.map(({ color, top, bottom }, index) => (
              <rect key={index} x="0" y={top} width={width} height={bottom - top} fill={color} opacity="0.14" />
            ))}
            {graphed.lines[0] && (
              <path d={areaOf(graphed.lines[0], x, y, height)} fill="var(--primary)" opacity="0.1" />
            )}
            {graphed.lines.map((values, index) => {
              const { width: weight, dash } = strokeOf(index)
              return (
                <path
                  key={index}
                  data-line={index}
                  d={pathOf(values, x, y)}
                  fill="none"
                  stroke={index ? 'var(--foreground)' : 'var(--primary)'}
                  strokeWidth={weight}
                  strokeDasharray={dash}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )
            })}
          </svg>
        )}
      </span>
      {hasAxis && first && first.textFor(most) !== first.textFor(least) && (
        <span className="flex flex-none flex-col justify-between text-right text-[11px] leading-none text-muted-foreground tabular-nums">
          <span>{first.textFor(most)}</span>
          <span>{first.textFor(least)}</span>
        </span>
      )}
    </span>
  )
}
