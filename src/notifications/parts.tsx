import { useRef, useState } from 'react'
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

/** All are for everyone, from whoever may write to the server, so nobody else is offered them. */
export function Answers({ notification, className }: { notification: BoatNotification; className?: string }) {
  const canWrite = useCanWrite()
  const { id, level, canSilence, canAcknowledge, canClear } = notification
  if (!canWrite || !id) return null
  return (
    <span className={cn('flex flex-none gap-2 empty:hidden', className)}>
      {/* An alert chimes once, so there is nothing left to silence. */}
      {canSilence && level !== 'alert' && <Answer id={id} answer="silence" />}
      {canAcknowledge && <Answer id={id} answer="acknowledge" />}
      {canClear && <Clear id={id} />}
    </span>
  )
}

const ANSWERS = {
  silence: { name: 'Silence', icon: BellOff, variant: 'outline' },
  acknowledge: { name: 'Acknowledge', icon: Check, variant: 'secondary' }
} as const

/** When someone last answered any notification here, or heard back about it. */
let answeredAt = -Infinity
const noteAnswer = () => {
  answeredAt = performance.now()
}

/** The answer goes to the server and comes back to every device, so nothing changes here until it does. */
function useSend(answer: Parameters<typeof useAnswer>[0]) {
  const { mutate, isPending } = useAnswer(answer, {
    onError: (error) => toast.error(`Couldn’t ${answer} it`, { description: whyNot(error) }),
    onSettled: noteAnswer
  })
  const send = (id: string) => {
    noteAnswer()
    mutate(id)
  }
  return { send, isPending }
}

function Answer({ id, answer }: { id: string; answer: keyof typeof ANSWERS }) {
  const { name, icon: Icon, variant } = ANSWERS[answer]
  const { send, isPending } = useSend(answer)
  return (
    <Button variant={variant} size="icon" aria-label={name} title={name} disabled={isPending} onClick={() => send(id)}>
      <Icon className="size-5" />
    </Button>
  )
}

/**
 * How long Clear takes no press, in milliseconds, after it appears and after any answer here. It appears where
 * Acknowledge was, even when another device acknowledged, and an answer can move another row under the pointer. A press
 * meant for something else would then clear for everyone.
 */
const CLEAR_WAITS = 1000

/** Ends a notification that was acknowledged. */
function Clear({ id }: { id: string }) {
  const { send, isPending } = useSend('clear')
  const [shownAt] = useState(() => performance.now())
  return (
    <Button
      variant="outline"
      className="text-foreground"
      disabled={isPending}
      onClick={() => performance.now() - Math.max(shownAt, answeredAt) >= CLEAR_WAITS && send(id)}
    >
      Clear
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
