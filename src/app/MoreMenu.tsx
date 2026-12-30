import { createContext, use, useRef, type ReactNode } from 'react'
import { CircleHelp, Ellipsis, MonitorCog, RotateCw } from 'lucide-react'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useIsAdmin } from '@/server/queries'
import { isInPhoneApp } from './phoneApp'
import { useCanRestart, useIsInstalling, useRestart } from './Restart'

/** What every page of a section has in its More menu, after the page's own. */
export const SectionMenu = createContext<ReactNode>(undefined)

/** Restarting Signal K, and ways out of this UI, on every page of Settings. */
export function SettingsMenu() {
  return (
    <>
      {useCanRestart() && <Restart />}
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

/** On its own because it asks what is being installed, which Signal K only tells admins. */
function Restart() {
  const { ask } = useRestart()
  return (
    <>
      <DropdownMenuItem disabled={useIsInstalling()} onClick={ask}>
        <RotateCw /> Restart Signal K
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  )
}

/** The less common things to do on a page. Not there when the page has none. */
export function MoreMenu({ children }: { children?: ReactNode }) {
  const section = use(SectionMenu)
  const shared = isInPhoneApp() ? undefined : section
  if (!children && !shared) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="raised" size="icon" aria-label="More" />}>
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <Items>
          {children}
          {children && shared && <DropdownMenuSeparator />}
          {shared}
        </Items>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Says how tall the open menu is, so a toast goes below it. */
function Items({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  usePublishedHeight(box, '--open-menu')
  return <div ref={box}>{children}</div>
}
