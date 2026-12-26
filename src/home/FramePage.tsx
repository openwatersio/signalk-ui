import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { cn } from 'cn'
import type { Context } from '@/widgets/slots'
import type { WidgetItem } from './model'
import { Panel } from './Panel'

/**
 * How a page with app frames is fitted to the screen: `side` has the widgets beside the frames, `stacked` has them under
 * them, and `panel` has them in a panel that is pulled up over the first frame.
 */
export type Arrangement = 'side' | 'stacked' | 'panel'

/** The arrangement for a screen with this much room for a page. */
export function arrangementFor(width: number, height: number): Arrangement {
  // Narrower than this, a third of it is too little for a widget, as on a phone whose keyboard is open.
  if (width > height && width >= 560) return 'side'
  // Down to the smallest tablets held upright, beside the menu.
  return width >= 600 ? 'stacked' : 'panel'
}

/** Whether a screen has room for only the first of several frames: a phone, held either way. */
export const hasOneFrameIn = (width: number, height: number) =>
  height < 480 || arrangementFor(width, height) === 'panel'

/** The arrangement for the room beside the menu, which `box` is in, and whether it has room for only one frame. */
export function useArrangement(box: RefObject<HTMLElement | null>) {
  const [arrangement, setArrangement] = useState(() => arrangementFor(innerWidth, innerHeight))
  const [hasOneFrame, setHasOneFrame] = useState(() => hasOneFrameIn(innerWidth, innerHeight))
  useLayoutEffect(() => {
    const main = box.current?.closest('main')
    if (!main) return
    const measure = () => {
      setArrangement(arrangementFor(main.clientWidth, main.clientHeight))
      setHasOneFrame(hasOneFrameIn(main.clientWidth, main.clientHeight))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(main)
    return () => observer.disconnect()
  }, [box])
  return { arrangement, hasOneFrame }
}

/** The grid of what is beside the frames. Sizes count here as on any page. */
export const BESIDE: Record<Arrangement, string> = {
  // In quarters even while there are fewer, so another that is added changes the size of none until there are more.
  side: 'grid min-h-full grid-flow-dense auto-rows-[minmax(7rem,calc((100cqh-0.75rem)/4))] grid-cols-2 gap-1',
  stacked: 'grid grid-flow-dense auto-rows-[9rem] grid-cols-8 gap-1',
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
  /** There is room for only the first. */
  hasOneFrame: boolean
  arrangement: Arrangement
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
  /** Everything beside the frames. With nothing, they have the whole page. */
  children?: ReactNode
}

/**
 * One app frame. Hidden, it keeps the size it had. An app that was given no room at all could come back changed, as a
 * chart does in another place.
 */
function Frame({
  isShown,
  isSetIn,
  style,
  children,
  controls
}: {
  isShown: boolean
  isSetIn: boolean
  style?: CSSProperties
  children: ReactNode
  controls?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number }>()
  useLayoutEffect(() => {
    if (!isShown) return
    const element = box.current!
    const observer = new ResizeObserver(() => setSize({ width: element.offsetWidth, height: element.offsetHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [isShown])
  return (
    <div
      ref={box}
      style={isShown ? style : size}
      className={cn('min-h-0 min-w-0', isShown ? 'relative' : 'invisible absolute')}
    >
      <div className={cn('size-full', isSetIn && 'overflow-hidden rounded-xl shadow-card')}>{children}</div>
      {controls}
    </div>
  )
}

const keyOf = ({ id, app }: FrameShown) => `${id} ${app}`

/** Two to a row. The last of an odd number has a row to itself, so three are two side by side and one across the bottom. */
const placeOf = (index: number, count: number): CSSProperties => ({
  order: index,
  gridColumn: count % 2 && index === count - 1 ? 'span 2' : undefined
})

/**
 * A page with app frames, in an arrangement that suits the screen. A frame that is moved in the document starts over, so
 * each is the same element in every arrangement and while hidden.
 */
export function FramePage({
  isShown,
  frames,
  hasOneFrame,
  arrangement,
  enter,
  above,
  summary,
  context,
  isEditing,
  foot,
  children
}: FramePageProps) {
  const isPanel = arrangement === 'panel'
  const box = useRef<HTMLDivElement>(null)
  const fitting = hasOneFrame ? frames.slice(0, 1) : frames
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
          arrangement !== 'side' && 'flex-col',
          !isPanel && 'gap-2 pb-4 md:pb-6',
          isPanel && '-mx-4 md:-mx-8'
        )}
      >
        <div
          ref={box}
          className={cn(
            // Read and tabbed through as they are placed, in browsers that can.
            'relative grid min-h-0 min-w-0 auto-rows-fr grid-cols-2 [reading-flow:grid-order]',
            // Twelve columns, of which the frames have eight.
            arrangement === 'side' ? 'flex-[2]' : 'flex-1',
            // Set in as far as the widgets are in their places, so their edges line up.
            !isPanel && 'm-1 gap-3'
          )}
        >
          {running.map((one) => {
            const { frame, controls } = one
            const index = fitting.indexOf(one)
            const isFitted = isShown && index >= 0
            return (
              <Frame
                key={keyOf(one)}
                isShown={isFitted}
                isSetIn={!isPanel}
                style={placeOf(index, fitting.length)}
                controls={isFitted && controls}
              >
                {frame}
              </Frame>
            )
          })}
        </div>
        {isShown &&
          !!children &&
          (isPanel ? (
            <Panel over={box} summary={summary} context={context} isEditing={isEditing} foot={foot}>
              {children}
            </Panel>
          ) : (
            <div
              className={cn(
                // Room around the widgets for what hangs over their corners while editing.
                '-m-2 flex min-w-0 flex-col overflow-y-auto p-2',
                arrangement === 'side' ? '[container-type:size] flex-1' : 'max-h-[45%] flex-none'
              )}
            >
              {children}
            </div>
          ))}
      </div>
      {isShown && !children && <div className="flex flex-none flex-col items-center">{foot}</div>}
    </div>
  )
}
