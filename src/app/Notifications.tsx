import { useState, type ReactNode } from 'react'
import { cn } from 'cn'
import { Bell, ChevronRight } from 'lucide-react'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import type { Addon } from '@/addons/model'
import { listNames } from '@/addons/AddonList'
import { useHistoryProviders } from '@/addons/useHistoryProviders'
import { useUpdates } from '@/addons/useUpdates'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { requestTitle } from '@/pages/AccessRequestsPage'
import { VERSION_ADDRESS } from '@/settings/pages'
import { queries, useLogin } from '@/server/queries'
import type { AccessRequest } from '@/server/types'
import { menuIcon, menuItem, useIsBeside } from './navigation'
import { RestartNeeded, useNeedsRestart } from './Restart'

interface Notification {
  id: string
  content: ReactNode
}

/** Everything that needs attention. Add new kinds here, and the bell and its list pick them up. */
function useNotifications(close: () => void): Notification[] {
  const needsRestart = useNeedsRestart()
  const { available } = useUpdates()
  const requests = useAccessRequests()
  const history = useHistoryProviders()
  const notifications: Notification[] = []
  if (requests.length)
    notifications.push({ id: 'access', content: <AccessRequested requests={requests} onOpen={close} /> })
  if (needsRestart) notifications.push({ id: 'restart', content: <RestartNeeded onRestart={close} /> })
  const serverUpdate = useQuery(queries.store).data?.serverUpdate
  if (serverUpdate)
    notifications.push({
      id: 'server',
      content: (
        <Item to={VERSION_ADDRESS} onOpen={close} title="Signal K has an update" line={`Version ${serverUpdate}`} />
      )
    })
  if (available.length)
    notifications.push({ id: 'updates', content: <UpdatesAvailable addons={available} onOpen={close} /> })
  // One that was uninstalled isn't coming back, so there is nothing to wait for.
  if (history.missing?.isInstalled)
    notifications.push({
      id: 'history',
      content: (
        <Item
          to="/settings/history"
          onOpen={close}
          title={`${history.missing.name} isn’t keeping history`}
          line={history.inUse ? `${history.inUse.name} is answering for now` : 'Nothing else can answer'}
        />
      )
    })
  return notifications
}

/** Only there with security on. */
function useAccessRequests() {
  const isOn = !!useLogin().data?.authenticationRequired
  return useQuery({ ...queries.accessRequests, enabled: isOn }).data ?? []
}

function AccessRequested({ requests, onOpen }: { requests: AccessRequest[]; onOpen: () => void }) {
  const count = requests.length
  return (
    <Item
      to="/settings/access-requests"
      onOpen={onOpen}
      title={count === 1 ? 'Someone is asking for access' : `${count} are asking for access`}
      line={new Intl.ListFormat('en').format(requests.map(requestTitle))}
    />
  )
}

function UpdatesAvailable({ addons, onOpen }: { addons: Addon[]; onOpen: () => void }) {
  const count = addons.length
  return (
    <Item
      to="/addons/updates"
      onOpen={onOpen}
      title={count === 1 ? '1 add-on has an update' : `${count} add-ons have updates`}
      line={listNames(addons)}
    />
  )
}

/** A notification that leads to the page where it is dealt with. */
function Item({ to, onOpen, title, line }: { to: string; onOpen: () => void; title: string; line: string }) {
  return (
    <Link
      to={to}
      onClick={onOpen}
      className="-m-2 flex min-w-0 flex-1 items-center gap-4 rounded-lg p-2 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="min-w-0 flex-1">
        <span className="block leading-snug font-medium">{title}</span>
        <span className="block truncate text-sm text-muted-foreground">{line}</span>
      </span>
      <ChevronRight className="size-5 flex-none text-muted-foreground/70" />
    </Link>
  )
}

/** The bell in the main menu. Its list opens beside the menu, or above it on a phone. */
export function Notifications({ isWide }: { isWide: boolean }) {
  const [isOpen, setIsOpen] = useState(false)
  const notifications = useNotifications(() => setIsOpen(false))
  const isBeside = useIsBeside()
  const count = notifications.length
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={menuItem(isWide)}
            aria-label={count ? `Notifications, ${count} waiting` : 'Notifications'}
          />
        }
      >
        <span className="relative flex-none">
          <Bell className={menuIcon(isWide)} />
          {count > 0 && (
            <span
              className={cn(
                'absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-card',
                isWide && 'lg:hidden'
              )}
            />
          )}
        </span>
        <span className="max-w-full truncate">Notifications</span>
        {count > 0 && isWide && (
          <span className="ml-auto hidden min-w-6 rounded-full bg-primary px-2 text-center text-sm font-medium text-primary-foreground lg:block">
            {count}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" side={isBeside ? 'right' : 'top'}>
        <PopoverTitle>Notifications</PopoverTitle>
        {count ? (
          <ul className="mt-2 divide-y">
            {notifications.map(({ id, content }) => (
              <li key={id} className="flex items-center gap-4 py-3 last:pb-0">
                {content}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-muted-foreground">Nothing needs your attention.</p>
        )}
      </PopoverContent>
    </Popover>
  )
}
