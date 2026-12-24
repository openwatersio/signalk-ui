import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from 'cn'
import { Link, Outlet, useLocation, useNavigationType } from 'react-router'
import { useConnectionState } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { Spinner } from '@/components/Message'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { BackgroundProvider, photoFailed, useBackground } from '@/home/backgrounds'
import { FailingAddons } from '@/addons/FailingAddons'
import { Toasts } from '@/notifications/Toasts'
import { AccountMenu } from './AccountMenu'
import { Logo } from './Logo'
import { menuIcon, menuItem, NAVIGATION, SETTINGS } from './navigation'
import { Notifications } from './Notifications'
import { RestartBar } from './Restart'
import { setWindowColor } from './theme'
import { mix, parse, scrimFor, shade, toHex, topOf, type Rgb, type Top } from './windowColor'

/**
 * The menu around every page: a bar at the bottom on a phone, icons down the side on a small tablet, a full list on
 * anything wider. An open app gets the room, so the list stays as icons. Settings, notifications and the account sit
 * at its foot, so they are there whatever the page is.
 */
export function Shell() {
  return (
    <FailingAddons>
      <Frame />
      <Toasts />
    </FailingAddons>
  )
}

function Frame() {
  const main = useScrollMemory()
  const { pathname } = useLocation()
  const isAdmin = useIsAdmin()
  const isWide = !pathname.startsWith('/apps/')
  const photo = useBackground(pathname === '/')
  return (
    <div className="relative isolate flex h-full flex-col-reverse md:flex-row">
      {photo && <Backdrop photo={photo} />}
      <nav
        aria-label="Main"
        className={cn(
          'grid flex-none auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)] md:flex md:w-24 md:flex-col md:gap-1 md:border-t-0 md:border-r md:p-3 md:pt-[calc(0.75rem+env(safe-area-inset-top))]',
          isWide && 'lg:w-60'
        )}
      >
        <p className={cn('hidden justify-center px-2 pt-3 pb-4 md:flex', isWide && 'lg:justify-start')}>
          <Logo className={cn('h-8', isWide && 'lg:hidden')} />
          {isWide && <Logo name className="hidden h-8 lg:block" />}
        </p>
        {NAVIGATION.filter((destination) => isAdmin || !destination.admins).map((destination) => (
          <Destination key={destination.to} {...destination} isWide={isWide} />
        ))}
        {/* One row with the rest on a phone, and pushed to the foot of the side menu. */}
        <div className="contents md:mt-auto md:flex md:flex-col md:gap-1">
          {isAdmin && <Destination {...SETTINGS} isWide={isWide} className="hidden md:flex" />}
          <Notifications isWide={isWide} />
          <AccountMenu isWide={isWide} />
        </div>
      </nav>
      {/* Pages keep clear of a status bar the page runs under. Only the photo goes behind it. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col pt-[env(safe-area-inset-top)]">
        <Bars />
        <main ref={main} className="min-h-0 flex-1 scroll-pt-24 overflow-y-auto">
          <BackgroundProvider value={photo}>
            <Outlet />
          </BackgroundProvider>
        </main>
      </div>
    </div>
  )
}

const FADE_MS = 1000
// How much black the backdrop lays over the very top of a photo. It matches the gradient's `from-black/45`.
const TOP_SHADE = 0.45

/**
 * Home's photo, behind the menu as well as the page, so both can be glass over it. While it shows, the whole document
 * takes the glass colors in theme.css, which reaches menus and dialogs drawn outside this tree.
 */
function Backdrop({ photo }: { photo: NonNullable<ReturnType<typeof useBackground>> }) {
  // The photo that has finished fading in. It stays underneath while the next one loads and fades in over it.
  const [settled, setSettled] = useState<typeof photo>()
  const [loaded, setLoaded] = useState<string>()
  useLayoutEffect(() => {
    document.documentElement.dataset.photo = ''
    return () => void delete document.documentElement.dataset.photo
  }, [])
  const isArriving = settled?.src !== photo.src
  // The photo is a new object on every draw, and the timer must not start over with each.
  const arriving = useRef(photo)
  useEffect(() => void (arriving.current = photo))
  const hasLoaded = loaded === photo.src
  // Timed, not taken from the fade ending, since a device set to reduce motion has no fade to end.
  useEffect(() => {
    if (!hasLoaded) return
    const timer = setTimeout(() => setSettled(arriving.current), FADE_MS)
    return () => clearTimeout(timer)
  }, [hasLoaded, photo.src])
  // The color along the top of each photo that has loaded, as the page crops it.
  const box = useRef<HTMLDivElement>(null)
  const [tops, setTops] = useState<Record<string, Top>>({})
  const measure = useCallback(() => {
    const { clientWidth, clientHeight } = box.current!
    const found: Record<string, Top> = {}
    for (const image of box.current!.querySelectorAll('img')) {
      const top = topOf(image, clientWidth, clientHeight)
      if (top) found[image.getAttribute('src')!] = top
    }
    // A window being dragged to a new size measures many times over, mostly to find the same colors.
    setTops((tops) => (JSON.stringify(tops) === JSON.stringify(found) ? tops : found))
  }, [])
  useEffect(() => {
    addEventListener('resize', measure)
    return () => removeEventListener('resize', measure)
  }, [measure])
  // The photo on top: the new one from the moment it starts to fade in.
  const front = hasLoaded || !settled ? photo : settled
  const under = (color: Rgb) => shade(shade(color, TOP_SHADE), photo.dim)
  const top = under(tops[front.src]?.average ?? parse(front.color))
  useWindowColor(top)
  // A bright cloud behind the clock needs more darkening than the sky around it.
  const scrim = scrimFor(under(tops[front.src]?.brightest ?? parse(front.color)))
  return (
    <div
      ref={box}
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      style={{ backgroundColor: (settled ?? photo).color }}
    >
      {settled && (
        <img
          key={settled.src}
          src={settled.src}
          alt=""
          onLoad={measure}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {isArriving && (
        <img
          key={photo.src}
          src={photo.src}
          alt=""
          onLoad={() => {
            setLoaded(photo.src)
            measure()
          }}
          onError={() => void photoFailed(photo.id)}
          className={cn(
            'absolute inset-0 size-full object-cover transition-opacity duration-1000 ease-in-out motion-reduce:duration-0',
            !hasLoaded && 'opacity-0'
          )}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/5 to-black/40" />
      {/* After dark a photo of a bright day would light up the cabin, so it is brought down to a limit. */}
      <div className="absolute inset-0 bg-black transition-opacity duration-1000" style={{ opacity: photo.dim }} />
      {/* Where the photo runs under the device's status bar, a bright sky is darkened until the bar's white words read. */}
      <div
        className="absolute inset-x-0 top-0 h-[calc(env(safe-area-inset-top)*1.6)] bg-linear-to-b from-black from-60% to-transparent transition-opacity duration-1000"
        style={{ opacity: scrim }}
      />
    </div>
  )
}

/** Colors the window to match the top of the photo, moving to each new color in the time a photo takes to fade in. */
function useWindowColor(color: Rgb) {
  const shown = useRef<Rgb>(undefined)
  const hex = toHex(color)
  useEffect(() => {
    const [from, to] = [shown.current, parse(hex)]
    const show = (next: Rgb) => {
      shown.current = next
      setWindowColor(toHex(next))
    }
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return show(to)
    const started = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const share = Math.min(1, (now - started) / FADE_MS)
      show(mix(from, to, share))
      if (share < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [hex])
  useEffect(() => () => setWindowColor(), [])
}

function Destination({
  label,
  icon: Icon,
  to,
  also,
  isWide,
  className
}: (typeof NAVIGATION)[number] & { isWide: boolean; className?: string }) {
  const { pathname } = useLocation()
  const isCurrent = to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)
  return (
    <Link
      to={to}
      aria-current={isCurrent || (also && pathname.startsWith(also)) ? 'page' : undefined}
      className={cn(menuItem(isWide), className)}
    >
      <Icon className={menuIcon(isWide)} />
      {label}
    </Link>
  )
}

/** Going to a page starts at its top. Going back returns to where you were. */
function useScrollMemory() {
  const main = useRef<HTMLElement>(null)
  const positions = useRef(new Map<string, number>())
  const { key, pathname } = useLocation()
  const isBack = useNavigationType() === 'POP'
  // A page can replace its own address, as Home does when its pages are turned, and is then known by a new key.
  const latest = useRef(key)
  useLayoutEffect(() => {
    latest.current = key
  }, [key])
  useLayoutEffect(() => {
    const element = main.current!
    const remembered = positions.current
    element.scrollTop = isBack ? (remembered.get(key) ?? 0) : 0
    const remember = () => remembered.set(latest.current, element.scrollTop)
    element.addEventListener('scroll', remember, { passive: true })
    return () => element.removeEventListener('scroll', remember)
    // Typing in a search box changes the key but not the page, and shouldn't scroll.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [pathname, isBack])
  return main
}

/** What the app says above every page. Toasts and messages sit below it. */
function Bars() {
  const box = useRef<HTMLDivElement>(null)
  usePublishedHeight(box, '--bars')
  const isAdmin = useIsAdmin()
  return (
    <div ref={box} className="flex-none">
      <ConnectionNotice />
      {isAdmin && <RestartBar />}
    </div>
  )
}

const PATIENCE_MS = 3000

function ConnectionNotice() {
  const isLost = useConnectionState() === 'lost'
  const [show, setShow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShow(isLost), isLost ? PATIENCE_MS : 0)
    return () => clearTimeout(timer)
  }, [isLost])
  if (!show) return null
  return (
    <p role="status" className="flex flex-none items-center justify-center gap-2 bg-muted px-4 py-2 text-sm">
      <Spinner className="size-4" /> Can’t reach Signal K. Trying again…
    </p>
  )
}
