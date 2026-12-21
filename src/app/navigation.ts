import { Database, LayoutGrid, Puzzle, Settings, type LucideIcon } from 'lucide-react'

interface Destination {
  label: string
  icon: LucideIcon
  to: string
  /** Other addresses that belong to it. */
  also?: string
  /** Only admins see it. */
  admins?: boolean
}

/** The main menu. See docs/structure.md. */
export const NAVIGATION: Destination[] = [
  { label: 'Dashboard', icon: LayoutGrid, to: '/', also: '/apps/' },
  { label: 'Data', icon: Database, to: '/data' },
  { label: 'Extensions', icon: Puzzle, to: '/extensions', admins: true },
  { label: 'Settings', icon: Settings, to: '/settings', admins: true }
]
