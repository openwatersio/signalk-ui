import { cn } from 'cn'
import { Database, House, Puzzle, Settings, type LucideIcon } from 'lucide-react'

interface Destination {
  label: string
  icon: LucideIcon
  to: string
  /** Other addresses that belong to it. */
  also?: string
  /** Only admins see it. */
  admins?: boolean
}

/** The top of the main menu. See docs/structure.md. */
export const NAVIGATION: Destination[] = [
  { label: 'Home', icon: House, to: '/', also: '/apps/' },
  { label: 'Data', icon: Database, to: '/data' },
  { label: 'Plugins', icon: Puzzle, to: '/plugins', admins: true }
]

/** Last in the menu, for everyone. It sits at the foot of a side menu with notifications. */
export const SETTINGS: Destination = { label: 'Settings', icon: Settings, to: '/settings', also: '/preferences' }

/** One item in the main menu, a link or a button. `isWide` is false while an app has the room. */
export const menuItem = (isWide: boolean) =>
  cn(
    'flex h-14 min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
    'aria-[current=page]:text-primary md:h-16 md:rounded-xl md:hover:bg-muted/60 md:aria-[current=page]:bg-muted md:data-[popup-open]:bg-muted',
    isWide &&
      'lg:h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-base lg:font-normal lg:text-foreground lg:aria-[current=page]:text-primary'
  )

export const menuIcon = (isWide: boolean) => cn('size-6 flex-none', isWide && 'lg:size-5')
