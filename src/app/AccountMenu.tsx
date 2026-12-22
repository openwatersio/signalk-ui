import { CircleHelp, LogIn, LogOut, MonitorCog, SlidersHorizontal, User } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useIsAdmin, useLogin, useSignOut } from '@/server/queries'
import type { Look } from './look'
import { LOOKS, setTheme, useLook, useTheme } from './theme'

/** `beside` is for the main menu, where it opens toward the page. */
export function AccountMenu({ beside }: { beside?: boolean }) {
  const { data: login } = useLogin()
  const signOut = useSignOut()
  const theme = useTheme()
  const look = useLook()
  const isAdmin = useIsAdmin()
  const canSignIn = login?.authenticationRequired && login.status !== 'loggedIn'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="raised" size="icon" aria-label="Account and appearance" />}>
        <User />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={beside ? 'right' : 'bottom'}>
        {login?.username && (
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate px-3 py-2 text-base text-foreground">
              {login.username}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </DropdownMenuGroup>
        )}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 pt-2 text-sm">Appearance</DropdownMenuLabel>
          {/* Turning it off keeps the colors as they are, until someone picks others. */}
          <DropdownMenuCheckboxItem
            checked={theme === 'auto'}
            onCheckedChange={(checked) => setTheme(checked ? 'auto' : look)}
            closeOnClick={false}
          >
            Automatic
          </DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value={look}>
            {Object.entries(LOOKS).map(([value, label]) => (
              // Picking the colors already showing still turns Automatic off, which a change of value wouldn't catch.
              <DropdownMenuRadioItem
                key={value}
                value={value}
                closeOnClick={false}
                onClick={() => setTheme(value as Look)}
              >
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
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
        {canSignIn && (
          <DropdownMenuItem render={<Link to="/sign-in" />}>
            <LogIn /> Sign in
          </DropdownMenuItem>
        )}
        {login?.status === 'loggedIn' && (
          <DropdownMenuItem onClick={() => signOut.mutate()}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
