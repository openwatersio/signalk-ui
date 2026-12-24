import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MonitorSmartphone, UserPlus, X, type LucideIcon } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { useNow } from '@/data/useBoatData'
import { dataPath } from '@/pages/DataPage'
import { useBoatNotifications, useConnectionOpens, useHasBoatNotifications } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { isPerson, requestTitle, useAccessRequests } from './AccessRequest'
import { close, idOf, NONE, track, type Lists, type Waiting } from './arrivals'
import { useAnnouncements, type Announcement } from './housekeeping'
import { inOrder, subjectOf, titleOf, URGENT_LEVELS, type BoatNotification } from './model'
import { Answers, LevelIcon, standing } from './parts'

/** Long enough to read two lines from across the cabin. */
const LEAVES_MS = 8000

/** One thing a toast can show. Those in the same list are in the order they are shown. */
interface Item extends Waiting {
  title: string
  line?: string
  to: string
  /** Until someone deals with it. The rest leave by themselves. */
  stays: boolean
  icon?: LucideIcon
  notification?: BoatNotification
}
type ItemLists = Record<string, Item[] | undefined>

/**
 * Says what has just joined Notifications, over whatever page is open. Alarms and emergencies stay until someone
 * answers or they end, and the rest leave by themselves. Closing one changes nothing in Notifications.
 */
export function Toasts() {
  return useIsAdmin() ? <ForAdmins /> : <Arrivals />
}

function ForAdmins() {
  const { requests, isKnown } = useAccessRequests()
  const access = requests.map((r) => ({
    key: r.requestId,
    icon: isPerson(r) ? UserPlus : MonitorSmartphone,
    title: requestTitle(r),
    // It is answered in place there.
    to: '/notifications'
  }))
  return <Arrivals forAdmins={{ access: isKnown ? access : undefined, ...useAnnouncements() }} />
}

/** Signal K's own business is never urgent, so it comes after anything on the boat. */
const announced = (all: Announcement[] | undefined, pathname: string) =>
  all?.map((a): Item => ({
    ...a,
    urgency: -1,
    stays: false,
    // The page it leads to says the same.
    isQuiet: a.isQuiet || [a.to, ...(a.alsoOn ?? [])].some((page) => page.split('?')[0] === pathname)
  }))

function fromBoat(n: BoatNotification): Item {
  const stays = n.level === 'alarm' || n.level === 'emergency'
  return {
    key: n.key,
    urgency: URGENT_LEVELS.indexOf(n.level),
    stays,
    isNewsAgain: stays,
    isQuiet: n.isAcknowledged || n.isSilenced,
    title: titleOf(n),
    to: dataPath(subjectOf(n)),
    notification: n
  }
}

function Arrivals({ forAdmins = {} }: { forAdmins?: Record<string, Announcement[] | undefined> }) {
  const boat = useBoatNotifications()
  const hasBoat = useHasBoatNotifications()
  const opens = useConnectionOpens()
  const { pathname } = useLocation()
  const isInView = pathname === '/notifications'
  const lists: ItemLists = {
    boat: hasBoat ? inOrder(boat).map(fromBoat) : undefined,
    ...Object.fromEntries(Object.entries(forAdmins).map(([list, all]) => [list, announced(all, pathname)]))
  }

  const now = useNow()
  const [before, setArrivals] = useState(NONE)
  // Kept up while drawing, so nothing shows for a moment that shouldn't. The same lists change nothing the second time.
  const arrivals = track(before, lists as Lists, { now, opens, isInView })
  if (arrivals !== before) setArrivals(arrivals)

  const showing = Object.entries(lists).flatMap(([list, items]) =>
    (items ?? [])
      .map((item) => ({ ...item, id: idOf(list, item.key) }))
      .filter(({ id, isQuiet }) => !isQuiet && !isInView && arrivals.shown.has(id))
  )
  const closeAll = (items: { id: string }[]) =>
    setArrivals((before) =>
      close(
        before,
        items.map(({ id }) => id)
      )
    )
  const staying = showing.filter((item) => item.stays)
  const leaving = showing.filter((item) => !item.stays)
  return createPortal(
    <Stack>
      {/* Always there, since a dialog hides all but the live regions it finds when it opens. */}
      <div aria-live="assertive">
        {/* One at a time, so an alarm that hasn't been read isn't closed with the one that has. */}
        {staying.length > 0 && <Toast items={staying} onClose={() => closeAll(staying.slice(0, 1))} />}
      </div>
      <div aria-live="polite">
        {leaving.length > 0 && (
          <Leaving
            names={leaving.map(({ id, urgency }) => `${id} ${urgency}`).join('\n')}
            onLeave={() => closeAll(leaving)}
          >
            <Toast items={leaving} onClose={() => closeAll(leaving)} />
          </Leaving>
        )}
      </div>
    </Stack>,
    document.body
  )
}

/** Over everything, dialogs included, and only as wide as the toasts, so the page beside them can still be touched. */
function Stack({ children }: { children: ReactNode }) {
  const box = useRef<HTMLElement>(null)
  // Passing messages, such as "Saved", go below these. See the Toaster in App.tsx.
  useEffect(() => {
    const { style } = document.documentElement
    const sizes = new ResizeObserver(([entry]) => style.setProperty('--arrivals', `${entry!.contentRect.height}px`))
    sizes.observe(box.current!)
    return () => {
      sizes.disconnect()
      style.removeProperty('--arrivals')
    }
  }, [])
  return (
    <section
      ref={box}
      aria-label="New notifications"
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+1rem)] z-[60] mx-auto w-[calc(100%-2rem)] max-w-md md:top-[calc(env(safe-area-inset-top)+1.5rem)]"
    >
      {children}
    </section>
  )
}

/** Leaves after a while, counted again whenever one arrives or changes urgency, which changes `names`, and not while someone is on it or looking elsewhere. */
export function Leaving({ names, onLeave, children }: { names: string; onLeave: () => void; children: ReactNode }) {
  const [isPointedAt, setIsPointedAt] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const [isHidden, setIsHidden] = useState(document.hidden)
  const leave = useRef(onLeave)
  useEffect(() => void (leave.current = onLeave))
  useEffect(() => {
    const look = () => setIsHidden(document.hidden)
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])
  const isHeld = isPointedAt || isFocused || isHidden
  useEffect(() => {
    if (isHeld) return
    const timer = setTimeout(() => leave.current(), LEAVES_MS)
    return () => clearTimeout(timer)
  }, [names, isHeld])
  return (
    <div
      onPointerEnter={(event) => event.pointerType === 'mouse' && setIsPointedAt(true)}
      onPointerLeave={() => setIsPointedAt(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
    >
      {children}
    </div>
  )
}

/** The most urgent of them, and how many more there are. */
function Toast({ items: [first, ...others], onClose }: { items: Item[]; onClose: () => void }) {
  const { icon: Icon, notification, stays, title, line, to } = first!
  return (
    <div
      role="group"
      aria-label={title}
      data-toast
      className="pointer-events-auto relative mb-2 animate-in rounded-card border bg-popover p-4 text-popover-foreground shadow-lg duration-200 fade-in-0 slide-in-from-top-4 motion-reduce:animate-none"
    >
      <div className="flex items-start gap-3">
        {notification ? (
          <LevelIcon level={notification.level} />
        ) : (
          Icon && <Icon className="size-6 flex-none text-primary" />
        )}
        <div className="min-w-0 flex-1">
          <Link
            to={to}
            onClick={onClose}
            className="outline-none after:absolute after:inset-0 focus-visible:after:rounded-card focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            <span className="line-clamp-2 leading-snug font-medium">{title}</span>
          </Link>
          <p className="flex gap-2 text-sm leading-snug text-muted-foreground">
            <span className="truncate">{notification ? <Standing notification={notification} /> : line}</span>
            {others.length > 0 && (
              // Taller than its words, to be easy to touch.
              <Link
                to="/notifications"
                onClick={onClose}
                className="relative -my-3 flex-none rounded-full px-2 py-3 font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                and {others.length} more
              </Link>
            )}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" className="relative -m-2.5" onClick={onClose}>
          <X className="size-5" />
        </Button>
      </div>
      {stays && notification && (
        <div className="mt-3 pl-9 empty:hidden">
          <Answers notification={notification} className="relative" />
        </div>
      )}
    </div>
  )
}

function Standing({ notification }: { notification: BoatNotification }) {
  return standing(notification, useNow())
}
