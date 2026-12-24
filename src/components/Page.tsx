import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cn } from 'cn'
import { ChevronLeft } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'
import { MoreMenu } from '@/app/MoreMenu'
import { Button } from '@/components/ui/button'

interface PageProps {
  title?: string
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
  /** Something to know wherever on the page someone is, under the bar and staying with it. */
  notice?: ReactNode
  /** Leaves only the actions in the bar, while the page is busy with one thing such as editing. */
  isBusy?: boolean
  /** Fills the screen without scrolling, for children that scroll on their own. */
  fill?: boolean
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
  heading,
  aside,
  back,
  backGoesUp,
  actions,
  menu,
  notice,
  isBusy,
  fill,
  center,
  wide,
  children
}: PageProps) {
  const bar = useRef<HTMLDivElement>(null)
  const large = useRef<HTMLDivElement>(null)
  const isScrolledAway = useIsUnder(bar, large, title, !!notice)
  return (
    <div className={cn('@container px-4 md:px-8', fill ? 'flex h-full flex-col' : 'pb-8')}>
      <div ref={bar} className="page-bar sticky top-0 z-20 -mx-4 px-4 pt-4 pb-1 md:-mx-8 md:px-8">
        <div
          className={cn(
            'min-h-11 items-center gap-3',
            // The middle stays in the middle while there is room, and takes the title's room before the buttons'.
            center ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(max-content,1fr)]' : 'flex'
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {back && <BackButton to={back} up={backGoesUp} />}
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
          </div>
          {center && <div className="flex min-w-0 justify-center">{center}</div>}
          <div className="flex flex-none items-center justify-end gap-2">
            {actions}
            {!isBusy && <MoreMenu>{menu}</MoreMenu>}
          </div>
        </div>
        {notice && (
          <div data-slot="page-notice" className="pt-3">
            {notice}
          </div>
        )}
      </div>
      <div className={fill || wide ? 'contents' : '@3xl:px-[8cqw]'}>
        <div ref={large} className="flex items-center gap-3 pt-4 pb-4">
          {heading ??
            (title && (
              <h1 className="min-w-0 flex-1 px-1 text-[26px] leading-tight font-bold tracking-tight break-words @2xl:text-3xl">
                {title}
              </h1>
            ))}
          {aside}
        </div>
        {fill ? <div className="min-h-0 flex-1">{children}</div> : children}
      </div>
    </div>
  )
}

/** Whether the heading has scrolled out of sight behind the bar. */
function useIsUnder(
  bar: RefObject<HTMLElement | null>,
  large: RefObject<HTMLElement | null>,
  title: string | undefined,
  hasNotice: boolean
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
  }, [bar, large, title, hasNotice])
  return isUnder
}

function BackButton({ to, up }: { to: string; up?: boolean }) {
  const navigate = useNavigate()
  // The first page of a visit has the key "default".
  const isFirstPage = useLocation().key === 'default'
  return (
    <Button
      variant="raised"
      size="icon"
      aria-label="Back"
      onClick={() => void (up ? navigate(to) : isFirstPage ? navigate(to, { replace: true }) : navigate(-1))}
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
    <section className="mt-6">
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
