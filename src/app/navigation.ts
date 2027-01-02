import { cn } from 'cn'
import { Database, Puzzle, Settings, type LucideIcon } from 'lucide-react'

interface Destination {
  label: string
  icon: LucideIcon
  to: string
  /** Only admins see it. */
  admins?: boolean
}

/** After the dashboards in the main menu. See docs/specs/navigation.md. */
export const NAVIGATION: Destination[] = [
  { label: 'Data', icon: Database, to: '/data' },
  { label: 'Plugins', icon: Puzzle, to: '/plugins', admins: true }
]

/** Last in the menu, for everyone. It sits at the foot of a side menu with Notifications. */
export const SETTINGS: Destination = { label: 'Settings', icon: Settings, to: '/settings' }

/**
 * One item in the menu down the side. On a phone held sideways they are shorter and the logo goes, so all of
 * them show.
 */
export const menuItem = cn(
  'flex h-16 min-w-0 flex-none flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
  'hover:bg-muted/60 aria-[current=page]:bg-muted aria-[current=page]:text-primary [@media(max-height:28rem)]:h-12'
)

export const menuIcon = 'size-6 flex-none'
