import { use, useEffect, useRef, useState, type ReactNode } from 'react'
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
import { useIsAdmin } from '@/server/queries'
import { ServerError } from '@/server/http'
import { isPerson, requestTitle, useAccessRequests } from './AccessRequest'
import { close, idOf, NONE, track, type Lists, type Waiting } from './arrivals'
import { useAnnouncements, type Announcement } from './housekeeping'
import { CoveredContext } from './covered'
import { useOnPage } from './inView'
import { inOrder, subjectOf, titleOf, URGENT_LEVELS, type BoatNotification } from './model'
import { Answers, FILLS, LevelIcon, Standing, useCanAnswer, useIsUnheard } from './parts'
import { useAlarming } from './sounder'
import { BOAT_ADDRESS } from '@/settings/pages'

/** One thing a toast can show. Those in the same list are in the order they are shown. */
interface Item extends Waiting {
  title: string
  line?: string
  /** Missing over the page to sign in again, where it says nothing of what it's about and can't be answered. */
  to?: string
  /** Goes along to the page, out of its address. */
  state?: object
  icon?: LucideIcon
  notification?: BoatNotification
}
type ItemLists = Record<string, Item[] | undefined>

/** How long a bar that just came takes no touch, in milliseconds, since the finger was on its way to something else. */
const BAR_WAITS = 700

function useHasWaited(isUp: boolean) {
  const [hasWaited, setHasWaited] = useState(false)
  useEffect(() => {
    if (!isUp) return
    const timer = setTimeout(() => setHasWaited(true), BAR_WAITS)
    return () => {
      clearTimeout(timer)
      setHasWaited(false)
    }
  }, [isUp])
  return hasWaited
}

/**
 * Says what in Notifications needs an answer, over whatever page is open, until someone answers or it ends. What else
 * has just joined shows for a while and leaves by itself. Closing one changes nothing in Notifications. What is about
 * the boat is a bar over the page's own, and the rest are toasts.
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
      !(pathname === BOAT_ADDRESS && isSearch(new URLSearchParams(search).get('q') ?? '')) &&
      [a.to, ...(a.alsoOn ?? [])].some((page) => page.split('?')[0] === pathname)
  }))

function fromBoat(n: BoatNotification, onPage: readonly string[], alarming: readonly string[]): Item {
  const isUrgent = n.level === 'alarm' || n.level === 'emergency'
  // A warning that nobody answered sounds like an alarm by now, so it needs its toast back to be answered on.
  const hasClimbed = !isUrgent && alarming.includes(n.key)
  const stays = isUrgent || hasClimbed
  return {
    key: n.key,
    urgency: URGENT_LEVELS.indexOf(n.level) + (hasClimbed ? 0.5 : 0),
    stays,
    isNewsAgain: stays,
    // One that was silenced still waits for someone to acknowledge it.
    isQuiet: n.isAcknowledged || (n.isSilenced && !stays),
    incident: n.id,
    isInView: onPage.includes(n.key),
    title: titleOf(n),
    to: dataPath(subjectOf(n)),
    notification: n
  }
}

/** Of two as urgent, one with its sound left comes first, so what is heard isn't behind one that was silenced. */
const byUrgency = (a: Item, b: Item) =>
  b.urgency - a.urgency || Number(!!b.notification?.hasSound) - Number(!!a.notification?.hasSound)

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
  const boat = useBoatNotifications()
  const hasBoat = useHasBoatNotifications()
  const opens = useConnectionOpens()
  const location = useLocation()
  // The page to sign in again covers whatever was in view.
  const isCovered = use(CoveredContext)
  const visible = useOnPage()
  const isInView = location.pathname === '/notifications' && !isCovered
  const now = useNow()
  const alarming = useAlarming()
  const onPage = isCovered ? [] : visible
  const lists: ItemLists = {
    boat: hasBoat ? inOrder(boat).map((n) => fromBoat(n, onPage, alarming)) : undefined,
    ...Object.fromEntries(Object.entries(forAdmins).map(([list, all]) => [list, announced(all, location)]))
  }

  const [before, setArrivals] = useState(NONE)
  // Kept up while drawing, so nothing shows for a moment that shouldn't. The same lists change nothing the second time.
  const arrivals = track(before, lists as Lists, { now, opens, isInView })
  if (arrivals !== before) setArrivals(arrivals)

  const showing = Object.entries(isCovered ? {} : lists).flatMap(([list, items]) =>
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
  // Anyone may be looking at the sign-in page that covers an ended session, and what is known here came for whoever was
  // signed in. A boat open to everyone can still hide some of it from visitors, so nothing is named until they sign in.
  // What is urgent still shows.
  const [hidden, ...more] = (isCovered ? (lists.boat ?? []) : []).filter((n) => n.stays && !n.isQuiet).sort(byUrgency)
  const isUnheard = useIsUnheard(hidden?.key)
  const isHeard = !!hidden && alarming.includes(hidden.key) && !isUnheard
  const staying = hidden
    ? [unnamed(hidden, isHeard, isUnheard), ...more.map((n) => ({ ...n, id: n.key }))]
    : showing.filter((item) => item.stays).sort(byUrgency)
  const leaving = showing.filter((item) => !item.stays).sort(byUrgency)
  // The bar has one at a time, the most urgent. What stays is more urgent than what leaves, which waits its turn.
  const inBar = [...staying, ...leaving].filter((item) => item.notification)
  const barStays = !!inBar[0]?.stays
  // One that got worse, or was raised again, hasn't been read either.
  const inFront = inBar[0] && `${inBar[0].id} ${inBar[0].urgency} ${inBar[0].notification?.id}`
  const [stayingToasts, leavingToasts] = [staying, leaving].map((all) => all.filter((item) => !item.notification)) as [
    typeof showing,
    typeof showing
  ]
  const needsAnswer = staying.some((item) => item.notification)
  // An app that fills the screen covers the toast.
  useEffect(() => {
    if ((arrivals.alarms || needsAnswer) && document.fullscreenElement) document.exitFullscreen().catch(() => {})
  }, [arrivals.alarms, needsAnswer])
  return createPortal(
    <section aria-label="New notifications">
      {/* Always there, since a dialog hides all but the live regions it finds when it opens. */}
      <AlertBar front={inFront}>
        <div aria-live="assertive">
          {/* One at a time, so an alarm that hasn't been read isn't closed with the one that has. */}
          {barStays && <Bar key={inFront} items={inBar} onClose={() => closeAll(inBar.slice(0, 1))} />}
        </div>
        <div aria-live="polite">
          {inBar.length > 0 && !barStays && (
            <Leaving names={namesOf(inBar)} onLeave={() => closeAll(inBar)}>
              <Bar key={inFront} items={inBar} onClose={() => closeAll(inBar)} onOpen={() => closeAll(inBar)} />
            </Leaving>
          )}
        </div>
      </AlertBar>
      <Stack>
        <div aria-live="assertive">
          {stayingToasts.length > 0 && (
            <Toast items={stayingToasts} onClose={() => closeAll(stayingToasts.slice(0, 1))} />
          )}
        </div>
        <div aria-live="polite">
          {leavingToasts.length > 0 && (
            <Leaving names={namesOf(leavingToasts)} onLeave={() => closeAll(leavingToasts)}>
              <Toast
                items={leavingToasts}
                onClose={() => closeAll(leavingToasts)}
                onOpen={() => closeAll(leavingToasts)}
              />
            </Leaving>
          )}
        </div>
      </Stack>
    </section>,
    document.body
  )
}

const namesOf = (items: { id: string; urgency: number }[]) =>
  items.map(({ id, urgency }) => `${id} ${urgency}`).join('\n')

/** Over the page's own bar and beside the menu, in front of everything, dialogs included. */
function AlertBar({ front, children }: { front?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // Toasts and messages go below it where it is taller than the page's own.
  usePublishedHeight(box, '--alert-bar')
  // Until then a touch reaches the page's own bar. After that, one meant for an alarm that another replaced does nothing.
  const [{ first, isReplaced }, setSeen] = useState({ first: front, isReplaced: false })
  if (!front !== !first) setSeen({ first: front, isReplaced: false })
  else if (front !== first && !isReplaced) setSeen({ first, isReplaced: true })
  const hasWaited = useHasWaited(!!front)
  const takesTouches = !!front && (hasWaited || isReplaced)
  // A key would still press what had focus there, though toasts.css hides it.
  useEffect(() => {
    const focused = document.activeElement
    if (takesTouches && focused instanceof HTMLElement && focused.matches('[data-page-bar] :is(a, button)'))
      focused.blur()
  }, [takesTouches])
  return (
    <div
      ref={box}
      data-takes-touches={takesTouches || undefined}
      className={cn(
        'fixed top-(--alert-top) right-0 left-(--alert-left) z-[60]',
        takesTouches ? 'pointer-events-auto' : 'pointer-events-none'
      )}
    >
      {children}
    </div>
  )
}

/** Over everything, dialogs included, and only as wide as the toasts, so the page beside them can still be touched. */
function Stack({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // Passing messages, such as "Couldn’t save", go below these. See PassingMessages.tsx.
  usePublishedHeight(box, '--arrivals')
  return (
    <div
      ref={box}
      className="pointer-events-none fixed inset-x-0 top-(--toast-top) z-[60] mx-auto w-[calc(100%-2rem)] max-w-md"
    >
      {children}
    </div>
  )
}

interface ToastProps {
  items: Item[]
  onClose: () => void
  /** Something it leads to was opened. */
  onOpen?: () => void
}

/** What is wrong on the boat, filled with the color of how urgent it is: the most urgent, and how many more there are. */
function Bar({ items: [first, ...others], onClose, onOpen }: ToastProps) {
  const { stays, title, line, to, state } = first!
  const notification = first!.notification!
  const now = useNow()
  // Such as with the connection down, when nothing else would give the page's bar back.
  const [failure, setFailure] = useState<Error>()
  // Trying again helps with anything but a refusal.
  const isRefused = failure instanceof ServerError && failure.status === 403
  const canAnswer = useCanAnswer(notification) && !isRefused
  const isReady = useHasWaited(true)
  return (
    <div
      role="group"
      aria-label={title}
      data-alert-bar
      className={cn(
        'relative flex min-h-[var(--page-bar,4rem)] animate-in items-center gap-3 px-4 py-1.5 duration-200 fade-in-0 motion-reduce:animate-none md:px-8',
        // On its fill a button is a shade of its words.
        '[&_[data-slot=button]]:border-transparent [&_[data-slot=button]]:bg-current/15 [&_[data-slot=button]]:text-inherit [&_[data-slot=button]:focus-visible]:ring-current [&_[data-slot=button]:hover]:bg-current/25',
        isReady ? 'pointer-events-auto' : 'pointer-events-none',
        FILLS[notification.level]
      )}
    >
      <LevelIcon level={notification.level} className="text-current" />
      <div className="min-w-0 flex-1">
        {to ? (
          <Link
            to={to}
            state={state}
            onClick={onOpen}
            className="outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-current focus-visible:after:ring-inset"
          >
            <span className="line-clamp-2 leading-snug font-medium">{title}</span>
          </Link>
        ) : (
          <p className="leading-snug font-medium">{title}</p>
        )}
        <p className="flex gap-2 text-sm leading-snug">
          <span className="truncate empty:hidden">
            {line === undefined ? <Standing notification={notification} now={now} /> : line}
          </span>
          {others.length > 0 && !to && <span className="flex-none">and {others.length} more</span>}
          {others.length > 0 && to && (
            // Taller than its words, to be easy to touch.
            <Link
              to="/notifications"
              onClick={onOpen}
              className="relative -my-3 flex-none rounded-full px-2 py-3 font-medium outline-none focus-visible:ring-3 focus-visible:ring-current"
            >
              and {others.length} more
            </Link>
          )}
        </p>
      </div>
      {to && stays && canAnswer && <Answers notification={notification} onFailed={setFailure} className="relative" />}
      {/* Whoever can't answer still gets the page's own bar back. The page to sign in again has none. */}
      {to && (!stays || !canAnswer || failure) && (
        <Button variant="ghost" size="icon" aria-label="Close" className="relative" onClick={onClose}>
          <X className="size-5" />
        </Button>
      )}
    </div>
  )
}

/** The most urgent of them, and how many more there are. */
function Toast({ items: [first, ...others], onClose, onOpen }: ToastProps) {
  const { icon: Icon, title, line, to, state } = first!
  return (
    <div
      role="group"
      aria-label={title}
      data-toast
      className="pointer-events-auto relative mb-2 animate-in rounded-card border bg-popover p-4 text-popover-foreground shadow-lg duration-200 fade-in-0 slide-in-from-top-4 motion-reduce:animate-none"
    >
      <div className={cn('flex gap-3', line === '' ? 'items-center' : 'items-start')}>
        {Icon && <Icon className="size-6 flex-none text-primary" />}
        <div className="min-w-0 flex-1">
          {to ? (
            <Link
              to={to}
              state={state}
              onClick={onOpen}
              className="outline-none after:absolute after:inset-0 focus-visible:after:rounded-card focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
            >
              <span className="line-clamp-2 leading-snug font-medium">{title}</span>
            </Link>
          ) : (
            <p className="leading-snug font-medium">{title}</p>
          )}
          <p className="flex gap-2 text-sm leading-snug text-muted-foreground">
            <span className="truncate empty:hidden">{line}</span>
            {others.length > 0 && !to && <span className="flex-none">and {others.length} more</span>}
            {others.length > 0 && to && (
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
        <Button variant="ghost" size="icon" aria-label="Close" className="relative -m-2.5" onClick={onClose}>
          <X className="size-5" />
        </Button>
      </div>
    </div>
  )
}
