import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cn } from 'cn'
import type { Context } from '@/widgets/slots'
import type { WidgetItem } from './model'
import { Panel } from './Panel'

/**
 * How a page led by an app frame is fitted to the screen: `side` has the widgets beside the frame, `stacked` has them under
 * it, and `panel` has them in a panel that is pulled up over it.
 */
export type Arrangement = 'side' | 'stacked' | 'panel'

/** The arrangement for a screen with this much room for a page. */
export function arrangementFor(width: number, height: number): Arrangement {
  // Narrower than this, a third of it is too little for a widget, as on a phone whose keyboard is open.
  if (width > height && width >= 560) return 'side'
  // Down to the smallest tablets held upright, beside the menu.
  return width >= 600 ? 'stacked' : 'panel'
}

/** The arrangement for the room beside the menu, which `box` is in. */
export function useArrangement(box: RefObject<HTMLElement | null>) {
  const [arrangement, setArrangement] = useState(() => arrangementFor(innerWidth, innerHeight))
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

/** The grid of what is beside the frame. Sizes count here as on any page. */
export const BESIDE: Record<Arrangement, string> = {
  // In quarters even while there are fewer, so another that is added changes the size of none until there are more.
  side: 'grid min-h-full grid-flow-dense auto-rows-[minmax(7rem,calc((100cqh-0.75rem)/4))] grid-cols-2 gap-1',
  stacked: 'grid grid-flow-dense auto-rows-[9rem] grid-cols-8 gap-1',
  panel: 'grid grid-flow-dense auto-rows-[7.75rem] grid-cols-4 gap-1'
}

interface FramePageProps {
  /** Hidden, the app keeps running, so coming back to it is instant. */
  isShown: boolean
  /** The frame that leads the page. */
  frame: ReactNode
  /** Drawn over the frame, for arranging it. */
  controls?: ReactNode
  arrangement: Arrangement
  /** Which side the page comes in from. */
  enter?: string
  /** Shown over the frame, such as the field that names the page. */
  above?: ReactNode
  /** The widgets whose main values show while the panel is closed. */
  summary: WidgetItem[]
  context: Context
  isEditing: boolean
  /** What stays under the panel, open or closed, and under a frame with nothing beside it. */
  foot?: ReactNode
  /** Everything beside the frame. With nothing, the frame has the whole page. */
  children?: ReactNode
}

/**
 * A page led by an app frame, in an arrangement that suits the screen. A frame that is moved in the document starts over,
 * so it is the same element in every arrangement and while hidden.
 */
export function FramePage({
  isShown,
  frame,
  controls,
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
  // Hidden, it keeps the size it had. An app that was given no room at all could come back changed, as a chart does in another place.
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
          style={isShown ? undefined : { ...size, flex: 'none' }}
          className={cn(
            'relative min-h-0 min-w-0',
            // Twelve columns, of which the frame has eight.
            arrangement === 'side' ? 'flex-[2]' : 'flex-1',
            // Set in as far as the widgets are in their places, so their edges line up.
            !isPanel && 'm-1'
          )}
        >
          <div className={cn('size-full', !isPanel && 'overflow-hidden rounded-xl shadow-card')}>{frame}</div>
          {controls}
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
