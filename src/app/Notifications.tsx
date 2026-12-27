import { cn } from 'cn'
import { Bell } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useAccessRequests } from '@/notifications/AccessRequest'
import { useHousekeeping } from '@/notifications/housekeeping'
import { mostUrgent } from '@/notifications/model'
import { useBoatNotifications } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { menuIcon, menuItem } from './navigation'

const COLOR = { alert: 'bg-primary', warn: 'bg-warning', alarm: 'bg-destructive', emergency: 'bg-destructive' }

/** Notifications in the main menu, for everyone. It counts what is waiting and takes the color of the most urgent. */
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
  const notifications = useBoatNotifications()
  const count = notifications.filter((n) => !n.isAcknowledged).length + forAdmins
  const urgent = mostUrgent(notifications)
  const color = urgent ? COLOR[urgent.level] : 'bg-primary'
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
              'absolute -top-1.5 left-3 min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-medium text-primary-foreground ring-2 ring-card',
              color,
              isWide && 'lg:hidden'
            )}
          >
            {count}
          </span>
        )}
      </span>
      {/* The longest name in the menu, which is just wider than its place on the narrowest phones. */}
      <span className="max-w-full truncate max-[22rem]:tracking-tight">Notifications</span>
      {count > 0 && isWide && (
        <span
          className={cn(
            'ml-auto hidden min-w-6 rounded-full px-2 text-center text-sm font-medium text-primary-foreground lg:block',
            color
          )}
        >
          {count}
        </span>
      )}
    </Link>
  )
}
