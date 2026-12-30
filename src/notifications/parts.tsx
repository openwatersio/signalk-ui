import { useRef, useState } from 'react'
import { cn } from 'cn'
import { BellOff, Check, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/Card'
import { LEVEL_NAMES } from '@/data/meta'
import { ago } from '@/data/model'
import { ServerError } from '@/server/http'
import { useCanWrite } from '@/server/queries'
import { useAnswer, useClearAll, type Answered } from './answers'
import type { EndedNotification } from './ended'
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

/** Where one that ended stands: "Alarm · ended 12 min ago". */
export function endedStanding({ level, endedAt }: EndedNotification, now: number) {
  const when = ago(endedAt, now)
  return `${LEVEL_NAMES[level]} · ended${when ? ` ${when}` : ''}`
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

/** Sends either answer. What holds this knows how its answer went even when the buttons have been replaced since. */
export const useSends = () => ({ silence: useSend('silence'), acknowledge: useSend('acknowledge') })

interface AnswersProps {
  notification: BoatNotification
  className?: string
  onFailed?: (error: Error) => void
  /** Where a finger can swipe it away. Clear is then out of sight on a touch screen, until a keyboard reaches it. */
  hasSwipe?: boolean
  /** With their names, where one fills the screen. */
  isLarge?: boolean
  sends?: ReturnType<typeof useSends>
}

/** All are for everyone, from whoever may write to the server, so nobody else is offered them. */
export function Answers({ notification, className, hasSwipe, isLarge, onFailed, sends }: AnswersProps) {
  const canWrite = useCanWrite()
  const own = useSends()
  const { silence, acknowledge } = sends ?? own
  const { id, level, canSilence, canAcknowledge, canClear, acknowledgedAt } = notification
  if (!canWrite || !id) return null
  return (
    <span className={cn('flex flex-none gap-2 empty:hidden', className)}>
      {/* An alert chimes once, so there is nothing left to silence. */}
      {canSilence && level !== 'alert' && (
        <Answer id={id} answer="silence" by={silence} isLarge={isLarge} onFailed={onFailed} />
      )}
      {canAcknowledge && <Answer id={id} answer="acknowledge" by={acknowledge} isLarge={isLarge} onFailed={onFailed} />}
      {canClear && (
        // Another can take its place on the same row, and starts its wait over.
        <Clear key={id} id={id} acknowledgedAt={acknowledgedAt} hasSwipe={hasSwipe} />
      )}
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
export function useSend(answer: Parameters<typeof useAnswer>[0]) {
  const { mutate, isPending } = useAnswer(answer, {
    onError: (error) => toast.error(`Couldn’t ${answer} it`, { description: whyNot(error) }),
    onSettled: noteAnswer
  })
  const send = (it: Answered, onError?: (error: Error) => void) => {
    noteAnswer()
    mutate(it, { onError })
  }
  return { send, isPending }
}

/** Ends every one given that is still acknowledged, and leaves those that can't be. */
export function useSendClearAll() {
  const { mutate, isPending } = useClearAll({
    onFailed: (errors) => {
      const [why, ...others] = new Set(errors.map(whyNot))
      toast.error(errors.length === 1 ? 'Couldn’t clear it' : `Couldn’t clear ${errors.length} notifications`, {
        description: others.length > 0 ? undefined : why
      })
    },
    onSettled: noteAnswer
  })
  const send = (all: Answered[]) => {
    noteAnswer()
    mutate(all)
  }
  return { send, isPending }
}

function Answer({
  id,
  answer,
  by: { send, isPending },
  onFailed,
  isLarge
}: {
  id: string
  answer: keyof typeof ANSWERS
  by: ReturnType<typeof useSend>
  onFailed?: (error: Error) => void
  isLarge?: boolean
}) {
  const { name, icon: Icon, variant } = ANSWERS[answer]
  return (
    <Button
      variant={variant}
      size={isLarge ? 'default' : 'icon'}
      data-main={(isLarge && answer === 'acknowledge') || undefined}
      aria-label={name}
      title={isLarge ? undefined : name}
      className={cn(isLarge && 'h-16 flex-1 rounded-2xl text-lg')}
      disabled={isPending}
      onClick={() => send({ id }, onFailed)}
    >
      <Icon className={isLarge ? 'size-6' : 'size-5'} />
      {isLarge && name}
    </Button>
  )
}

/**
 * How long the x takes no press, in milliseconds, after it appears and after any answer here. It appears where
 * Acknowledge was, even when another device acknowledged, and an answer can move another row under the pointer. A press
 * meant for something else would then clear for everyone.
 */
const CLEAR_WAITS = 1000

/** Ends a notification that was acknowledged. A swipe on its row does the same. */
function Clear({ hasSwipe, ...it }: Answered & { hasSwipe?: boolean }) {
  const { send, isPending } = useSend('clear')
  return <ClearButton isPending={isPending} hasSwipe={hasSwipe} onClear={() => send(it)} />
}

interface ClearButtonProps {
  isPending?: boolean
  hasSwipe?: boolean
  onClear: () => void
}

export function ClearButton({ isPending, hasSwipe, onClear }: ClearButtonProps) {
  const [shownAt] = useState(() => performance.now())
  return (
    <span className={cn(hasSwipe && '[@media_not_(any-pointer:fine)]:not-focus-within:sr-only')}>
      <Button
        variant="outline"
        size="icon"
        aria-label="Clear"
        title="Clear"
        className="text-foreground"
        disabled={isPending}
        onClick={() => {
          if (performance.now() - Math.max(shownAt, answeredAt) < CLEAR_WAITS) return
          noteAnswer()
          onClear()
        }}
      >
        <X className="size-5" />
      </Button>
    </span>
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
