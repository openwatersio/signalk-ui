import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cn } from 'cn'
import { ChevronLeft } from 'lucide-react'
import { useNavigate } from 'react-router'
import { lastDashboard } from '@/app/lastDashboard'
import { MoreMenu } from '@/app/MoreMenu'
import { NotificationsBell } from '@/app/Notifications'
import { isInPhoneApp } from '@/app/phoneApp'
import { useIsNarrow } from '@/app/phoneSize'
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
  /** Puts the heading in the bar like `compact`, for a page that scrolls. */
  inBar?: boolean
  /** A dashboard, which has the main menu under it on a phone. Every other page has Back there. */
  isDashboard?: boolean
  /** Leaves out the bell in a phone's corner, for a bar that needs the room. */
  hidesBell?: boolean
  /** Uses the whole width, for grids and columns. Without it, a wide screen gets wider margins around the rows. */
  wide?: boolean
  /** Keeps a phone's margins on every screen, for content that goes nearer the edges than the margins are. */
  narrow?: boolean
  children: ReactNode
}

/**
 * The frame of every page. The bar at the top always stays: Back, actions, any More menu, and on a phone the bell. The large title scrolls away with the page, and then the bar shows a small one. Children can use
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
  fill: isFilled,
  tall,
  compact,
  inBar,
  isDashboard,
  hidesBell,
  wide,
  narrow,
  children
}: PageProps) {
  useTitle(name ?? title)
  const bar = useRef<HTMLDivElement>(null)
  const large = useRef<HTMLDivElement>(null)
  const isNarrow = useIsNarrow()
  const isInBar = compact || inBar
  // Toasts go below both, and stay there while the page scrolls. See toasts.css.
  usePublishedHeight(bar, '--page-bar')
  usePublishedHeight(large, '--page-title', !isInBar)
  const isScrolledAway = useIsUnder(bar, large, isInBar)
  const fill = isFilled || compact
  // The phone apps have a way back from here, and a title.
  const isOpenedByApp = isInPhoneApp() && isFirstPage()
  const backTo = back ?? (isNarrow && !isDashboard && !isInPhoneApp() ? lastDashboard() : undefined)
  const hasBell = isNarrow && !hidesBell && !isInPhoneApp()
  const hasBar = !isOpenedByApp || actions || menu || compact
  return (
    <div
      className={cn(
        '@container px-(--page-x) [--page-x:1rem]',
        !narrow && 'md:[--page-x:2rem]',
        fill ? 'flex h-full flex-col' : tall ? 'flex flex-1 flex-col pb-4' : 'pb-8'
      )}
    >
      <div
        ref={bar}
        data-page-bar
        className={cn(
          'sticky top-0 z-20 -mx-(--page-x) min-h-16 items-center gap-3 px-(--page-x) pt-4',
          // Nothing scrolls under a compact page's bar, so it has no fade, which would cover the top of what is there.
          isInBar ? 'pb-3' : 'pb-1',
          !compact && 'page-bar',
          hasBar ? 'flex' : 'hidden'
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {backTo && !isOpenedByApp && <BackButton to={backTo} up={backGoesUp} />}
          {isInBar ? (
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
        <div className="flex flex-none items-center justify-end gap-2">
          {actions}
          <MoreMenu>{menu}</MoreMenu>
          {hasBell && <NotificationsBell />}
        </div>
      </div>
      <div className={fill || wide ? 'contents' : '@3xl:px-[8cqw]'}>
        {!isInBar && (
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
function useIsUnder(bar: RefObject<HTMLElement | null>, large: RefObject<HTMLElement | null>, compact?: boolean) {
  const [isUnder, setIsUnder] = useState(false)
  const observer = useRef<IntersectionObserver>(undefined)
  const watched = useRef<HTMLElement>(undefined)
  useEffect(() => {
    if (!bar.current) return
    observer.current = new IntersectionObserver(([entry]) => setIsUnder(!entry!.isIntersecting), {
      root: bar.current.closest('main'),
      // Reaches far below, so only leaving at the top counts.
      rootMargin: `-${bar.current.offsetHeight}px 0px 10000px`
    })
    watched.current = undefined
    return () => observer.current?.disconnect()
  }, [bar, compact])
  // The heading is another element while it is edited.
  useEffect(() => {
    const heading = large.current?.querySelector('h1') ?? undefined
    if (heading === watched.current) return
    observer.current?.disconnect()
    if (heading) observer.current?.observe(heading)
    watched.current = heading
  })
  return isUnder
}

/** The router numbers the pages of a visit from 0 in the browser's history. */
const isFirstPage = () => !(history.state as { idx?: number } | null)?.idx

/** Back to the page before, or to `to` when there is none, or always with `up`. */
export function BackButton({ to, up }: { to: string | ReturnType<typeof lastDashboard>; up?: boolean }) {
  const navigate = useNavigate()
  const { to: address, state } = typeof to === 'string' ? { to, state: undefined } : to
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
      onClick={() =>
        void (up
          ? navigate(address, { state })
          : isFirstPage()
            ? navigate(address, { state, replace: true })
            : goBack())
      }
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
