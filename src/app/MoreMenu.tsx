import { createContext, use, type ReactNode } from 'react'
import { CircleHelp, Ellipsis, MonitorCog } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useIsAdmin } from '@/server/queries'

/** What every page of a section has in its More menu, after the page's own. */
export const SectionMenu = createContext<ReactNode>(undefined)

/** Ways out of this UI, on every page of Settings. */
export function SettingsMenu() {
  return (
    <>
      <DropdownMenuItem render={<a href="/documentation/" target="_blank" rel="noreferrer" />}>
        <CircleHelp /> Help
      </DropdownMenuItem>
      {useIsAdmin() && (
        <DropdownMenuItem render={<a href="/admin/" />}>
          <MonitorCog /> Standard admin UI
        </DropdownMenuItem>
      )}
    </>
  )
}

/** The less common things to do on a page. Not there when the page has none. */
export function MoreMenu({ children }: { children?: ReactNode }) {
  const shared = use(SectionMenu)
  if (!children && !shared) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="raised" size="icon" aria-label="More" />}>
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {children}
        {children && shared && <DropdownMenuSeparator />}
        {shared}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
