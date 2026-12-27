import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cn } from 'cn'
import { ChevronLeft } from 'lucide-react'
import { useNavigate } from 'react-router'
import { MoreMenu } from '@/app/MoreMenu'
import { isInPhoneApp } from '@/app/phoneApp'
import { useTitle } from '@/app/title'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { Button } from '@/components/ui/button'

interface PageProps {
  /** The page's heading, which also names it in the browser's tab and history. */
  title?: string
  /** The page's name for the tab and history, where the title alone doesn't say which page it is. */
  name?: string
  /** Shown in place of the large title. It needs an `h1`. */
  heading?: ReactNode
  /** Something small beside the large title, such as a count that leads somewhere. */
  aside?: ReactNode
  /** Where Back goes when there is nothing to go back to, such as after opening a link. */
  back?: string
  /** Back always goes to `back`, one level up, wherever the last page was, as in a column view. */
  backGoesUp?: boolean
  /** Buttons for the page's most common things to do. */
  actions?: ReactNode
  /** The items in the More menu, which isn't there without any. A component that renders nothing still counts as one. */
  menu?: ReactNode
  /** Leaves only the actions in the bar, while the page is busy with one thing such as editing. */
  isBusy?: boolean
  /** Fills the screen without scrolling, for children that scroll on their own. */
  fill?: boolean
  /** Is at least as tall as the screen, for children that grow to fill it and scroll with the page when they are taller. */
  tall?: boolean
  /**
   * Puts the heading in the bar and gives the children all the room under it, for a page whose content needs the
   * height. Give it as true or false on a page that changes between the two: the children then stay the same
   * elements, so an app running in one of them isn't started over.
   */
  compact?: boolean
  /** Shown in the middle of the bar, such as tabs between the parts of the page. */
  center?: ReactNode
  /** Uses the whole width, for grids and columns. Without it, a wide screen gets wider margins around the rows. */
  wide?: boolean
  children: ReactNode
}

/**
 * The frame of every page. The bar at the top always stays: Back, actions and any More menu, or the actions alone while
 * the page is busy. The large title scrolls away with the page, and then the bar shows a small one. Children can use
 * container queries such as `@3xl:`.
 */
export function Page({
  title,
  name,
  heading,
  aside,
  back,
  backGoesUp,
  actions,
  menu,
  isBusy,
  fill: isFilled,
  tall,
  compact,
  center,
  wide,
  children
}: PageProps) {
  useTitle(name ?? title)
  const bar = useRef<HTMLDivElement>(null)
  const large = useRef<HTMLDivElement>(null)
  // Toasts go below both, and stay there while the page scrolls. See toasts.css.
  usePublishedHeight(bar, '--page-bar')
  usePublishedHeight(large, '--page-title', !compact)
  const isScrolledAway = useIsUnder(bar, large, title, compact)
  const fill = isFilled || compact
  // The phone apps have a way back from here, and a title.
  const isOpenedByApp = isInPhoneApp() && isFirstPage()
  const hasBar = !isOpenedByApp || actions || menu || center || compact
  return (
    <div
      className={cn(
        '@container px-4 md:px-8',
        fill ? 'flex h-full flex-col' : tall ? 'flex flex-1 flex-col pb-4' : 'pb-8'
      )}
    >
      <div
        ref={bar}
        className={cn(
          'sticky top-0 z-20 -mx-4 min-h-16 items-center gap-3 px-4 pt-4 md:-mx-8 md:px-8',
          // Nothing scrolls under a compact page's bar, so it has no fade, which would cover the top of what is there.
          compact ? 'pb-3' : 'page-bar pb-1',
          // The middle stays in the middle while there is room, and takes the title's room before the buttons'.
          center ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(max-content,1fr)]' : hasBar ? 'flex' : 'hidden'
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {back && !isOpenedByApp && <BackButton to={back} up={backGoesUp} />}
          {compact ? (
            <div className="min-w-0 flex-1">{heading}</div>
          ) : (
            <div
              aria-hidden
              data-slot="bar-title"
              className={cn(
                'min-w-0 flex-1 truncate px-1 text-lg font-semibold transition duration-200 motion-reduce:transition-none',
                !isScrolledAway && 'translate-y-2 opacity-0'
              )}
            >
              {title}
            </div>
          )}
        </div>
        {center && <div className="flex min-w-0 justify-center">{center}</div>}
        <div className="flex flex-none items-center justify-end gap-2">
          {actions}
          {!isBusy && <MoreMenu>{menu}</MoreMenu>}
        </div>
      </div>
      <div className={fill || wide ? 'contents' : '@3xl:px-[8cqw]'}>
        {!compact && (
          <div ref={large} className="flex items-center gap-3 pt-4 pb-4">
            {heading ??
              (title && (
                <h1 className="min-w-0 flex-1 px-1 text-[26px] leading-tight font-bold tracking-tight break-words @2xl:text-3xl">
                  {title}
                </h1>
              ))}
            {aside}
          </div>
        )}
        {fill || compact !== undefined ? (
          <div className={cn(fill ? 'min-h-0 flex-1' : tall && 'flex flex-1 flex-col')}>{children}</div>
        ) : (
          children
        )}
      </div>
    </div>
  )
}

/** Whether the heading has scrolled out of sight behind the bar. */
function useIsUnder(
  bar: RefObject<HTMLElement | null>,
  large: RefObject<HTMLElement | null>,
  title?: string,
  compact?: boolean
) {
  const [isUnder, setIsUnder] = useState(false)
  useEffect(() => {
    const heading = large.current?.querySelector('h1')
    if (!heading || !bar.current) return
    const observer = new IntersectionObserver(([entry]) => setIsUnder(!entry!.isIntersecting), {
      root: bar.current.closest('main'),
      // Reaches far below, so only leaving at the top counts.
      rootMargin: `-${bar.current.offsetHeight}px 0px 10000px`
    })
    observer.observe(heading)
    return () => observer.disconnect()
  }, [bar, large, title, compact])
  return isUnder
}

/** The router numbers the pages of a visit from 0 in the browser's history. */
const isFirstPage = () => !(history.state as { idx?: number } | null)?.idx

export function BackButton({ to, up }: { to: string; up?: boolean }) {
  const navigate = useNavigate()
  // The router numbers the pages of a visit from 0 in the browser's history. The first page keeps its number when a search
  // or signing in replaces its address, unlike its key.
  // What an app did in its frame is in the same history. `navigation` steps over it, where a browser has it.
  const goBack = () => {
    const { navigation } = window as { navigation?: { back: () => Record<'committed' | 'finished', Promise<unknown>> } }
    if (!navigation) return navigate(-1)
    const { committed, finished } = navigation.back()
    // Another move that takes its place isn't an error, and neither is staying to save what was changed.
    for (const step of [committed, finished]) step.catch(() => {})
  }
  return (
    <Button
      variant="raised"
      size="icon"
      aria-label="Back"
      onClick={() => void (up ? navigate(to) : isFirstPage() ? navigate(to, { replace: true }) : goBack())}
    >
      <ChevronLeft className="size-6" />
    </Button>
  )
}

export function Section({
  title,
  description,
  action,
  children
}: {
  title?: string
  /** A button beside the title. */
  action?: ReactNode
  description?: ReactNode
  children: ReactNode
}) {
  return (
    // The first thing under a page's title starts where any other would.
    <section className="mt-6 [div:has(h1)+&]:mt-0">
      {(title || action) && (
        <div className="mb-2 flex items-center justify-between gap-4">
          <h2 className="px-1 text-[17px] leading-6 font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {description && <div className="-mt-1 mb-3 px-1 text-sm text-muted-foreground">{description}</div>}
      {children}
    </section>
  )
}
