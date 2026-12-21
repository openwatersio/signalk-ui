import type { ReactNode } from 'react'
import { Ellipsis, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useIsAdmin } from '@/server/queries'
import { useRestart } from './Restart'

/** The less common things to do: the page's own, then the ones every page has. */
export function MoreMenu({ children }: { children?: ReactNode }) {
  const { ask } = useRestart()
  const isAdmin = useIsAdmin()
  if (!isAdmin && !children) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="raised" size="icon" aria-label="More" />}>
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {children}
        {isAdmin && (
          <DropdownMenuItem onClick={ask}>
            <RotateCw /> Restart Signal K
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
