import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cn } from 'cn'
import type { Context } from '@/widgets/slots'
import type { WidgetItem } from './model'
import { Board, ResizeHandles, Steps, useSpot, type Arranging } from './Board'
import { FrameSpotContext } from './FrameControls'
import { Panel } from './Panel'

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
export function useArrangement(box: RefObject<HTMLElement | null>) {
  // The first one counts, since every app it has room for starts. The menu can take enough of the window to change it.
  const [arrangement, setArrangement] = useState(() => {
    const main = document.querySelector('main')
    return main ? arrangementFor(main.clientWidth, main.clientHeight) : arrangementFor(innerWidth, innerHeight)
  })
  useLayoutEffect(() => {
    const main = box.current?.closest('main')
    if (!main) return
    const measure = () => setArrangement(arrangementFor(main.clientWidth, main.clientHeight))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(main)
    return () => observer.disconnect()
  }, [box])
  return arrangement
}

/** The grid of what is beside the frame on a phone. */
export const BESIDE: Record<Exclude<Arrangement, 'placed'>, string> = {
  // In quarters even while there are fewer, so another that is added changes the size of none until there are more.
  side: 'grid min-h-full grid-flow-dense auto-rows-[minmax(7rem,calc((100cqh-0.75rem)/4))] grid-cols-2 gap-1',
  panel: 'grid grid-flow-dense auto-rows-[7.75rem] grid-cols-4 gap-1'
}

export interface FrameShown {
  id: string
  /** Package name. Another app in the same frame starts afresh. */
  app: string
  frame: ReactNode
  /** Drawn over the frame, for arranging it. */
  controls?: ReactNode
}

interface FramePageProps {
  /** Hidden, the apps keep running, so coming back to them is instant. */
  isShown: boolean
  /** In the order they are arranged in. */
  frames: FrameShown[]
  arrangement: Arrangement
  /** Where everything is, on a screen that shows it as it was arranged. */
  arranging?: Arranging
  /** Which side the page comes in from. */
  enter?: string
  /** Shown over the frames, such as the field that names the page. */
  above?: ReactNode
  /** The widgets whose main values show while the panel is closed. */
  summary: WidgetItem[]
  context: Context
  isEditing: boolean
  /** What stays under the panel, open or closed, and under frames with nothing beside it. */
  foot?: ReactNode
  /** Everything but the frames. */
  children?: ReactNode
}

/**
 * One app frame. Hidden, it keeps the size it had. An app that was given no room at all could come back changed, as a
 * chart does in another place.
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
      className={cn(isPlaced && 'p-1', isShown ? (isPlaced ? className : 'absolute inset-0') : 'invisible absolute')}
    >
      <div className={cn('size-full', isSetIn && 'overflow-hidden rounded-xl shadow-card')}>{children}</div>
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
  isShown,
  frames,
  arrangement,
  arranging,
  enter,
  above,
  summary,
  context,
  isEditing,
  foot,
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
    <div
      className={cn(
        'flex flex-col motion-reduce:animate-none',
        isShown ? 'h-full' : 'invisible h-0 overflow-hidden',
        isShown && enter
      )}
    >
      {above}
      <div
        className={cn(
          'flex min-h-0 flex-1',
          // Room around everything for what hangs over its corners while editing. It scrolls only on a screen too short for it.
          isPlaced && '-mx-2 -mt-2 flex-col overflow-x-hidden overflow-y-auto p-2',
          arrangement === 'side' && 'gap-2 pb-4 md:pb-6',
          isPanel && '-mx-4 flex-col md:-mx-8'
        )}
      >
        <Board
          box={box}
          arranging={isShown ? arranging : undefined}
          least={1.75}
          className={cn(
            'min-w-0',
            isPlaced && 'flex-1 shrink-0',
            // Two thirds, with the rest beside it.
            arrangement === 'side' && 'm-1 min-h-0 flex-[2]',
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
            <Panel over={box} summary={summary} context={context} isEditing={isEditing} foot={foot}>
              {children}
            </Panel>
          ) : (
            <div
              className={cn(
                // Room around the widgets for what hangs over their corners while editing.
                '[container-type:size] -m-2 flex min-w-0 flex-1 flex-col overflow-y-auto p-2'
              )}
            >
              {children}
            </div>
          ))}
      </div>
      {isShown && (isPlaced || !children) && <div className="flex flex-none flex-col items-center">{foot}</div>}
    </div>
  )
}
