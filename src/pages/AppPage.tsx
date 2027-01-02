import { useEffect, useRef, useState } from 'react'
import { cn } from 'cn'
import { ExternalLink, RotateCw } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { NAVIGATION, SETTINGS } from '@/app/navigation'
import { NotificationsBell } from '@/app/Notifications'
import { useIsPhoneSize } from '@/app/phoneSize'
import { useTitle } from '@/app/title'
import { ButtonLink } from '@/components/ButtonLink'
import { Loaded, Message } from '@/components/Message'
import { MoreMenu } from '@/app/MoreMenu'
import { BackButton } from '@/components/Page'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { AppFrame } from '@/home/AppFrame'
import { useApps } from '@/home/useApps'
import { useLayout } from '@/home/useLayout'
import { useIsAdmin } from '@/server/queries'

/** An app under a slim bar of ours, which is there whatever happened to the app, so there is always a way back. */
export function AppPage() {
  const { id } = useParams()
  const apps = useApps()
  // Where the app was when it was last reloaded.
  const [reloaded, setReloaded] = useState({ id, open: '', count: 0 })
  const frame = useRef<HTMLDivElement>(null)
  const { markUsed, isPending } = useLayout()
  const app = apps.data?.find((each) => each.id === id)
  const isHere = !!app
  // An app has no page frame to name it.
  useTitle(app?.name)
  useEffect(() => {
    if (id && isHere && !isPending) markUsed(id)
  }, [id, isHere, isPending, markUsed])
  const bar = useRef<HTMLDivElement>(null)
  usePublishedHeight(bar, '--page-bar')
  const isPhoneSize = useIsPhoneSize()
  return (
    <div
      className={cn(
        'flex h-full flex-col',
        // The app can't tell where the camera and the system's own bar are.
        // Under it, the main menu's frame keeps clear of that on a phone held upright.
        isPhoneSize &&
          'pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] md:pb-[env(safe-area-inset-bottom)]'
      )}
    >
      <div ref={bar} data-page-bar className="flex flex-none items-center gap-2 border-b bg-card px-3 py-1.5">
        {/* Going back in a browser without `navigation` would undo what was done in the app before it leaves it. */}
        <BackButton to="/" up={!('navigation' in window)} />
        {app ? (
          <h1 className="min-w-0 flex-1 truncate px-1 text-lg font-semibold">{app.name}</h1>
        ) : (
          <span className="flex-1" />
        )}
        {(app || isPhoneSize) && (
          <MoreMenu>
            {isPhoneSize && <Places />}
            {isPhoneSize && app && <DropdownMenuSeparator />}
            {app && (
              <>
                <DropdownMenuItem
                  onClick={() =>
                    setReloaded(({ count }) => ({ id, open: placeIn(frame.current) ?? app.open, count: count + 1 }))
                  }
                >
                  <RotateCw /> Reload
                </DropdownMenuItem>
                <DropdownMenuItem render={<a href={app.open} target="_blank" rel="noreferrer" />}>
                  <ExternalLink /> Open in new tab
                </DropdownMenuItem>
              </>
            )}
          </MoreMenu>
        )}
        {isPhoneSize && <NotificationsBell />}
      </div>
      <div ref={frame} className="min-h-0 flex-1 overflow-y-auto">
        <Loaded query={apps} what="this app">
          {() =>
            app ? (
              <AppFrame
                key={reloaded.count}
                app={reloaded.id === id && reloaded.open ? { ...app, open: reloaded.open } : app}
              />
            ) : (
              <Message isPage title="This app isn’t here" action={<ButtonLink to="/">See the boat’s apps</ButtonLink>}>
                It may have been disabled or uninstalled.
              </Message>
            )
          }
        </Loaded>
      </div>
    </div>
  )
}

/** The main menu's places after the dashboards, which Back leads to. Notifications has its bell beside this. */
function Places() {
  const isAdmin = useIsAdmin()
  const item = ({ label, icon: Icon, to }: typeof SETTINGS) => (
    <DropdownMenuItem key={to} render={<Link to={to} />}>
      <Icon /> {label}
    </DropdownMenuItem>
  )
  return (
    <>
      {NAVIGATION.filter(({ admins }) => isAdmin || !admins).map(item)}
      {item(SETTINGS)}
    </>
  )
}

/** The address an app has gone to in its frame. Nothing when it can't be seen, as on another site or after an error. */
function placeIn(holder: HTMLElement | null) {
  const address = holder?.querySelector('iframe')?.contentDocument?.URL
  return address?.startsWith('http') ? address : undefined
}
