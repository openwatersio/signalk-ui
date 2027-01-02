import { use, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cn } from 'cn'
import { MonitorSmartphone, UserPlus, X, type LucideIcon } from 'lucide-react'
import { Link, useLocation, type Location } from 'react-router'
import { useIsNarrow } from '@/app/phoneSize'
import { Leaving } from '@/components/Leaving'
import { isSearch } from '@/settings/find'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { Button } from '@/components/ui/button'
import { useIsAskingToLeave } from '@/lib/unsaved'
import { useNow } from '@/data/useBoatData'
import { dataPath } from '@/pages/DataPage'
import { LEVEL_NAMES } from '@/data/meta'
import {
  useBoatNotifications,
  useConnectionOpens,
  useHasBoatNotifications,
  useIsBoatUpToDate
} from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { ServerError } from '@/server/http'
import { isPerson, requestTitle, useAccessRequests } from './AccessRequest'
import { close, idOf, NONE, track, type Lists, type Waiting } from './arrivals'
import { useAnnouncements, type Announcement } from './housekeeping'
import { CoveredContext } from './covered'
import { useOnPage } from './inView'
import { inOrder, subjectOf, titleOf, URGENT_LEVELS, type BoatNotification } from './model'
import { Answers, FILLS, LevelIcon, Standing, useCanAnswer, useIsUnheard, useSends } from './parts'
import { useAlarming, useReaching } from './sounder'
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
  /** Nobody has answered it for so long that it covers the screen. */
  takesOver?: boolean
}
type ItemLists = Record<string, Item[] | undefined>

const NOTHING: readonly string[] = []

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

function fromBoat(
  n: BoatNotification,
  onPage: readonly string[],
  alarming: readonly string[],
  reaching: readonly string[]
): Item {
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
    notification: n,
    takesOver: reaching.includes(n.key)
  }
}

/**
 * Of two as urgent, one that has waited long enough to take over the screen comes first. After that one with its sound
 * left does, so what is heard isn't behind one that was silenced.
 */
const byUrgency = (a: Item, b: Item) =>
  b.urgency - a.urgency ||
  Number(!!b.takesOver) - Number(!!a.takesOver) ||
  Number(!!b.notification?.hasSound) - Number(!!a.notification?.hasSound)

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
  const reaches = useReaching()
  // Until a connection that is back has caught up, what sounds goes by what each of them was before.
  const reaching = useIsBoatUpToDate() ? reaches : NOTHING
  const onPage = isCovered ? [] : visible
  const lists: ItemLists = {
    boat: hasBoat ? inOrder(boat).map((n) => fromBoat(n, onPage, alarming, reaching)) : undefined,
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
  // Two over the whole screen that each repeat every second would otherwise take turns, too fast to answer either.
  const [front, setFront] = useState<string>()
  const kept = inBar.findIndex((item) => item.id === front && item.takesOver && item.urgency === inBar[0]!.urgency)
  if (kept > 0) inBar.unshift(...inBar.splice(kept, 1))
  if (inBar[0]?.id !== front) setFront(inBar[0]?.id)
  const barStays = !!inBar[0]?.stays
  const isNarrow = useIsNarrow()
  const isOverBar = !isNarrow || isCovered || location.pathname === '/sign-in'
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
  // The page to sign in again is there for work that wasn't saved, and says nothing of what it's about.
  // Neither does one cover the question whether to leave without saving, which opening what it's about can ask.
  const isAskingToLeave = useIsAskingToLeave()
  const takesOver = barStays && !isCovered && !isAskingToLeave && !!inBar[0]!.takesOver
  return createPortal(
    <section aria-label="New notifications">
      {/* Always there, since a dialog hides all but the live regions it finds when it opens. */}
      <AlertBar front={inFront} place={isOverBar ? 'bar' : barStays ? 'foot' : 'under'}>
        <div aria-live="assertive">
          {/* One at a time, so an alarm that hasn't been read isn't closed with the one that has. */}
          {barStays && (
            <Alarm key={inFront} items={inBar} takesOver={takesOver} onClose={() => closeAll(inBar.slice(0, 1))} />
          )}
        </div>
        <div aria-live="polite">
          {inBar.length > 0 && !barStays && (
            <Leaving names={namesOf(inBar)} onLeave={() => closeAll(inBar)}>
              <Alarm key={inFront} items={inBar} onClose={() => closeAll(inBar)} onOpen={() => closeAll(inBar)} />
            </Leaving>
          )}
        </div>
      </AlertBar>
      <Stack>
        <div aria-live="assertive">
          {stayingToasts.length > 0 && !takesOver && (
            <Toast items={stayingToasts} onClose={() => closeAll(stayingToasts.slice(0, 1))} />
          )}
        </div>
        <div aria-live="polite">
          {/* Behind an alarm that takes over the screen they would leave unseen. */}
          {leavingToasts.length > 0 && !takesOver && (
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

interface AlertBarProps {
  front?: string
  /**
   * Over the page's own bar and beside the menu. On a phone what stays is at the foot, above the menu's row, with room of
   * its own, and what leaves by itself is under the bar.
   */
  place: 'bar' | 'foot' | 'under'
  children: ReactNode
}

/** In front of everything, dialogs included. */
function AlertBar({ front, place, children }: AlertBarProps) {
  const box = useRef<HTMLDivElement>(null)
  // Toasts and messages go below it where it is taller than the page's own.
  usePublishedHeight(box, place === 'foot' ? '--alarm-line' : '--alert-bar')
  // Until then a touch reaches the page's own bar. After that, one meant for an alarm that another replaced does nothing.
  const [{ first, isReplaced }, setSeen] = useState({ first: front, isReplaced: false })
  if (!front !== !first) setSeen({ first: front, isReplaced: false })
  else if (front !== first && !isReplaced) setSeen({ first, isReplaced: true })
  const hasWaited = useHasWaited(!!front)
  const takesTouches = !!front && (hasWaited || isReplaced)
  const coversBar = takesTouches && place === 'bar'
  // A key would still press what had focus there, though toasts.css hides it.
  useEffect(() => {
    const focused = document.activeElement
    if (coversBar && focused instanceof HTMLElement && focused.matches('[data-page-bar] :is(a, button)')) focused.blur()
  }, [coversBar])
  return (
    <div
      ref={box}
      data-takes-touches={takesTouches ? place : undefined}
      className={cn(
        'fixed right-0 left-(--alert-left) z-[60]',
        place === 'foot' ? 'bottom-(--alarm-bottom) pb-(--alarm-clear)' : 'top-(--alert-top)',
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

/** Whether it can be answered here, and why an answer failed. Whoever can't answer can close it, and so can they after that. */
function useAnswering(notification: BoatNotification) {
  // Such as with the connection down, when nothing else would give back what it covers.
  const [failure, setFailure] = useState<Error>()
  // Trying again helps with anything but a refusal.
  const isRefused = failure instanceof ServerError && failure.status === 403
  return { canAnswer: useCanAnswer(notification) && !isRefused, failure, setFailure, sends: useSends() }
}

interface AlarmProps extends ToastProps {
  answering: ReturnType<typeof useAnswering>
}

/** What is wrong on the boat. An answer on its way, or one that failed, stays known when its bar takes over the screen. */
function Alarm({ takesOver = false, ...props }: ToastProps & { takesOver?: boolean }) {
  const answering = useAnswering(props.items[0]!.notification!)
  return takesOver ? <Takeover {...props} answering={answering} /> : <Bar {...props} answering={answering} />
}

/** Filled with the color of how urgent it is: the most urgent, and how many more there are. */
function Bar({ items: [first, ...others], onClose, onOpen, answering }: AlarmProps) {
  const { stays, title, line, to, state } = first!
  const notification = first!.notification!
  const now = useNow()
  const { canAnswer, failure, setFailure, sends } = answering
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
      {to && stays && canAnswer && (
        <Answers notification={notification} sends={sends} onFailed={setFailure} className="relative" />
      )}
      {/* Whoever can't answer still gets the page's own bar back. The page to sign in again has none. */}
      {to && (!stays || !canAnswer || failure) && (
        <Button variant="ghost" size="icon" aria-label="Close" className="relative" onClick={onClose}>
          <X className="size-5" />
        </Button>
      )}
    </div>
  )
}

/** Keeps everything behind it out of reach and as it was, but for a message, such as why an answer failed. */
function useCoversScreen(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const { activeElement } = document
    const covered = new Set<HTMLElement>()
    const cover = () => {
      for (const one of document.body.children) {
        if (!(one instanceof HTMLElement) || one.inert || one.contains(box.current) || one.matches('[data-messages]'))
          continue
        one.inert = true
        covered.add(one)
      }
    }
    cover()
    // Such as a dialog that opens once something it waited for has loaded.
    const opening = new MutationObserver(cover)
    opening.observe(document.body, { childList: true })
    // A page's shortcuts would still work, and Escape would close the dialog behind this.
    const stop = (event: KeyboardEvent) => event.stopPropagation()
    const stopOutside = (event: KeyboardEvent) => {
      const isHere = event.target instanceof Element && event.target.closest('[data-takeover], [data-messages]')
      if (!isHere) stop(event)
    }
    const here = box.current
    // After whatever here, or in a message, takes the key.
    document.body.addEventListener('keydown', stop)
    addEventListener('keydown', stopOutside, true)
    // Nothing shows in front of what fills the screen.
    const leaveFullScreen = () => void (document.fullscreenElement && document.exitFullscreen().catch(() => {}))
    leaveFullScreen()
    document.addEventListener('fullscreenchange', leaveFullScreen)
    here?.focus()
    return () => {
      opening.disconnect()
      document.body.removeEventListener('keydown', stop)
      removeEventListener('keydown', stopOutside, true)
      document.removeEventListener('fullscreenchange', leaveFullScreen)
      for (const one of covered) one.inert = false
      if (activeElement instanceof HTMLElement) activeElement.focus({ preventScroll: true })
    }
  }, [box])
}

/** An emergency, or an alarm nobody has answered for a while: the same as its bar, over the whole screen. */
function Takeover({ items: [first, ...others], onClose, answering }: AlarmProps) {
  const { title, to, state } = first!
  const notification = first!.notification!
  const now = useNow()
  const { canAnswer, failure, setFailure, sends } = answering
  const isReady = useHasWaited(true)
  const box = useRef<HTMLDivElement>(null)
  useCoversScreen(box)
  // Straight in the page, since an open list of choices takes a touch on what was there before it as one to close it.
  return createPortal(
    <div
      ref={box}
      role="alertdialog"
      aria-modal
      aria-label={title}
      tabIndex={-1}
      data-takeover
      className="pointer-events-auto fixed inset-0 z-[60] animate-in text-center duration-200 fade-in-0 outline-none motion-reduce:animate-none"
    >
      <div
        className={cn(
          'flex h-full flex-col items-center gap-6 pt-[max(1.5rem,env(safe-area-inset-top))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))]',
          !isReady && 'pointer-events-none'
        )}
      >
        {/* Only the words scroll, so the answers are always in reach. */}
        <div className="flex min-h-0 w-full max-w-3xl flex-1 flex-col overflow-y-auto">
          <div className="m-auto flex flex-col items-center gap-4 p-2">
            <Link
              to={to!}
              state={state}
              className="flex flex-col items-center gap-4 rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-current"
            >
              <LevelIcon level={notification.level} className="size-20 text-current md:size-28" />
              <span className="text-4xl leading-tight font-semibold text-balance wrap-anywhere md:text-6xl">
                {title}
              </span>
              <span className="text-xl md:text-2xl">
                <Standing notification={notification} now={now} />
              </span>
            </Link>
            {others.length > 0 && (
              <Link
                to="/notifications"
                className="-my-2 rounded-full px-4 py-3 text-lg font-medium outline-none focus-visible:ring-3 focus-visible:ring-current"
              >
                and {others.length} more
              </Link>
            )}
          </div>
        </div>
        {canAnswer && (
          <Answers
            notification={notification}
            sends={sends}
            onFailed={setFailure}
            isLarge
            className="w-full max-w-xl flex-col-reverse *:w-full *:flex-none sm:flex-row sm:*:w-auto sm:*:flex-1"
          />
        )}
        {(!canAnswer || failure) && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close"
            className="absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))]"
            onClick={onClose}
          >
            <X className="size-5" />
          </Button>
        )}
      </div>
    </div>,
    document.body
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
