import { useState, type ReactNode } from 'react'
import { Bell, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import type { Extension } from '@/extensions/model'
import { listNames } from '@/extensions/ExtensionList'
import { useHistoryProviders } from '@/extensions/useHistoryProviders'
import { useUpdates } from '@/extensions/useUpdates'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { requestTitle } from '@/pages/AccessRequestsPage'
import { queries, useLogin } from '@/server/queries'
import type { AccessRequest } from '@/server/types'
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
        <Item to="/settings/server" onOpen={close} title="Signal K has an update" line={`Version ${serverUpdate}`} />
      )
    })
  if (available.length)
    notifications.push({ id: 'updates', content: <UpdatesAvailable extensions={available} onOpen={close} /> })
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

function UpdatesAvailable({ extensions, onOpen }: { extensions: Extension[]; onOpen: () => void }) {
  const count = extensions.length
  return (
    <Item
      to="/extensions/updates"
      onOpen={onOpen}
      title={count === 1 ? '1 extension has an update' : `${count} extensions have updates`}
      line={listNames(extensions)}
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

/** `beside` is for the main menu, where it opens toward the page. */
export function Notifications({ beside }: { beside?: boolean }) {
  const [isOpen, setIsOpen] = useState(false)
  const notifications = useNotifications(() => setIsOpen(false))
  const count = notifications.length
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="raised"
            size="icon"
            className="relative"
            aria-label={count ? `Notifications, ${count} waiting` : 'Notifications'}
          />
        }
      >
        <Bell />
        {count > 0 && <span className="absolute top-2.5 right-2.5 size-2.5 rounded-full bg-primary ring-2 ring-card" />}
      </PopoverTrigger>
      <PopoverContent align="end" side={beside ? 'right' : 'bottom'}>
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
