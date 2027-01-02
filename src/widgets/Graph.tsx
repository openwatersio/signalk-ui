import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { cn } from 'cn'
import { Sided } from '@/components/Sided'
import type { Side } from '@/data/angles'
import type { Size } from '@/home/model'
import { canMove, glide } from '@/lib/glide'
import { between, type Scene } from './between'
import { bandOf, pathOf, shapeOf, type Axis, type Drawn, type Place } from './curve'
import { POINTS, useGraph } from './history'
import { optionsOf, type SlotData, type State } from './slots'
import { DEFAULT_SPAN } from './fields'

/**
 * How each line is drawn, the first one first. The first is the one that matters, and the others are quiet beside it.
 * They are solid, dashed and dotted, so they are told apart without color: in the Night colors, which have one, and by
 * someone who sees no difference between two.
 */
const STROKES: { width: number; dash?: string }[] = [
  { width: 2.75 },
  { width: 1.5, dash: '2 4' },
  { width: 1.75, dash: '0.1 4' }
]
const strokeOf = (index: number) => STROKES[Math.min(index, STROKES.length - 1)]!
const QUIET = 'var(--muted-foreground)'

/** The color of a value that is in an alarm zone now, as on a bar and a dial. */
const ALARMS: Partial<Record<State, string>> = {
  alert: 'var(--warning)',
  warn: 'var(--warning)',
  alarm: 'var(--destructive)',
  emergency: 'var(--destructive)'
}
const colorOf = (slot: SlotData | undefined, index: number) =>
  index ? QUIET : (ALARMS[slot?.state ?? 'normal'] ?? 'var(--primary)')

/** How far apart a line's points are drawn, in pixels. Closer together, every small change is a jag. */
const APART = 5
/** Room at the edges for half of the widest stroke, and for the dot at now. */
const EDGE = 4
/** The height of a line's name and number, and the width they have beside the lines. */
const LABEL = { height: 27, width: 58 }
const SMALL = 'text-[11px] leading-none text-muted-foreground tabular-nums'

/** The size of a box, read again whenever it changes. */
function useBox() {
  const [box, setBox] = useState<HTMLElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    if (!box) return
    const measure = () => {
      // The room before a picture in the settings is scaled down, since the lines are scaled with it.
      const { offsetWidth: width, offsetHeight: height } = box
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

/** A short piece of a line as it is drawn, to say which line a number beside it is. */
function Key({ index }: { index: number }) {
  const { width, dash } = strokeOf(index)
  return (
    <svg aria-hidden width="14" height="8" className="flex-none">
      <path d="M1 4H13" fill="none" stroke={QUIET} strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" />
    </svg>
  )
}

const clock = (at: number, span: number) =>
  span > 86_400
    ? new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' })
    : new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

const nameOf = (slot: SlotData) => slot.short ?? slot.name

/** A slot's newest number, with the color of an alarm zone it is in. */
function Newest({ slot }: { slot: SlotData }) {
  return (
    <span className="font-semibold tabular-nums" style={{ color: ALARMS[slot.state] }}>
      {slot.text}
      {slot.side && <span className="sr-only"> {slot.side}</span>}
    </span>
  )
}

/** The lines of a graph besides its first, each as a piece of the line as it is drawn, its name and its newest number. */
export function Keys({ slots, size }: { slots: SlotData[]; size: Size }) {
  return (
    <span className="flex min-w-0 flex-col justify-center gap-0.5 text-xs leading-tight">
      {slots.slice(1).map((slot, index) => (
        // A graph's lines never change places, so where one is says which it is.
        <span key={index} className="flex min-w-0 items-center gap-1">
          <Key index={index + 1} />
          {/* A narrow tile has room for the line and its number. */}
          {size !== '1x2' && <span className="truncate text-muted-foreground">{nameOf(slot)}</span>}
          <Newest slot={slot} />
        </span>
      ))}
    </span>
  )
}

interface GraphProps {
  /** The first line's slot, then the others'. */
  slots: SlotData[]
  /** How far back the definition goes, in seconds. */
  span: number
  /** Time runs up, with now at the top, and values run across. */
  isVertical: boolean
  options: Record<string, unknown>
  size: Size
  style?: CSSProperties
}

/**
 * Lines over time on one axis, with now at the right or at the top. The first has the least and the most it went to
 * shaded around it. A small tile has the lines alone, and a large one the times they run between, and the names of the
 * lines or the ends of the axis. See "Graphs" in docs/specs/widgets.md.
 */
export function Graph({ slots, span: own, isVertical, options, size, style }: GraphProps) {
  const span =
    optionsOf({ options } as Parameters<typeof optionsOf>[0]).span ??
    (Number.isFinite(own) && own > 0 ? own : DEFAULT_SPAN)
  const drawn = slots.filter(({ path }) => path)
  const [first] = drawn
  const isAngle = first?.zero !== undefined
  const { from, step, now, lines } = useGraph(
    drawn.map(({ path, source, isNow, value, past }) => ({
      path: path!,
      source,
      isAngle,
      // What was last heard isn't a reading of now.
      value: isNow ? value : undefined,
      past
    })),
    span
  )
  const { box, width, height } = useBox()
  const [long, across] = isVertical ? [height, width] : [width, height]
  const per = Math.max(1, Math.round((POINTS * APART) / Math.max(1, long)))
  const shape = shapeOf(lines, { from, step, per, isAngle, isSided: first?.isSided })
  const { axis } = shape
  const key = [
    ...drawn.map(({ path, source }) => `${path}|${source}`),
    first?.zero,
    first?.isSided,
    span,
    per,
    width,
    height,
    isVertical
  ].join()
  const scene: Scene = { key, from, step, per, isAngle, ...shape }
  const placeOn =
    (axis: Axis): Place =>
    (at, value) => {
      const time = EDGE + (at / (POINTS - 1)) * (long - 2 * EDGE)
      const share = (value - axis.lower) / (axis.upper - axis.lower)
      const level = EDGE + share * (across - 2 * EDGE)
      if (!isVertical) return [time, height - level]
      return [axis.isTurned ? width - level : level, height - time]
    }
  const start = clock(from, span)
  // The newest stretch is still going, and it ends at now.
  const end = clock(Math.min(from + span * 1000, now), span)
  const hasAxis = size === '2x2'
  const hasNames = hasAxis && !isVertical && drawn.length > 1
  const { ref, marks } = useGlide<HTMLSpanElement>(scene, { placeOn, width, height, isVertical, hasNames })
  const plot = (
    <span ref={box} data-graph={isVertical ? 'vertical' : 'horizontal'} className="relative min-h-0 min-w-0 flex-1">
      {width > 0 && height > 0 && <Lines {...{ slots: drawn, marks, width, height }} />}
    </span>
  )
  if (!hasAxis)
    return (
      <span ref={ref} style={style} className="flex min-h-0 min-w-0 flex-col self-stretch">
        {plot}
      </span>
    )
  if (isVertical)
    return (
      <span ref={ref} style={style} className="flex min-h-0 min-w-0 gap-1.5 self-stretch">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          {first && <Ends slot={first} axis={axis} isAcross />}
          {plot}
        </span>
        {/* Level with the lines, under the ends of the axis. */}
        <span className={cn(SMALL, 'flex flex-none flex-col justify-between pt-[15px] text-right')}>
          <span>{end}</span>
          <span>{start}</span>
        </span>
      </span>
    )
  return (
    <span ref={ref} style={style} className="flex min-h-0 min-w-0 flex-col gap-1 self-stretch">
      <span className="flex min-h-0 flex-1 gap-1">
        {plot}
        {hasNames ? <Names slots={drawn} marks={marks} /> : first && <Ends slot={first} axis={axis} />}
      </span>
      <span className={cn(SMALL, 'flex flex-none justify-between')} style={{ marginRight: hasNames ? LABEL.width : 0 }}>
        <span>{start}</span>
        <span>{end}</span>
      </span>
    </span>
  )
}

interface Room {
  placeOn: (axis: Axis) => Place
  width: number
  height: number
  isVertical: boolean
  /** Whether each line's name is beside where it ends. */
  hasNames: boolean
}

/** Every attribute of the drawing that a reading moves, by what finds the element it is on. */
type Marks = Record<string, Record<string, string>>
const MIDDLE = '[data-middle]'
const RANGE = '[data-range]'
const lineAt = (index: number) => `[data-line="${index}"]`
const nowAt = (index: number) => `[data-now="${index}"]`
const nameAt = (index: number) => `[data-name="${index}"]`

function marksOf({ lines, axis }: Scene, { placeOn, width, height, isVertical, hasNames }: Room) {
  const place = placeOn(axis)
  const marks: Marks = {}
  if (axis.middle !== undefined) {
    const [x, y] = place(0, axis.middle)
    marks[MIDDLE] = { d: isVertical ? `M${x.toFixed(1)} 0V${height}` : `M0 ${y.toFixed(1)}H${width}` }
  }
  if (lines[0]) marks[RANGE] = { d: bandOf(lines[0], place) }
  lines.forEach((line, index) => {
    marks[lineAt(index)] = { d: pathOf(line, place) }
    const newest = line.at(-1)?.at(-1)
    if (newest?.at !== POINTS - 1) return
    const [x, y] = place(newest.at, newest.value)
    marks[nowAt(index)] = { cx: x.toFixed(1), cy: y.toFixed(1) }
  })
  if (hasNames)
    topsOf(lines, place, height).forEach((top, index) => {
      marks[nameAt(index)] = { translate: `0 ${top.toFixed(1)}px` }
    })
  return marks
}

/**
 * Takes the drawing from where it is to each new reading. React draws where it ends, and the frames until then are
 * written straight to the elements, so a glide renders nothing.
 */
function useGlide<Root extends HTMLElement>(scene: Scene, room: Room) {
  const ref = useRef<Root>(null)
  const marks = marksOf(scene, room)
  const last = useRef<{ target: string; shown: Scene; stop?: () => void }>(undefined)
  useLayoutEffect(() => {
    const target = JSON.stringify([scene.key, scene.from, marks])
    if (last.current?.target === target) return
    last.current?.stop?.()
    const frameAt = canMove() ? between(last.current?.shown, scene) : undefined
    const show = (shown: Scene) => {
      last.current!.shown = shown
      for (const [mark, attributes] of Object.entries(shown === scene ? marks : marksOf(shown, room))) {
        const element = ref.current?.querySelector(mark)
        for (const [name, value] of Object.entries(attributes))
          if (element instanceof HTMLElement) element.style.setProperty(name, value)
          else element?.setAttribute(name, value)
      }
    }
    last.current = { target, shown: scene }
    show(frameAt ? frameAt(0) : scene)
    if (frameAt) last.current.stop = glide((share) => show(frameAt(share)))
  })
  useLayoutEffect(() => () => last.current?.stop?.(), [])
  return { ref, marks }
}

interface LinesProps {
  slots: SlotData[]
  marks: Marks
  width: number
  height: number
}

function Lines({ slots, marks, width, height }: LinesProps) {
  return (
    <svg aria-hidden width={width} height={height} className="absolute inset-0 overflow-visible">
      {marks[MIDDLE] && <path data-middle {...marks[MIDDLE]} stroke={QUIET} opacity="0.4" />}
      {marks[RANGE] && <path data-range {...marks[RANGE]} fill={colorOf(slots[0], 0)} opacity="0.16" />}
      {/* The first one last, so it is over the others. */}
      {slots
        .map((slot, index) => {
          const { width: weight, dash } = strokeOf(index)
          const color = colorOf(slot, index)
          const now = marks[nowAt(index)]
          return (
            <g key={index}>
              <path
                data-line={index}
                {...marks[lineAt(index)]}
                fill="none"
                stroke={color}
                strokeWidth={weight}
                strokeDasharray={dash}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {now && <circle data-now={index} {...now} r={index ? 3 : 3.75} fill={color} />}
            </g>
          )
        })
        .reverse()}
    </svg>
  )
}

/** The numbers at the ends of the axis, and at its middle when that is dead ahead or astern. */
function Ends({ slot, axis, isAcross }: { slot: SlotData; axis: Axis; isAcross?: boolean }) {
  const [least, most] = axis.ends
  const say = (value: number) => {
    // An angle that has gone on past a full turn reads as what it is.
    const turned = slot.zero && !slot.isSided ? value - 2 * Math.PI * Math.floor(value / (2 * Math.PI)) : value
    const text = slot.textFor(turned)
    if (!slot.isSided) return text
    const across = Math.sin(value)
    const side: Side | undefined = Math.abs(across) < 0.01 ? undefined : across > 0 ? 'starboard' : 'port'
    return <Sided side={side}>{text}</Sided>
  }
  if (slot.textFor(most) === slot.textFor(least) && axis.middle === undefined) return null
  const ends = [say(least), ...(axis.middle === undefined ? [] : [say(axis.middle)]), say(most)]
  // Across it starts at the left, and up it starts at the bottom.
  const isBackward = isAcross ? axis.isTurned : true
  return (
    <span
      className={cn(
        SMALL,
        'flex flex-none justify-between',
        isAcross ? 'flex-row' : 'flex-col items-end',
        // The chevrons' room would take the numbers off the ends.
        slot.isSided && (isAcross ? '-mx-1' : '-mr-1')
      )}
    >
      {(isBackward ? ends.reverse() : ends).map((each, index) => (
        <span key={index}>{each}</span>
      ))}
    </span>
  )
}

/** How far down each line's name is: beside where the line ends, moved apart where two end together. */
function topsOf(lines: Drawn[], place: Place, height: number) {
  const tall = Math.min(LABEL.height, height / lines.length)
  const wanted = lines.map((line) => {
    const newest = line.at(-1)?.at(-1)
    return { top: (newest ? place(newest.at, newest.value)[1] : height / 2) - LABEL.height / 2 }
  })
  const placed = wanted.toSorted((a, b) => a.top - b.top)
  let free = 0
  for (const each of placed) {
    each.top = Math.max(free, each.top)
    free = each.top + tall
  }
  // What was moved past the bottom moves back up, and so does what it then touches.
  let floor = height
  for (const each of placed.toReversed()) {
    each.top = Math.min(each.top, floor - tall)
    floor = each.top
  }
  return wanted.map(({ top }) => top)
}

/** Each line's name and number, which move with where it ends. */
function Names({ slots, marks }: Pick<LinesProps, 'slots' | 'marks'>) {
  return (
    <span className="relative flex-none" style={{ width: LABEL.width - 4 }}>
      {slots.map((slot, index) => (
        <span
          key={index}
          data-name={index}
          className="absolute inset-x-0 top-0 flex flex-col text-xs leading-none"
          style={marks[nameAt(index)]}
        >
          <span className="truncate pb-0.5 text-[11px] text-muted-foreground">{nameOf(slot)}</span>
          <Newest slot={slot} />
        </span>
      ))}
    </span>
  )
}
