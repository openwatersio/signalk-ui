import { useRef } from 'react'
import { cn } from 'cn'
import { BellOff, Check } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/Card'
import { LEVEL_NAMES } from '@/data/meta'
import { ago } from '@/data/model'
import { ServerError } from '@/server/http'
import { useAnswer, useCanWrite } from '@/server/queries'
import { useSaysOnPage } from './inView'
import { LEVEL_ICONS } from './levels'
import { useAlarming, useSound } from './sounder'
import { titleOf, type BoatNotification, type UrgentLevel } from './model'

const COLORS: Record<UrgentLevel, string> = {
  alert: 'text-primary',
  warn: 'text-warning',
  alarm: 'text-destructive',
  emergency: 'text-destructive'
}

/** What fills the bar of one, and the words on it. */
export const FILLS: Record<UrgentLevel, string> = {
  alert: 'bg-fill-alert text-fill-alert-foreground',
  warn: 'bg-fill-warning text-fill-warning-foreground',
  alarm: 'bg-fill-alarm text-fill-alarm-foreground',
  emergency: 'bg-fill-alarm text-fill-alarm-foreground'
}

export const levelColor = (level: UrgentLevel) => COLORS[level]

export function LevelIcon({ level, className }: { level: UrgentLevel; className?: string }) {
  const Icon = LEVEL_ICONS[level]
  return (
    <Icon role="img" aria-label={LEVEL_NAMES[level]} className={cn('size-6 flex-none', COLORS[level], className)} />
  )
}

/** Its level and where it stands: "Warning · 2 min ago", "Alarm · silenced", "Warning · acknowledged 5 min ago". */
export function standing(notification: BoatNotification, now: number) {
  const level = LEVEL_NAMES[notification.level]
  if (notification.isAcknowledged) {
    const when = ago(notification.acknowledgedAt, now)
    return `${level} · acknowledged${when ? ` ${when}` : ''}`
  }
  // An emergency sounds whatever an instrument says of it.
  if (notification.isSilenced && notification.level !== 'emergency') return `${level} · silenced`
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
  const isUnheard = useIsUnheard(notification.key)
  return isUnheard ? `${LEVEL_NAMES[notification.level]} · touch for sound` : standing(notification, now)
}

function whyNot(error: Error) {
  const status = error instanceof ServerError ? error.status : undefined
  if (status === 401 || status === 403) return 'You don’t have permission to answer notifications.'
  if (status === 400 || status === 404) return 'It may have ended, or been answered somewhere else.'
  return error.message
}

/** Whether whoever is here can answer it. */
export const useCanAnswer = (notification?: BoatNotification) =>
  useCanWrite() && !!notification?.id && (notification.canSilence || notification.canAcknowledge)

/** Both are for everyone, from whoever may write to the server, so nobody else is offered them. */
export function Answers({
  notification,
  onRefused,
  className
}: {
  notification: BoatNotification
  /** Signal K says that whoever is here may not answer, which it can say to someone who may write everywhere else. */
  onRefused?: () => void
  className?: string
}) {
  const canWrite = useCanWrite()
  const { id, level, canSilence, canAcknowledge } = notification
  if (!canWrite || !id) return null
  return (
    <span className={cn('flex flex-none gap-2 empty:hidden', className)}>
      {/* An alert chimes once, so there is nothing left to silence. */}
      {canSilence && level !== 'alert' && <Answer id={id} answer="silence" onRefused={onRefused} />}
      {canAcknowledge && <Answer id={id} answer="acknowledge" onRefused={onRefused} />}
    </span>
  )
}

const ANSWERS = {
  silence: { name: 'Silence', icon: BellOff, variant: 'outline' },
  acknowledge: { name: 'Acknowledge', icon: Check, variant: 'secondary' }
} as const

/** The answer goes to the server and comes back to every device, so nothing changes here until it does. */
function Answer({ id, answer, onRefused }: { id: string; answer: keyof typeof ANSWERS; onRefused?: () => void }) {
  const { name, icon: Icon, variant } = ANSWERS[answer]
  const send = useAnswer(answer, (error) => toast.error(`Couldn’t ${answer} it`, { description: whyNot(error) }))
  return (
    <Button
      variant={variant}
      size="icon"
      aria-label={name}
      title={name}
      disabled={send.isPending}
      onClick={() =>
        send.mutate(id, { onError: (error) => error instanceof ServerError && error.status === 403 && onRefused?.() })
      }
    >
      <Icon className="size-5" />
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
