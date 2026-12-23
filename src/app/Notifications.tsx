import { cn } from 'cn'
import { Bell } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useAccessRequests } from '@/notifications/AccessRequest'
import { useHousekeeping } from '@/notifications/housekeeping'
import { useBoatNotifications } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { menuIcon, menuItem } from './navigation'

const DOT = { alert: 'bg-primary', warn: 'bg-warning', alarm: 'bg-destructive', emergency: 'bg-destructive' }

/** The bell in the main menu, for everyone. It counts what is waiting and takes the color of the most urgent. */
export function Notifications({ isWide }: { isWide: boolean }) {
  return useIsAdmin() ? <ForAdmins isWide={isWide} /> : <BellLink isWide={isWide} />
}

/** Admins also wait on access requests and what Signal K itself needs, which only they can ask the server for. */
function ForAdmins({ isWide }: { isWide: boolean }) {
  const { requests, failed } = useAccessRequests()
  // Requests that can't be loaded count as one, since the page then has something to say.
  return <BellLink isWide={isWide} forAdmins={requests.length + (failed ? 1 : 0) + useHousekeeping().length} />
}

function BellLink({ isWide, forAdmins = 0 }: { isWide: boolean; forAdmins?: number }) {
  const { pathname } = useLocation()
  // One that was acknowledged stays listed while it lasts, and no longer waits on anyone.
  const waiting = useBoatNotifications().filter((n) => !n.isAcknowledged)
  const count = waiting.length + forAdmins
  const dot = waiting[0] ? DOT[waiting[0].level] : 'bg-primary'
  return (
    <Link
      to="/notifications"
      aria-current={pathname === '/notifications' ? 'page' : undefined}
      aria-label={count ? `Notifications, ${count} waiting` : 'Notifications'}
      className={menuItem(isWide)}
    >
      <span className="relative flex-none">
        <Bell className={menuIcon(isWide)} />
        {count > 0 && (
          <span
            className={cn(
              'absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-card',
              dot,
              isWide && 'lg:hidden'
            )}
          />
        )}
      </span>
      <span className="max-w-full truncate">Notifications</span>
      {count > 0 && isWide && (
        <span
          className={cn(
            'ml-auto hidden min-w-6 rounded-full px-2 text-center text-sm font-medium text-primary-foreground lg:block',
            dot
          )}
        >
          {count}
        </span>
      )}
    </Link>
  )
}
