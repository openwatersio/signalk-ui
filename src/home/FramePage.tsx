import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cn } from 'cn'
import type { Context } from '@/widgets/slots'
import type { WidgetItem } from './model'
import { Board, ResizeHandles, Steps, useSpot, type Arranging } from './Board'
import { FrameSpotContext } from './FrameControls'
import { Panel } from './Panel'
import { AROUND_EACH, LINES, type Spacing } from './spacing'

/**
 * How a dashboard is fitted to the screen. `placed` shows it as it was arranged. A phone has no room for that: it shows
 * the first app frame, with everything else beside it as `side`, or in a panel that is pulled up over it as `panel`.
 */
export type Arrangement = 'placed' | 'side' | 'panel'

/** The arrangement for a screen with this much room for a dashboard. */
export function arrangementFor(width: number, height: number): Arrangement {
  // Narrower than this, a third of it is too little for a widget, as on a phone whose keyboard is open.
  const isWide = width > height && width >= 560
  // A phone on its side is shorter. The smallest tablets held upright, beside the menu, are this wide.
  if (height >= 480 && (isWide || width >= 600)) return 'placed'
  return isWide ? 'side' : 'panel'
}

/** The arrangement for the room beside the menu, which `box` is in. */
export const useArrangement = (box: RefObject<HTMLElement | null>) => useRoom(box, arrangementFor)

const isTaller = (width: number, height: number) => height > width
/** Whether the room beside the menu is taller than it is wide. */
export const useIsUpright = (box: RefObject<HTMLElement | null>) => useRoom(box, isTaller)

/** What `of` says of the room beside the menu. It has to be the same function each time. */
function useRoom<T>(box: RefObject<HTMLElement | null>, of: (width: number, height: number) => T) {
  // The first one counts, since every app it has room for starts. The menu can take enough of the window to change it.
  const [found, setFound] = useState(() => {
    const main = document.querySelector('main')
    return main ? of(main.clientWidth, main.clientHeight) : of(innerWidth, innerHeight)
  })
  useLayoutEffect(() => {
    const main = box.current?.closest('main')
    if (!main) return
    const measure = () => setFound(of(main.clientWidth, main.clientHeight))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(main)
    return () => observer.disconnect()
  }, [box, of])
  return found
}

/** The grid of what is beside the frame on a phone. In quarters even while there are fewer, so adding one resizes none. */
const SIDE = 'grid min-h-full grid-flow-dense grid-cols-2'
const PANEL = 'grid grid-flow-dense grid-cols-4'
export const besideFor = (arrangement: Exclude<Arrangement, 'placed'>, spacing: Spacing) =>
  arrangement === 'panel'
    ? cn(PANEL, spacing === 'loose' ? 'auto-rows-[8.25rem]' : 'auto-rows-[7.75rem]')
    : cn(SIDE, spacing === 'loose' ? 'auto-rows-[minmax(7.5rem,25cqh)]' : 'auto-rows-[minmax(7rem,25cqh)]')

// What scrolls has room around everything for what hangs over its corners while editing.
const AROUND: Record<Arrangement, Record<Spacing, string>> = {
  placed: {
    none: '-mx-(--page-x) -mt-2 pt-2',
    tight: '-mx-(--page-x) -mt-2 px-1 pt-2 pb-1',
    loose: '-mx-(--page-x) -mt-2 p-2'
  },
  side: { none: '-mx-(--page-x)', tight: '-mx-(--page-x)', loose: '-mx-(--page-x)' },
  panel: { none: '-mx-(--page-x)', tight: '-mx-(--page-x)', loose: '-mx-(--page-x)' }
}
/** The frame on a phone on its side, with half the space before what is beside it, which has the other half. */
const FRAME: Record<Spacing, string> = { none: '', tight: 'mt-1 mr-1 mb-2 ml-2', loose: 'mt-2 mr-2 mb-4 ml-4' }
const ALONE: Record<Spacing, string> = { none: '', tight: 'mr-2', loose: 'mr-4' }
const BESIDE: Record<Spacing, string> = { none: '', tight: '-mt-2 -ml-1 px-1 pt-2 pb-1', loose: '-mt-2 -ml-2 p-2' }

export interface FrameShown {
  id: string
  /** Package name. Another app in the same frame starts afresh. */
  app: string
  frame: ReactNode
  /** Drawn over the frame, for arranging it. */
  controls?: ReactNode
}

interface FramePageProps {
  /** The dashboard's id. */
  on: string
  /** Hidden, the apps keep running but draw nothing, so coming back to them is instant. */
  isShown: boolean
  /** In the order they are arranged in. */
  frames: FrameShown[]
  arrangement: Arrangement
  spacing: Spacing
  /** Where everything is, on a screen that shows it as it was arranged. */
  arranging?: Arranging
  /** The widgets whose main values show while the panel is closed. */
  summary: WidgetItem[]
  context: Context
  isEditing: boolean
  /** Everything but the frames. */
  children?: ReactNode
}

/**
 * One app frame. Hidden, it keeps the size it had. An app that was given no room at all could come back changed, as a
 * chart does in another place. Nor is it drawn, or the browser would go on asking it for every frame, which keeps a chart as
 * busy as in view. Its stream and timers go on. A sound of its own may not be heard: the CSS Containment draft has a
 * browser silence media in a frame hidden this way. Notifications sound from this page, which is not hidden. The style is
 * on the iframe itself, since on the box around it Chrome goes on asking some apps, Binnacle and Skip among them.
 */
function Frame({
  id,
  isShown,
  isPlaced,
  isSetIn,
  children,
  controls
}: {
  id: string
  isShown: boolean
  isPlaced: boolean
  isSetIn: boolean
  children: ReactNode
  controls?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number }>()
  const { setNodeRef, style, className, listeners, isDragging } = useSpot(id)
  useLayoutEffect(() => {
    if (!isShown) return
    const element = box.current!
    const observer = new ResizeObserver(() => setSize({ width: element.offsetWidth, height: element.offsetHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [isShown])
  return (
    <div
      ref={(element) => {
        box.current = element
        setNodeRef(element)
      }}
      style={isShown ? style : size}
      className={cn(
        isPlaced && AROUND_EACH,
        isSetIn && LINES,
        isShown
          ? isPlaced
            ? className
            : 'absolute inset-0'
          : 'invisible absolute [&_iframe]:[content-visibility:hidden]'
      )}
    >
      <div
        className={cn(
          'size-full',
          isSetIn &&
            'overflow-hidden rounded-xl shadow-card in-data-[spacing=none]:rounded-none in-data-[spacing=none]:shadow-none'
        )}
      >
        {children}
      </div>
      <FrameSpotContext
        value={
          isPlaced ? { listeners, isDragging, moves: <Steps id={id} />, handles: <ResizeHandles id={id} /> } : undefined
        }
      >
        {controls}
      </FrameSpotContext>
    </div>
  )
}

const keyOf = ({ id, app }: FrameShown) => `${id} ${app}`

/**
 * A page with app frames, in an arrangement that suits the screen. A frame that is moved in the document starts over, so
 * each is the same element in every arrangement and while hidden.
 */
export function FramePage({
  on,
  isShown,
  frames,
  arrangement,
  spacing,
  arranging,
  summary,
  context,
  isEditing,
  children
}: FramePageProps) {
  const isPanel = arrangement === 'panel'
  const isPlaced = arrangement === 'placed'
  const box = useRef<HTMLDivElement>(null)
  const fitting = isPlaced ? frames : frames.slice(0, 1)
  // One that has been shown keeps running when the screen is turned and has no room for it.
  const [started, setStarted] = useState<string[]>([])
  const fresh = isShown ? fitting.map(keyOf).filter((key) => !started.includes(key)) : []
  if (fresh.length) setStarted([...started, ...fresh])
  // In the order they started, which stays the same in the document whatever order they are shown in later.
  const running = started.flatMap((key) => frames.find((each) => keyOf(each) === key) ?? [])
  return (
    <div data-spacing={spacing} className={cn('flex flex-col', isShown ? 'h-full' : 'invisible h-0 overflow-hidden')}>
      <div
        className={cn(
          'flex min-h-0 flex-1',
          AROUND[arrangement][spacing],
          // It scrolls only on a screen too short for it.
          isPlaced && 'flex-col overflow-x-hidden overflow-y-auto',
          isPanel && 'flex-col'
        )}
      >
        <Board
          box={box}
          arranging={isShown ? arranging : undefined}
          // Less than beside no app, so a chart doesn't scroll on the shortest screen that has places, 480 px.
          least={4.7}
          className={cn(
            'min-w-0',
            isPlaced && 'flex-1 shrink-0',
            // Two thirds, with the rest beside it.
            arrangement === 'side' && cn('min-h-0 flex-[2]', FRAME[spacing], !children && ALONE[spacing]),
            isPanel && 'min-h-0 flex-1'
          )}
        >
          {running.map((one) => {
            const { id, frame, controls } = one
            const isFitted = isShown && fitting.includes(one)
            return (
              <Frame
                key={keyOf(one)}
                id={id}
                isShown={isFitted}
                isPlaced={isPlaced}
                isSetIn={!isPanel}
                controls={isFitted && controls}
              >
                {frame}
              </Frame>
            )
          })}
          {isShown && isPlaced && children}
        </Board>
        {isShown &&
          !isPlaced &&
          !!children &&
          (isPanel ? (
            <Panel key={on} on={on} over={box} summary={summary} context={context} isEditing={isEditing}>
              {children}
            </Panel>
          ) : (
            <div className={cn('[container-type:size] flex min-w-0 flex-1 flex-col overflow-y-auto', BESIDE[spacing])}>
              {children}
            </div>
          ))}
      </div>
    </div>
  )
}
