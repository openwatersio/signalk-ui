import type { ReactNode } from 'react'
import { cn } from 'cn'
import { Bell } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { ButtonLink } from '@/components/ButtonLink'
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

/** Notifications in the side menu, for everyone. It counts what is waiting and takes the color of the most urgent. */
export function Notifications() {
  return <Counted>{(waiting) => <BellLink {...waiting} />}</Counted>
}

/** Notifications in the corner of every page on a phone. */
export function NotificationsBell() {
  return <Counted>{(waiting) => <BellButton {...waiting} />}</Counted>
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

function BellLink({ count, color }: PlaceProps) {
  const { pathname } = useLocation()
  return (
    <Link
      to="/notifications"
      aria-current={pathname === '/notifications' ? 'page' : undefined}
      aria-label={nameWith(count)}
      className={menuItem}
    >
      <span className="relative flex-none">
        <Bell className={menuIcon} />
        <Badge count={count} color={color} className="-top-1.5 left-3" />
      </span>
      <span className="max-w-full truncate">Notifications</span>
    </Link>
  )
}

function BellButton({ count, color }: PlaceProps) {
  const { pathname } = useLocation()
  return (
    <ButtonLink
      to="/notifications"
      variant="raised"
      size="icon"
      aria-current={pathname === '/notifications' ? 'page' : undefined}
      aria-label={nameWith(count)}
      title="Notifications"
      className="relative aria-[current=page]:text-primary"
    >
      <Bell />
      <Badge count={count} color={color} className="-top-1 -right-1" />
    </ButtonLink>
  )
}

/** How many are waiting, over the corner of the bell. */
function Badge({ count, color, className }: PlaceProps & { className: string }) {
  if (!count) return null
  return (
    <span
      className={cn(
        'absolute min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-medium text-primary-foreground ring-2 ring-card',
        color,
        className
      )}
    >
      {count}
    </span>
  )
}
