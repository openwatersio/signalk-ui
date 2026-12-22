import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from 'cn'
import { Link, Outlet, useLocation, useNavigationType } from 'react-router'
import { useConnectionState } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { Spinner } from '@/components/Message'
import { AccountMenu } from './AccountMenu'
import { Logo } from './Logo'
import { menuIcon, menuItem, NAVIGATION, SETTINGS } from './navigation'
import { Notifications } from './Notifications'

/**
 * The menu around every page: a bar at the bottom on a phone, icons down the side on a small tablet, a full list on
 * anything wider. An open app gets the room, so the list stays as icons. Settings, notifications and the account sit
 * at its foot, so they are there whatever the page is.
 */
export function Shell() {
  const main = useScrollMemory()
  const { pathname } = useLocation()
  const isAdmin = useIsAdmin()
  const isWide = !pathname.startsWith('/apps/')
  return (
    <div className="flex h-full flex-col-reverse md:flex-row">
      <nav
        aria-label="Main"
        className={cn(
          'grid flex-none auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)] md:flex md:w-24 md:flex-col md:gap-1 md:border-t-0 md:border-r md:p-3',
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
          {/* Everything it lists so far is an admin's to deal with. */}
          {isAdmin && <Notifications isWide={isWide} />}
          <AccountMenu isWide={isWide} />
        </div>
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ConnectionNotice />
        <main ref={main} className="min-h-0 flex-1 scroll-pt-24 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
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
  useLayoutEffect(() => {
    const element = main.current!
    const remembered = positions.current
    element.scrollTop = isBack ? (remembered.get(key) ?? 0) : 0
    const remember = () => remembered.set(key, element.scrollTop)
    element.addEventListener('scroll', remember, { passive: true })
    return () => element.removeEventListener('scroll', remember)
    // Typing in a search box changes the key but not the page, and shouldn't scroll.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [pathname, isBack])
  return main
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
