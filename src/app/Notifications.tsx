import { cn } from 'cn'
import { Bell } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useHousekeeping } from '@/notifications/housekeeping'
import { useBoatNotifications } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { menuIcon, menuItem } from './navigation'

const DOT = { alert: 'bg-primary', warn: 'bg-warning', alarm: 'bg-destructive', emergency: 'bg-destructive' }

/** The bell in the main menu, for everyone. It counts what is waiting and takes the color of the most urgent. */
export function Notifications({ isWide }: { isWide: boolean }) {
  return useIsAdmin() ? <ForAdmins isWide={isWide} /> : <BellLink isWide={isWide} />
}

/** Admins also wait on what Signal K itself needs, which only they can ask the server for. */
function ForAdmins({ isWide }: { isWide: boolean }) {
  return <BellLink isWide={isWide} housekeeping={useHousekeeping().length} />
}

function BellLink({ isWide, housekeeping = 0 }: { isWide: boolean; housekeeping?: number }) {
  const { pathname } = useLocation()
  // One that was acknowledged stays listed while it lasts, and no longer waits on anyone.
  const waiting = useBoatNotifications().filter((n) => !n.isAcknowledged)
  const count = waiting.length + housekeeping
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
