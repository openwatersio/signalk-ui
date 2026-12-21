import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from 'cn'
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router'
import { useConnectionState } from '@/server/connection'
import { Spinner } from '@/components/Message'
import { Logo } from './Logo'
import { NAVIGATION } from './navigation'

/** The menu around every page: a bar at the bottom on a phone, icons down the side on a small tablet, a full list on anything wider. */
export function Shell() {
  const main = useScrollMemory()
  return (
    <div className="flex h-full flex-col-reverse md:flex-row">
      <nav
        aria-label="Main"
        className="grid flex-none auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)] md:flex md:w-24 md:flex-col md:gap-1 md:border-t-0 md:border-r md:p-3 lg:w-60"
      >
        <p className="hidden justify-center px-2 pt-3 pb-4 md:flex lg:justify-start">
          <Logo className="h-8 lg:hidden" />
          <Logo name className="hidden h-8 lg:block" />
        </p>
        {NAVIGATION.map(({ label, icon: Icon, to, href }) => {
          const className = cn(
            'flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
            'md:h-16 md:rounded-xl md:hover:bg-muted/60 lg:h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-base lg:font-normal lg:text-foreground',
            'aria-[current=page]:text-primary md:aria-[current=page]:bg-muted lg:aria-[current=page]:text-primary'
          )
          const content = (
            <>
              <Icon className="size-6 lg:size-5" />
              {label}
            </>
          )
          return to ? (
            <NavLink key={label} to={to} className={className}>
              {content}
            </NavLink>
          ) : (
            <a key={label} href={href} className={className}>
              {content}
            </a>
          )
        })}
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

/** Going to a page starts at its top. Going back returns to where you were. */
function useScrollMemory() {
  const main = useRef<HTMLElement>(null)
  const positions = useRef(new Map<string, number>())
  const { key, pathname, state } = useLocation()
  const isBack = useNavigationType() === 'POP'
  // Opening something beside a list, as in a column view, keeps the list where it was.
  const stays = (state as { stay?: boolean } | null)?.stay
  useLayoutEffect(() => {
    const element = main.current!
    const remembered = positions.current
    if (isBack) element.scrollTop = remembered.get(key) ?? 0
    else if (!stays) element.scrollTop = 0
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
