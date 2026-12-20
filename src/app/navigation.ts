import { Database, LayoutGrid, Puzzle, Settings, type LucideIcon } from 'lucide-react'

interface Destination {
  label: string
  icon: LucideIcon
  /** A page of ours. */
  to?: string
  /** A page of the standard admin UI, until we have our own. */
  href?: string
}

/** The main menu. See docs/structure.md. */
export const NAVIGATION: Destination[] = [
  { label: 'Dashboard', icon: LayoutGrid, href: '/admin/#/webapps' },
  { label: 'Data', icon: Database, href: '/admin/#/data/browser' },
  { label: 'Extensions', icon: Puzzle, to: '/extensions' },
  { label: 'Settings', icon: Settings, href: '/admin/#/serverConfiguration/settings' }
]
