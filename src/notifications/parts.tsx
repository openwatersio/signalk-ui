import { useEffect, useRef, useState } from 'react'
import { cn } from 'cn'
import { BellOff, Check, Info, OctagonAlert, Siren, TriangleAlert, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Card } from '@/components/Card'
import { LEVEL_NAMES } from '@/data/meta'
import { ago } from '@/data/model'
import { useNow } from '@/data/useBoatData'
import { ServerError } from '@/server/http'
import { useAcknowledge, useCanWrite } from '@/server/queries'
import { useSaysOnPage } from './inView'
import { snoozeOf, type Snooze } from './sound'
import { sounder, useAlarming, useSnoozes, useSound } from './sounder'
import { titleOf, type BoatNotification, type UrgentLevel } from './model'

/** Each level has its own shape as well as a color, so they can be told apart at night and without color. */
const LOOK: Record<UrgentLevel, { icon: LucideIcon; color: string }> = {
  alert: { icon: Info, color: 'text-primary' },
  warn: { icon: TriangleAlert, color: 'text-warning' },
  alarm: { icon: OctagonAlert, color: 'text-destructive' },
  emergency: { icon: Siren, color: 'text-destructive' }
}

export const levelColor = (level: UrgentLevel) => LOOK[level].color

export function LevelIcon({ level, className }: { level: UrgentLevel; className?: string }) {
  const { icon: Icon, color } = LOOK[level]
  return <Icon role="img" aria-label={LEVEL_NAMES[level]} className={cn('size-6 flex-none', color, className)} />
}

const minutesLeft = (until: number, now: number) => `${Math.max(1, Math.ceil((until - now) / 60_000))} min`

/** Its level and where it stands: "Warning · 2 min ago", "Snoozed for 4 min", "Warning · acknowledged 5 min ago". */
export function standing(notification: BoatNotification, now: number, snooze?: Snooze) {
  const level = LEVEL_NAMES[notification.level]
  if (notification.isAcknowledged) {
    const when = ago(notification.acknowledgedAt, now)
    return `${level} · acknowledged${when ? ` ${when}` : ''}`
  }
  // Its icon says which level, and a phone hasn't room for both.
  // The page can have last drawn itself a little before the snooze.
  if (snooze?.until) return `Snoozed for ${minutesLeft(snooze.until, Math.max(now, snooze.at))}`
  if (snooze) return 'Snoozed until it ends'
  if (notification.isSilenced) return `${level} · silenced`
  const when = ago(notification.createdAt ?? notification.timestamp, now)
  return when ? `${level} · ${when}` : level
}

/** Whether this one should sound here and can't: a browser makes no sound until someone has touched the page. */
export const useIsUnheard = (key?: string) => {
  const isBlocked = useSound()?.is === 'blocked'
  return useAlarming().some((one) => one === key) && isBlocked
}

/** Where it stands, or how to hear it. */
export function Standing({ notification, now }: { notification: BoatNotification; now: number }) {
  const snooze = useSnooze(notification, now)
  const isUnheard = useIsUnheard(notification.key) && !snooze
  return isUnheard ? `${LEVEL_NAMES[notification.level]} · touch for sound` : standing(notification, now, snooze)
}

function whyNot(error: Error) {
  const status = error instanceof ServerError ? error.status : undefined
  if (status === 401 || status === 403) return 'You don’t have permission to answer notifications.'
  if (status === 400 || status === 404) return 'It may have ended, or been answered somewhere else.'
  return error.message
}

const LENGTHS = [
  { words: 'For 5 minutes', ms: 5 * 60_000 },
  { words: 'For 1 hour', ms: 60 * 60_000 },
  { words: 'Until it ends', ms: 'untilItEnds' }
] as const

/** One that is snoozed on this device, if it still is. */
const useSnooze = (notification: BoatNotification, now: number) => snoozeOf(useSnoozes(), notification, now)

interface AnswersProps {
  notification: BoatNotification
  /** Whether someone is picking how long to snooze it, which is a bad time to take it away. */
  onPicking?: (isPicking: boolean) => void
  /** Not where the session has ended, since the server would refuse it. */
  canAnswer?: boolean
  className?: string
}

/** Snooze is for this device, and Acknowledge for everyone, from whoever may write to the server. */
export function Answers({ notification, onPicking, canAnswer = true, className }: AnswersProps) {
  if (notification.isAcknowledged) return null
  return (
    <span className={cn('flex flex-none gap-2 empty:hidden', className)}>
      {/* An alert makes no sound to put off, and its toast leaves by itself. */}
      {notification.level !== 'alert' && <SnoozeButton notification={notification} onPicking={onPicking} />}
      {canAnswer && <Acknowledge notification={notification} />}
    </span>
  )
}

/** Snoozes at once, so the sound stops at the first touch, and then offers how long. An emergency has one length. */
function SnoozeButton({ notification, onPicking }: Pick<AnswersProps, 'notification' | 'onPicking'>) {
  const [isOpen, setIsOpen] = useState(false)
  const isSnoozed = !!useSnooze(notification, useNow())
  const isEmergency = notification.level === 'emergency'
  const pick = (open: boolean) => {
    onPicking?.(open && !isEmergency)
    if (open && !isSnoozed) sounder.snooze(notification)
    setIsOpen(open && (!isEmergency || isSnoozed))
  }
  // It can end while someone is picking.
  const stopPicking = useRef(onPicking)
  useEffect(() => {
    stopPicking.current = onPicking
  })
  useEffect(() => () => stopPicking.current?.(false), [])
  return (
    <DropdownMenu open={isOpen} onOpenChange={pick} modal={false}>
      <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="Snooze" title="Snooze" />}>
        <BellOff className="size-5" />
      </DropdownMenuTrigger>
      {/* Over the toasts, which are over everything else. */}
      <DropdownMenuContent align="end" className="w-48" positionerClassName="z-[70]">
        {!isEmergency &&
          LENGTHS.map(({ words, ms }) => (
            <DropdownMenuItem key={words} className="min-h-11 px-3" onClick={() => sounder.snooze(notification, ms)}>
              {words}
            </DropdownMenuItem>
          ))}
        {isSnoozed && !onPicking && (
          <DropdownMenuItem className="min-h-11 px-3" onClick={() => sounder.wake(notification)}>
            Stop snoozing
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The answer goes to the server and comes back to every device, so nothing changes here until it does. */
function Acknowledge({ notification: { id, canAcknowledge } }: { notification: BoatNotification }) {
  const canWrite = useCanWrite()
  const answer = useAcknowledge()
  if (!canWrite || !id || !canAcknowledge) return null
  return (
    <Button
      variant="secondary"
      size="icon"
      aria-label="Acknowledge"
      title="Acknowledge"
      disabled={answer.isPending}
      onClick={() =>
        answer.mutate(id, {
          onError: (error) => toast.error('Couldn’t acknowledge it', { description: whyNot(error) })
        })
      }
    >
      <Check className="size-5" />
    </Button>
  )
}

/** A notification on the page of the value it's about. */
export function NotificationCard({ notification, now }: { notification: BoatNotification; now: number }) {
  const box = useRef<HTMLDivElement>(null)
  useSaysOnPage(notification.key, box)
  return (
    <Card ref={box} aria-label="Notification" role="group" className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
      <LevelIcon level={notification.level} />
      {/* Wide enough to read, so the answers go underneath when there isn't room beside. */}
      <p className="min-w-44 flex-1">
        <span className="block leading-snug font-medium">{titleOf(notification)}</span>
        <span className="block text-sm text-muted-foreground">
          <Standing notification={notification} now={now} />
        </span>
      </p>
      <Answers notification={notification} className="ml-auto" />
    </Card>
  )
}
