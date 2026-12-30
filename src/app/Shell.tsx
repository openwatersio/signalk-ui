import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'
import { cn } from 'cn'
import { Ellipsis, PanelLeft } from 'lucide-react'
import { Link, Outlet, useLocation, useNavigationType, useSearchParams } from 'react-router'
import { useConnectionState } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { Spinner } from '@/components/Message'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { BackgroundProvider, photoFailed, useBackground } from '@/home/backgrounds'
import { DashboardsProvider, FindDashboards, useDashboardPlaces, useSharedDashboards } from '@/home/dashboards'
import { ArrangeMenu, Handle, useArranged, useIsBar, useMoreSpot } from '@/home/ArrangeMenu'
import { PageIcon } from '@/home/PageIcon'
import { Logo } from './Logo'
import { setMenuFolded, useFoldSwipe, useMenuFolded } from './menuFold'
import { countInBar, menuIcon, menuItem, NAVIGATION, SETTINGS } from './navigation'
import { Notifications } from './Notifications'
import { isInPhoneApp } from './phoneApp'
import { useIsPhoneSize } from './phoneSize'
import { RestartBar } from './Restart'
import { setWindowColor } from './theme'
import { drawSoft } from './softPhoto'
import { mix, parse, scrimFor, shade, toHex, topOf, type Rgb, type Top } from './windowColor'

/**
 * The menu around every page: a bar at the bottom on a phone, icons down the side on a small tablet, a full list on
 * anything wider, which can be folded to icons. An open app gets the room, so the list is icons beside it, and gone on a
 * phone. The dashboards are first, and Notifications and Settings sit at its foot, so they are there whatever the page is.
 */
export function Shell() {
  return (
    <DashboardsProvider>
      <Frame />
    </DashboardsProvider>
  )
}

function Frame() {
  const main = useScrollMemory()
  usePublishedLeft(main)
  const { pathname } = useLocation()
  // Inside a phone app the page sits among the app's own plain bars, where a photo would be a patch.
  const photo = useBackground(!isInPhoneApp())
  const isPhoneSize = useIsPhoneSize()
  const isBesideApp = pathname.startsWith('/apps/')
  // On a phone the app's own bar has the way to the other places.
  const hasMenu = !isInPhoneApp() && !(isPhoneSize && isBesideApp)
  return (
    <div className="relative isolate flex h-full flex-col-reverse md:flex-row">
      {photo && <Backdrop photo={photo} isSoft={pathname !== '/'} />}
      {hasMenu && <Menu isBesideApp={isBesideApp} />}
      {/* Pages keep clear of a status bar the page runs under. Only the photo goes behind it. */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col pt-[env(safe-area-inset-top)]">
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

/** Keeps where the page begins beside the menu in a CSS variable, for the bar of an alarm, which covers no menu. */
function usePublishedLeft(main: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const { style } = document.documentElement
    const publish = () => style.setProperty('--main-left', `${main.current!.getBoundingClientRect().left}px`)
    publish()
    // The menu takes its room from the page, so the page's size changes with it.
    const sizes = new ResizeObserver(publish)
    sizes.observe(main.current!)
    return () => {
      sizes.disconnect()
      style.removeProperty('--main-left')
    }
  }, [main])
}

/** What the browser keeps of a finger on the menu, which folds it by going sideways: scrolling and zooming. */
const SWIPED = 'lg:touch-pan-y lg:touch-pinch-zoom'

function Menu({ isBesideApp }: { isBesideApp: boolean }) {
  const isFolded = useMenuFolded()
  const swipe = useFoldSwipe(isBesideApp)
  const isWide = !isBesideApp && !isFolded
  const isAdmin = useIsAdmin()
  const { pathname } = useLocation()
  const [isMoreOpen, setIsMoreOpen] = useState(false)
  const isBar = useIsBar()
  const { places, current, isMissing } = useDashboardPlaces()
  const isAt = (to: string) => pathname === to || pathname.startsWith(`${to}/`)
  const dashboards: Place[] = places.map(({ id, name, icon, to }, index) => ({
    id,
    to,
    label: name,
    picture: (className: string) => <PageIcon page={{ id, icon }} index={index} className={className} />,
    isCurrent: id === current,
    isDashboard: true
  }))
  const rest: Place[] = [...NAVIGATION.filter(({ admins }) => isAdmin || !admins), SETTINGS].map(
    ({ label, icon: Icon, to }) => ({
      id: to,
      to,
      label,
      picture: (className: string) => <Icon className={className} />,
      isCurrent: isAt(to),
      isDashboard: false
    })
  )
  const settings = rest.pop()!
  const before = [...dashboards, ...rest]
  const shown = countInBar(before.length)
  // What a phone's bar has no room for. Settings is one of them whenever there are any.
  const hidden = shown < before.length ? [...before.slice(shown), settings] : []
  const item = (place: Place) => {
    const isInMore = hidden.includes(place)
    // Each is in one place at a time, to be dragged from and dropped on, and on a phone More has those the bar hasn't.
    const Item = place.isDashboard && !(isBar && isInMore) ? ArrangedDestination : Destination
    return <Item {...place} key={place.id} isWide={isWide} isInMore={isInMore} />
  }
  const draw = (id: string) => {
    const place = dashboards.find((each) => each.id === id)
    if (!place) return null
    return isBar && hidden.includes(place) ? (
      <span className="flex items-center gap-2 px-2">
        {place.picture('size-5 flex-none')}
        <span className="truncate">{place.label}</span>
      </span>
    ) : (
      <span className={menuItem(isWide)}>
        {place.picture(menuIcon(isWide))}
        <span className="max-w-full truncate">{place.label}</span>
      </span>
    )
  }
  return (
    <ArrangeMenu ids={dashboards.map(({ id }) => id)} onMore={() => setIsMoreOpen(true)} draw={draw}>
      <nav
        aria-label="Main"
        {...swipe}
        className={cn(
          'grid flex-none auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)] md:flex md:w-24 md:flex-col md:gap-1 md:border-t-0 md:border-r md:p-3 md:pt-[calc(0.75rem+env(safe-area-inset-top))] md:[@media(max-height:28rem)]:pb-[max(0.375rem,env(safe-area-inset-bottom))]',
          !isBesideApp && SWIPED,
          isWide && 'lg:w-60'
        )}
      >
        {isMissing && <FindDashboards />}
        <div
          className={cn(
            'hidden flex-none items-center justify-center px-2 pt-3 pb-4 md:flex md:[@media(max-height:28rem)]:hidden',
            !isBesideApp &&
              'lg:justify-between lg:px-0 lg:pt-1.5 lg:pb-2.5 lg:[@media(max-height:28rem)]:flex lg:[@media(max-height:28rem)]:py-0'
          )}
        >
          <Logo className={cn('h-8', !isBesideApp && 'lg:hidden')} />
          {isWide && <Logo name className="ml-3 hidden h-6 lg:block" />}
          {/* Beside an app and on a narrower screen there is no room for the names, whatever was chosen. */}
          {!isBesideApp && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Main menu"
              title="Main menu"
              aria-expanded={!isFolded}
              onClick={() => setMenuFolded(!isFolded)}
              className={cn(
                'hidden text-muted-foreground aria-expanded:not-hover:bg-transparent aria-expanded:not-hover:text-muted-foreground lg:inline-flex lg:[@media(max-height:28rem)]:h-9',
                isFolded && 'mx-auto'
              )}
            >
              <PanelLeft />
            </Button>
          )}
        </div>
        {/* Scrolls by itself, so Notifications is always in sight below it. */}
        <div
          className={cn(
            'contents md:-mx-3 md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-1 md:overflow-y-auto md:px-3',
            !isBesideApp && SWIPED
          )}
        >
          {dashboards.map(item)}
          <hr className="mx-3 my-2 hidden flex-none md:block md:[@media(max-height:28rem)]:my-0" />
          {rest.map(item)}
        </div>
        {/* One row with the rest on a phone, and at the foot of the side menu. */}
        <div className="contents md:flex md:flex-none md:flex-col md:gap-1">
          <Notifications isWide={isWide} />
          {item(settings)}
        </div>
        {/* In a side menu it would be a place out of sight that something dragged could be over. */}
        {isBar && hidden.length > 0 && <More hidden={hidden} open={isMoreOpen} onOpenChange={setIsMoreOpen} />}
      </nav>
    </ArrangeMenu>
  )
}

interface Place {
  id: string
  to: string
  label: string
  picture: (className: string) => ReactNode
  isCurrent: boolean
  isDashboard: boolean
}

interface MoreProps {
  /** In the menu's order. */
  hidden: Place[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** What a phone's bar has no room for. */
function More({ hidden, open, onOpenChange }: MoreProps) {
  const { arrange } = useSharedDashboards()
  const spot = useMoreSpot()
  return (
    // While dashboards are dragged, one can go from here to the bar.
    <DropdownMenu open={open} onOpenChange={onOpenChange} modal={!arrange}>
      <DropdownMenuTrigger
        ref={spot}
        aria-current={hidden.some(({ isCurrent }) => isCurrent) ? 'page' : undefined}
        className={cn(menuItem(false), 'md:hidden')}
      >
        <Ellipsis className={menuIcon(false)} />
        More
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" aria-label="More">
        {/* It opens upward, so what comes next in the menu is nearest to the button. */}
        {hidden.toReversed().map((place, index, all) => (
          <Fragment key={place.id}>
            {all[index - 1]?.isDashboard === false && place.isDashboard && <DropdownMenuSeparator />}
            {place.isDashboard ? <ArrangedMoreItem {...place} /> : <MoreItem {...place} />}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function MoreItem({ to, label, picture, isCurrent, drag }: Place & { drag?: ReturnType<typeof useArranged> }) {
  return (
    <DropdownMenuItem
      {...drag?.spot}
      render={<Link to={to} aria-current={isCurrent ? 'page' : undefined} />}
      className={cn('aria-[current=page]:text-primary', drag?.spot.className)}
    >
      {picture('size-5 flex-none')}
      <span className="truncate">{label}</span>
      {drag?.hasHandle && <Handle className="ml-auto size-5" />}
    </DropdownMenuItem>
  )
}

const ArrangedMoreItem = (place: Place) => <MoreItem {...place} drag={useArranged(place.id)} />

const FADE_MS = 1000
// How much black the backdrop lays over the very top of a photo. It matches the gradient's `from-black/45`.
const TOP_SHADE = 0.45
/** How much more black a blurred photo has over it, so that small words read on the brightest one. */
const SOFT_SHADE = 0.55

interface BackdropProps {
  photo: NonNullable<ReturnType<typeof useBackground>>
  /** Blurred and darkened, for a page of words. */
  isSoft: boolean
}

/**
 * The photo, behind the menu as well as the page, so both can be glass over it. While it shows, the whole document
 * takes the glass colors in theme.css, which reaches menus and dialogs drawn outside this tree.
 */
function Backdrop({ photo, isSoft }: BackdropProps) {
  // The photo that has finished fading in. It stays underneath while the next one loads and fades in over it.
  const [settled, setSettled] = useState<typeof photo>()
  const [loaded, setLoaded] = useState<string>()
  useLayoutEffect(() => {
    document.documentElement.dataset.photo = isSoft ? 'soft' : ''
    return () => void delete document.documentElement.dataset.photo
  }, [isSoft])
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
  const under = (color: Rgb) => shade(shade(shade(color, isSoft ? SOFT_SHADE : 0), TOP_SHADE), photo.dim)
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
      {settled && <Picture key={settled.src} src={settled.src} isSoft={isSoft} onLoad={measure} />}
      {isArriving && (
        <Picture
          key={photo.src}
          src={photo.src}
          isSoft={isSoft}
          onLoad={() => {
            setLoaded(photo.src)
            measure()
          }}
          onError={() => void photoFailed(photo.id)}
          className={cn(
            'transition-opacity duration-1000 ease-in-out motion-reduce:duration-0',
            !hasLoaded && 'opacity-0'
          )}
        />
      )}
      <div
        className="absolute inset-0 bg-black transition-opacity duration-300 motion-reduce:transition-none"
        style={{ opacity: isSoft ? SOFT_SHADE : 0 }}
      />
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

interface PictureProps {
  src: string
  isSoft: boolean
  onLoad: () => void
  onError?: () => void
  className?: string
}

/**
 * A photo, with a small blurred copy over it for a page of words. The copy is made once: a blur in CSS is worked out
 * again for every frame of a fade, which a device without a graphics chip is slow at. A photo
 * that can't be copied is blurred in CSS instead.
 */
function Picture({ src, isSoft, onLoad, onError, className }: PictureProps) {
  const soft = useRef<HTMLCanvasElement>(null)
  const [hasCopy, setHasCopy] = useState(false)
  return (
    <div className={cn('absolute inset-0', className)}>
      <img
        src={src}
        alt=""
        onLoad={({ currentTarget }) => {
          setHasCopy(drawSoft(currentTarget, soft.current!))
          onLoad()
        }}
        onError={onError}
        className={cn(
          'absolute inset-0 size-full object-cover transition-[visibility,filter,scale] duration-300 motion-reduce:transition-none',
          // Hidden once the copy covers it, so it isn't drawn for nothing.
          isSoft && (hasCopy ? 'invisible' : 'scale-112 blur-[32px]')
        )}
      />
      <canvas
        ref={soft}
        aria-hidden
        className={cn(
          'absolute inset-0 size-full object-cover transition-opacity duration-300 motion-reduce:transition-none',
          !(isSoft && hasCopy) && 'opacity-0'
        )}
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

interface DestinationProps extends Place {
  isWide: boolean
  /** A phone has it behind More, and not in its bar. */
  isInMore: boolean
  drag?: ReturnType<typeof useArranged>
}

function Destination({ to, label, picture, isCurrent, isWide, isInMore, drag }: DestinationProps) {
  return (
    <Link
      {...drag?.spot}
      to={to}
      aria-current={isCurrent ? 'page' : undefined}
      // Names that someone chose can be longer than there is room for.
      title={label}
      className={cn(menuItem(isWide), 'relative', isInMore && 'max-md:hidden', drag?.spot.className)}
    >
      {picture(menuIcon(isWide))}
      <span className="max-w-full truncate">{label}</span>
      {drag?.hasHandle && (
        <Handle className={cn('absolute top-1.5 right-0.5 size-4', isWide && 'lg:static lg:ml-auto lg:size-5')} />
      )}
    </Link>
  )
}

const ArrangedDestination = (props: DestinationProps) => <Destination {...props} drag={useArranged(props.id)} />

/** Going to a page starts at its top. Going back returns to where you were. */
function useScrollMemory() {
  const main = useRef<HTMLElement>(null)
  const positions = useRef(new Map<string, number>())
  const { key, pathname } = useLocation()
  const [params] = useSearchParams()
  // Each dashboard is a page of its own, though they share a path.
  const page = pathname === '/' ? `/${params.get('page') ?? ''}` : pathname
  const type = useNavigationType()
  const isBack = type === 'POP'
  // A page can replace its own address, as a search does, and is then known by a new key.
  const latest = useRef(key)
  const from = useRef(pathname)
  useLayoutEffect(() => {
    latest.current = key
  }, [key])
  useLayoutEffect(() => {
    const element = main.current!
    const remembered = positions.current
    // Home names the dashboard that is showing in its address while the dashboards are arranged. It is still that one.
    if (type === 'REPLACE' && pathname === '/' && from.current === '/') remembered.set(key, element.scrollTop)
    else element.scrollTop = isBack ? (remembered.get(key) ?? 0) : 0
    from.current = pathname
    const remember = () => remembered.set(latest.current, element.scrollTop)
    element.addEventListener('scroll', remember, { passive: true })
    return () => element.removeEventListener('scroll', remember)
    // Typing in a search box changes the key but not the page, and shouldn't scroll.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [page, isBack])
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
