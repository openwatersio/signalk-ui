import { useState, type ReactNode } from 'react'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { RestartNeeded, useNeedsRestart } from './Restart'

interface Notification {
  id: string
  content: ReactNode
}

/** Everything that needs attention. Add new kinds here, and the bell and its list pick them up. */
function useNotifications(close: () => void): Notification[] {
  const needsRestart = useNeedsRestart()
  return needsRestart ? [{ id: 'restart', content: <RestartNeeded onRestart={close} /> }] : []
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
