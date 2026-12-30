import type { ReactNode } from 'react'
import { cn } from 'cn'
import { Bell } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useAccessRequests } from '@/notifications/AccessRequest'
import { useHousekeeping } from '@/notifications/housekeeping'
import { mostUrgent } from '@/notifications/model'
import { useBoatNotifications } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { menuIcon, menuItem } from './navigation'

const COLOR = { alert: 'bg-primary', warn: 'bg-warning', alarm: 'bg-destructive', emergency: 'bg-destructive' }

interface PlaceProps {
  count: number
  /** The background of the most urgent one. */
  color: string
}

/** Notifications in the main menu, for everyone. It counts what is waiting and takes the color of the most urgent. */
export function Notifications({ isWide }: { isWide: boolean }) {
  return <Counted>{(waiting) => <BellLink isWide={isWide} {...waiting} />}</Counted>
}

/** Notifications in the menu of an open app, on a phone. */
export function NotificationsItem() {
  return (
    <Counted>
      {({ count, color }) => (
        <DropdownMenuItem render={<Link to="/notifications" aria-label={nameWith(count)} />}>
          <Bell /> Notifications
          {count > 0 && (
            <span
              className={cn(
                'ml-auto min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-medium text-primary-foreground',
                color
              )}
            >
              {count}
            </span>
          )}
        </DropdownMenuItem>
      )}
    </Counted>
  )
}

const nameWith = (count: number) => (count ? `Notifications, ${count} waiting` : 'Notifications')

function Counted({ children }: { children: (waiting: PlaceProps) => ReactNode }) {
  return useIsAdmin() ? <ForAdmins>{children}</ForAdmins> : <Count>{children}</Count>
}

/** Admins also wait on access requests and what Signal K itself needs, which only they can ask the server for. */
function ForAdmins({ children }: { children: (waiting: PlaceProps) => ReactNode }) {
  const { requests, failed } = useAccessRequests()
  // Requests that can't be loaded count as one, since the page then has something to say.
  return <Count forAdmins={requests.length + (failed ? 1 : 0) + useHousekeeping().length}>{children}</Count>
}

function Count({ forAdmins = 0, children }: { forAdmins?: number; children: (waiting: PlaceProps) => ReactNode }) {
  // One that was acknowledged stays listed while it lasts, and no longer waits on anyone.
  const notifications = useBoatNotifications()
  const count = notifications.filter((n) => !n.isAcknowledged).length + forAdmins
  const urgent = mostUrgent(notifications)
  return children({ count, color: urgent ? COLOR[urgent.level] : 'bg-primary' })
}

function BellLink({ isWide, count, color }: PlaceProps & { isWide: boolean }) {
  const { pathname } = useLocation()
  return (
    <Link
      to="/notifications"
      aria-current={pathname === '/notifications' ? 'page' : undefined}
      aria-label={nameWith(count)}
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
