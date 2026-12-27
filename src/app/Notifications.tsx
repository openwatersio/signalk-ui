import { createContext, use, type ReactNode } from 'react'
import { cn } from 'cn'
import { Bell } from 'lucide-react'
import { useLocation } from 'react-router'
import { ButtonLink } from '@/components/ButtonLink'
import { useAccessRequests } from '@/notifications/AccessRequest'
import { useHousekeeping } from '@/notifications/housekeeping'
import { useBoatNotifications } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'

const DOT = { alert: 'bg-primary', warn: 'bg-warning', alarm: 'bg-destructive', emergency: 'bg-destructive' }

/** How many of those only an admin can deal with are waiting. */
const ForAdmins = createContext(0)

/**
 * Counts them once for every page, since asking again with each page's bell would have the server list its plugins
 * whenever someone goes to another page.
 */
export function WaitingForAdmins({ children }: { children: ReactNode }) {
  return useIsAdmin() ? <Counted>{children}</Counted> : children
}

function Counted({ children }: { children: ReactNode }) {
  const { requests, failed } = useAccessRequests()
  // Requests that can't be loaded count as one, since the page then has something to say.
  return <ForAdmins value={requests.length + (failed ? 1 : 0) + useHousekeeping().length}>{children}</ForAdmins>
}

/** The bell beside every page's buttons, for everyone. It counts what is waiting and takes the color of the most urgent. */
export function Notifications() {
  const { pathname } = useLocation()
  // One that was acknowledged stays listed while it lasts, and no longer waits on anyone.
  const waiting = useBoatNotifications().filter((n) => !n.isAcknowledged)
  const count = waiting.length + use(ForAdmins)
  const isCurrent = pathname === '/notifications'
  return (
    <ButtonLink
      to="/notifications"
      variant="raised"
      size="icon"
      aria-current={isCurrent ? 'page' : undefined}
      aria-label={count ? `Notifications, ${count} waiting` : 'Notifications'}
      className={cn('relative', isCurrent && 'text-primary')}
    >
      <Bell />
      {count > 0 && (
        <span
          className={cn(
            'absolute -top-1 -right-1 min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-medium text-primary-foreground ring-2 ring-background',
            waiting[0] ? DOT[waiting[0].level] : 'bg-primary'
          )}
        >
          {count}
        </span>
      )}
    </ButtonLink>
  )
}
