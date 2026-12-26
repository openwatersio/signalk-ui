import { useEffect, useRef, useState } from 'react'
import { ExternalLink, RotateCw } from 'lucide-react'
import { useParams } from 'react-router'
import { useTitle } from '@/app/title'
import { ButtonLink } from '@/components/ButtonLink'
import { Loaded, Message } from '@/components/Message'
import { MoreMenu } from '@/app/MoreMenu'
import { Notifications } from '@/app/Notifications'
import { BackButton } from '@/components/Page'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { AppFrame } from '@/home/AppFrame'
import { useApps } from '@/home/useApps'
import { useLayout } from '@/home/useLayout'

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
  return (
    <div className="flex h-full flex-col">
      <div ref={bar} className="flex flex-none items-center gap-2 border-b bg-card px-3 py-1.5">
        {/* Going back in a browser without `navigation` would undo what was done in the app before it leaves it. */}
        <BackButton to="/" up={!('navigation' in window)} />
        {app ? (
          <h1 className="min-w-0 flex-1 truncate px-1 text-lg font-semibold">{app.name}</h1>
        ) : (
          <span className="flex-1" />
        )}
        <Notifications />
        {app && (
          <MoreMenu>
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
          </MoreMenu>
        )}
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

/** The address an app has gone to in its frame. Nothing when it can't be seen, as on another site or after an error. */
function placeIn(holder: HTMLElement | null) {
  const address = holder?.querySelector('iframe')?.contentDocument?.URL
  return address?.startsWith('http') ? address : undefined
}
