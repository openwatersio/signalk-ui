import { useState } from 'react'
import { cn } from 'cn'
import { CircleHelp, Image, LogIn, LogOut, MonitorCog, SlidersHorizontal, User } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { Confirm } from '@/components/Confirm'
import { hasUnsaved } from '@/components/LeaveGuard'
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
import { BackgroundPicker } from '@/home/BackgroundPicker'
import { useIsAdmin, useLogin, useSignOut } from '@/server/queries'
import type { Look } from './look'
import { menuIcon, menuItem, SETTINGS, useIsBeside } from './navigation'
import { LOOKS, setTheme, useLook, useTheme } from './theme'

/** Who is signed in, in the main menu. Its menu opens beside the main menu, or above it on a phone. */
export function AccountMenu({ isWide }: { isWide: boolean }) {
  const { data: login } = useLogin()
  const signOut = useSignOut()
  const theme = useTheme()
  const look = useLook()
  const isAdmin = useIsAdmin()
  const isBeside = useIsBeside()
  const [isAsking, setIsAsking] = useState(false)
  const [isPicking, setIsPicking] = useState(false)
  // A phone has no room for Settings in the bar, so it is in this menu there and this is where it shows as current.
  const isInSettings = useLocation().pathname.startsWith(SETTINGS.to)
  const canSignIn = login?.authenticationRequired && login.status !== 'loggedIn'
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label="Account and appearance"
              className={cn(menuItem(isWide), isInSettings && 'max-md:text-primary')}
            />
          }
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
            <DropdownMenuItem onClick={() => setIsPicking(true)}>
              <Image /> Home background…
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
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
      <BackgroundPicker open={isPicking} onClose={() => setIsPicking(false)} />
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
