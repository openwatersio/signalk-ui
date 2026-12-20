import { useState, type ReactNode } from 'react'
import { Bell, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import type { Extension } from '@/extensions/model'
import { listNames } from '@/extensions/ExtensionList'
import { useUpdates } from '@/extensions/useUpdates'
import { Link } from 'react-router'
import { RestartNeeded, useNeedsRestart } from './Restart'

interface Notification {
  id: string
  content: ReactNode
}

/** Everything that needs attention. Add new kinds here, and the bell and its list pick them up. */
function useNotifications(close: () => void): Notification[] {
  const needsRestart = useNeedsRestart()
  const { available } = useUpdates()
  const notifications: Notification[] = []
  if (needsRestart) notifications.push({ id: 'restart', content: <RestartNeeded onRestart={close} /> })
  if (available.length)
    notifications.push({ id: 'updates', content: <UpdatesAvailable extensions={available} onOpen={close} /> })
  return notifications
}

function UpdatesAvailable({ extensions, onOpen }: { extensions: Extension[]; onOpen: () => void }) {
  const count = extensions.length
  return (
    <Link
      to="/extensions/updates"
      onClick={onOpen}
      className="-m-2 flex min-w-0 flex-1 items-center gap-4 rounded-lg p-2 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="min-w-0 flex-1">
        <span className="block leading-snug font-medium">
          {count === 1 ? '1 extension has an update' : `${count} extensions have updates`}
        </span>
        <span className="block truncate text-sm text-muted-foreground">{listNames(extensions)}</span>
      </span>
      <ChevronRight className="size-5 flex-none text-muted-foreground/70" />
    </Link>
  )
}

export function Notifications() {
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
      <PopoverContent align="end">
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
