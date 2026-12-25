import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from 'cn'
import { MonitorSmartphone, UserPlus, X, type LucideIcon } from 'lucide-react'
import { Link, useLocation, type Location } from 'react-router'
import { Leaving } from '@/components/Leaving'
import { isSearch } from '@/settings/find'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { Button } from '@/components/ui/button'
import { useNow } from '@/data/useBoatData'
import { dataPath } from '@/pages/DataPage'
import { LEVEL_NAMES } from '@/data/meta'
import { useBoatNotifications, useConnectionOpens, useHasBoatNotifications } from '@/server/connection'
import { useIsAdmin, useLogin } from '@/server/queries'
import { isPerson, requestTitle, useAccessRequests } from './AccessRequest'
import { close, idOf, NONE, track, type Lists, type Waiting } from './arrivals'
import { useAnnouncements, type Announcement } from './housekeeping'
import { useOnPage } from './inView'
import { inOrder, subjectOf, titleOf, URGENT_LEVELS, type BoatNotification } from './model'
import { Answers, LevelIcon, Standing, useIsUnheard } from './parts'
import { snoozeOf, type Snoozes } from './sound'
import { useAlarming, useSnoozes } from './sounder'

/** One thing a toast can show. Those in the same list are in the order they are shown. */
interface Item extends Waiting {
  title: string
  line?: string
  /** Missing when it says nothing of what it's about. */
  to?: string
  /** Goes along to the page, out of its address. */
  state?: object
  icon?: LucideIcon
  notification?: BoatNotification
}
type ItemLists = Record<string, Item[] | undefined>

/**
 * Says what in Notifications needs an answer, over whatever page is open, until someone answers or it ends. What else
 * has just joined shows for a while and leaves by itself. Closing or snoozing one changes nothing in Notifications.
 */
export function Toasts() {
  return useIsAdmin() ? <ForAdmins /> : <Arrivals />
}

function ForAdmins() {
  const { requests, isKnown } = useAccessRequests()
  const access = requests.map((r) => ({
    key: r.requestId,
    stays: true,
    icon: isPerson(r) ? UserPlus : MonitorSmartphone,
    title: requestTitle(r),
    // It is answered in place there.
    to: '/notifications',
    state: { request: r.accessIdentifier }
  }))
  return <Arrivals forAdmins={{ access: isKnown ? access : undefined, ...useAnnouncements() }} />
}

/** Signal K's own business is never urgent, so it comes after anything on the boat. */
const announced = (all: Announcement[] | undefined, { pathname, search }: Location) =>
  all?.map((a): Item => ({
    ...a,
    urgency: -1,
    // The page it leads to says the same, unless it is showing what a search found instead.
    isInView:
      !(pathname === '/settings' && isSearch(new URLSearchParams(search).get('q') ?? '')) &&
      [a.to, ...(a.alsoOn ?? [])].some((page) => page.split('?')[0] === pathname)
  }))

interface OnDevice {
  onPage: readonly string[]
  alarming: readonly string[]
  snoozes: Snoozes
  /** The one someone is picking a length for, whose toast stays meanwhile. */
  picking?: string
  now: number
}

function fromBoat(n: BoatNotification, { onPage, alarming, snoozes, picking, now }: OnDevice): Item {
  const isUrgent = n.level === 'alarm' || n.level === 'emergency'
  // A warning that nobody answered sounds like an alarm by now, so it needs its toast back to be answered on.
  const hasClimbed = !isUrgent && alarming.includes(n.key)
  const stays = isUrgent || hasClimbed
  return {
    key: n.key,
    urgency: URGENT_LEVELS.indexOf(n.level) + (hasClimbed ? 0.5 : 0),
    stays,
    isNewsAgain: stays,
    // One silenced by another app still waits for an answer.
    isQuiet: n.isAcknowledged || (n.isSilenced && !stays) || (picking !== n.key && !!snoozeOf(snoozes, n, now)),
    incident: n.id,
    isInView: onPage.includes(n.key),
    title: titleOf(n),
    to: dataPath(subjectOf(n)),
    notification: n
  }
}

/** Says only that something is wrong, for a sign-in page that anyone may be looking at. */
const unnamed = ({ notification }: Item, isHeard: boolean, isUnheard: boolean): Item & { id: string } => ({
  key: 'unnamed',
  id: 'unnamed',
  urgency: 0,
  stays: true,
  title: `${/^[AEIOU]/.test(LEVEL_NAMES[notification!.level]) ? 'An' : 'A'} ${LEVEL_NAMES[notification!.level].toLowerCase()} ${isHeard ? 'is sounding' : 'needs an answer'}`,
  line: isUnheard ? 'Touch for sound' : '',
  notification
})

function Arrivals({ forAdmins = {} }: { forAdmins?: Record<string, Announcement[] | undefined> }) {
  const { data: login } = useLogin()
  const boat = useBoatNotifications()
  const hasBoat = useHasBoatNotifications()
  const opens = useConnectionOpens()
  const location = useLocation()
  // The page to sign in again covers whatever was in view.
  const isCovered = !!login?.hasEnded
  const visible = useOnPage()
  const isInView = location.pathname === '/notifications' && !isCovered
  const now = useNow()
  const [picking, setPicking] = useState<string>()
  const alarming = useAlarming()
  const onDevice = { onPage: isCovered ? [] : visible, alarming, snoozes: useSnoozes(), picking, now }
  const lists: ItemLists = {
    boat: hasBoat ? inOrder(boat).map((n) => fromBoat(n, onDevice)) : undefined,
    ...Object.fromEntries(Object.entries(forAdmins).map(([list, all]) => [list, announced(all, location)]))
  }

  const [before, setArrivals] = useState(NONE)
  // Kept up while drawing, so nothing shows for a moment that shouldn't. The same lists change nothing the second time.
  const arrivals = track(before, lists as Lists, { now, opens, isInView })
  if (arrivals !== before) setArrivals(arrivals)

  // Anyone may be looking at the sign-in page that covers an ended session. What is hidden shows once they sign in.
  const canSee = (list: string) => !isCovered || (!!login?.readOnlyAccess && list === 'boat')
  const showing = Object.entries(lists).flatMap(([list, items]) =>
    (canSee(list) ? (items ?? []) : [])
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
  // What is urgent shows there too. Of two as urgent, the one that sounds comes first, since Snooze is what stops it.
  const sounds = (n: Item) => Number(alarming.includes(n.key))
  const urgent = canSee('boat')
    ? []
    : (lists.boat ?? [])
        .filter((n) => n.stays && !n.isQuiet)
        .sort((a, b) => b.urgency - a.urgency || sounds(b) - sounds(a))
  const [hidden, ...more] = urgent
  const isUnheard = useIsUnheard(hidden?.key)
  const isHeard = !!hidden && alarming.includes(hidden.key) && !isUnheard
  const staying = hidden
    ? [unnamed(hidden, isHeard, isUnheard), ...more.map((n) => ({ ...n, id: n.key }))]
    : showing.filter((item) => item.stays)
  const leaving = showing.filter((item) => !item.stays)
  const needsAnswer = staying.some((item) => item.notification)
  // An app that fills the screen covers the toast.
  useEffect(() => {
    if ((arrivals.alarms || needsAnswer) && document.fullscreenElement) document.exitFullscreen().catch(() => {})
  }, [arrivals.alarms, needsAnswer])
  return createPortal(
    <Stack>
      {/* Always there, since a dialog hides all but the live regions it finds when it opens. */}
      <div aria-live="assertive">
        {/* One at a time, so an alarm that hasn't been read isn't closed with the one that has. */}
        {staying.length > 0 && (
          <Toast
            items={staying}
            isCovered={isCovered}
            onClose={() => closeAll(staying.slice(0, 1))}
            onPicking={(isPicking) => setPicking(isPicking ? staying[0]!.notification?.key : undefined)}
          />
        )}
      </div>
      <div aria-live="polite">
        {leaving.length > 0 && (
          <Leaving
            names={leaving.map(({ id, urgency }) => `${id} ${urgency}`).join('\n')}
            onLeave={() => closeAll(leaving)}
          >
            <Toast
              items={leaving}
              isCovered={isCovered}
              onClose={() => closeAll(leaving)}
              onOpen={() => closeAll(leaving)}
            />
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
  // Passing messages, such as "Couldn’t save", go below these. See PassingMessages.tsx.
  usePublishedHeight(box, '--arrivals')
  return (
    <section
      ref={box}
      aria-label="New notifications"
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+1rem+var(--bars,0px))] z-[60] mx-auto w-[calc(100%-2rem)] max-w-md md:top-[calc(env(safe-area-inset-top)+1.5rem+var(--bars,0px))]"
    >
      {children}
    </section>
  )
}

interface ToastProps {
  items: Item[]
  /** The page to sign in again is over the pages it leads to. */
  isCovered: boolean
  onClose: () => void
  /** Someone is picking how long to snooze the first of them. */
  onPicking?: (isPicking: boolean) => void
  /** Something it leads to was opened. */
  onOpen?: () => void
}

/** The most urgent of them, and how many more there are. */
function Toast({ items: [first, ...others], isCovered, onClose, onPicking, onOpen }: ToastProps) {
  const { icon: Icon, notification, stays, title, line, to, state } = first!
  const now = useNow()
  return (
    <div
      role="group"
      aria-label={title}
      data-toast
      className="pointer-events-auto relative mb-2 animate-in rounded-card border bg-popover p-4 text-popover-foreground shadow-lg duration-200 fade-in-0 slide-in-from-top-4 motion-reduce:animate-none"
    >
      <div className={cn('flex gap-3', line === '' ? 'items-center' : 'items-start')}>
        {notification ? (
          <LevelIcon level={notification.level} />
        ) : (
          Icon && <Icon className="size-6 flex-none text-primary" />
        )}
        <div className="min-w-0 flex-1">
          {to && !isCovered ? (
            <Link
              to={to}
              state={state}
              onClick={onOpen}
              className="outline-none after:absolute after:inset-0 focus-visible:after:rounded-card focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
            >
              <span className="line-clamp-2 leading-snug font-medium">{title}</span>
            </Link>
          ) : (
            <p className="line-clamp-2 leading-snug font-medium wrap-anywhere">{title}</p>
          )}
          <p className="flex gap-2 text-sm leading-snug text-muted-foreground">
            <span className="truncate empty:hidden">
              {notification && line === undefined ? <Standing notification={notification} now={now} /> : line}
            </span>
            {others.length > 0 && isCovered && <span className="flex-none">and {others.length} more</span>}
            {others.length > 0 && !isCovered && (
              // Taller than its words, to be easy to touch.
              <Link
                to="/notifications"
                onClick={onOpen}
                className="relative -my-3 flex-none rounded-full px-2 py-3 font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                and {others.length} more
              </Link>
            )}
          </p>
        </div>
        {stays && notification ? (
          // One at a time, so what someone started on one doesn't carry over to the next.
          <Answers
            key={notification.key}
            notification={notification}
            onPicking={onPicking}
            canAnswer={!isCovered}
            className="relative self-center"
          />
        ) : (
          <Button variant="ghost" size="icon" aria-label="Close" className="relative -m-2.5" onClick={onClose}>
            <X className="size-5" />
          </Button>
        )}
      </div>
    </div>
  )
}
