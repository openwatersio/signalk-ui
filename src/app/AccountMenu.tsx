import { useState } from 'react'
import { cn } from 'cn'
import { CircleHelp, LogIn, LogOut, MonitorCog, RotateCw, SlidersHorizontal, User } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { Confirm } from '@/components/Confirm'
import { hasUnsaved } from '@/components/LeaveGuard'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useIsAdmin, useLogin, useSignOut } from '@/server/queries'
import { menuIcon, menuItem, SETTINGS, useIsBeside } from './navigation'
import { useCanRestart, useRestart } from './Restart'

/** Who is signed in, in the main menu. Its menu opens beside the main menu, or above it on a phone. */
export function AccountMenu({ isWide }: { isWide: boolean }) {
  const { data: login } = useLogin()
  const signOut = useSignOut()
  const isAdmin = useIsAdmin()
  const { ask } = useRestart()
  const canRestart = useCanRestart()
  const isBeside = useIsBeside()
  const [isAsking, setIsAsking] = useState(false)
  // A phone has no room for Settings in the bar, so it is in this menu there and this is where it shows as current.
  const isInSettings = useLocation().pathname.startsWith(SETTINGS.to)
  const canSignIn = login?.authenticationRequired && login.status !== 'loggedIn'
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<button type="button" className={cn(menuItem(isWide), isInSettings && 'max-md:text-primary')} />}
        >
          <User className={menuIcon(isWide)} />
          <span className="max-w-full truncate">Account</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side={isBeside ? 'right' : 'top'}>
          {login?.username && (
            <DropdownMenuGroup>
              <DropdownMenuLabel className="truncate px-3 py-2 text-base text-foreground">
                {login.username}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
            </DropdownMenuGroup>
          )}
          {isAdmin && (
            <DropdownMenuItem className="md:hidden" render={<Link to={SETTINGS.to} />}>
              <SETTINGS.icon /> {SETTINGS.label}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem render={<Link to="/preferences" />}>
            <SlidersHorizontal /> Preferences
          </DropdownMenuItem>
          <DropdownMenuItem render={<a href="/documentation/" target="_blank" rel="noreferrer" />}>
            <CircleHelp /> Help
          </DropdownMenuItem>
          {isAdmin && (
            <DropdownMenuItem render={<a href="/admin/" />}>
              <MonitorCog /> Standard admin UI
            </DropdownMenuItem>
          )}
          {canRestart && (
            <DropdownMenuItem onClick={ask}>
              <RotateCw /> Restart Signal K
            </DropdownMenuItem>
          )}
          {canSignIn && (
            <DropdownMenuItem render={<Link to="/sign-in" />}>
              <LogIn /> Sign in
            </DropdownMenuItem>
          )}
          {login?.status === 'loggedIn' && (
            // Signing out isn't a change of page, so nothing else asks about what would be lost.
            <DropdownMenuItem onClick={() => (hasUnsaved() ? setIsAsking(true) : signOut.mutate())}>
              <LogOut /> Sign out
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Confirm
        open={isAsking}
        title="Sign out without saving?"
        action="Sign out"
        cancel="Keep editing"
        destructive
        onConfirm={() => signOut.mutate()}
        onClose={() => setIsAsking(false)}
      >
        Your changes will be lost.
      </Confirm>
    </>
  )
}
