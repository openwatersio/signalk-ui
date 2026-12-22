import { cn } from 'cn'
import { Info, OctagonAlert, Siren, TriangleAlert, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/Card'
import { LEVEL_NAMES } from '@/data/meta'
import { ago } from '@/data/model'
import { ServerError } from '@/server/http'
import { useAnswerNotification, useCanWrite } from '@/server/queries'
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

/** Its level and where it stands: "Warning · 2 min ago", "Alarm · silenced", "Warning · acknowledged 5 min ago". */
export function standing(notification: BoatNotification, now: number) {
  const level = LEVEL_NAMES[notification.level]
  if (notification.isAcknowledged) {
    const when = ago(notification.acknowledgedAt, now)
    return `${level} · acknowledged${when ? ` ${when}` : ''}`
  }
  if (notification.isSilenced) return `${level} · silenced`
  const when = ago(notification.createdAt ?? notification.timestamp, now)
  return when ? `${level} · ${when}` : level
}

function whyNot(error: Error) {
  const status = error instanceof ServerError ? error.status : undefined
  if (status === 401 || status === 403) return 'You don’t have permission to answer notifications.'
  if (status === 400 || status === 404) return 'It may have ended, or been answered somewhere else.'
  return error.message
}

/**
 * Acknowledge and Silence, for whoever may use them. An answer goes to the server and comes back to every device, so
 * nothing changes here until it does.
 */
export function Answers({ notification, className }: { notification: BoatNotification; className?: string }) {
  const canWrite = useCanWrite()
  const answer = useAnswerNotification()
  const { id, canAcknowledge, canSilence } = notification
  if (!canWrite || !id || (!canAcknowledge && !canSilence)) return null
  const send = (which: 'silence' | 'acknowledge') =>
    answer.mutate(
      { id, answer: which },
      {
        onError: (error) =>
          toast.error(which === 'silence' ? 'Couldn’t silence it' : 'Couldn’t acknowledge it', {
            description: whyNot(error)
          })
      }
    )
  return (
    <span className={cn('flex flex-none gap-2', className)}>
      {canSilence && (
        <Button variant="outline" size="sm" disabled={answer.isPending} onClick={() => send('silence')}>
          Silence
        </Button>
      )}
      {canAcknowledge && (
        <Button variant="secondary" size="sm" disabled={answer.isPending} onClick={() => send('acknowledge')}>
          Acknowledge
        </Button>
      )}
    </span>
  )
}

/** A notification on the page of the value it's about. */
export function NotificationCard({ notification, now }: { notification: BoatNotification; now: number }) {
  return (
    <Card aria-label="Notification" role="group" className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
      <LevelIcon level={notification.level} />
      {/* Wide enough to read, so the answers go underneath when there isn't room beside. */}
      <p className="min-w-44 flex-1">
        <span className="block leading-snug font-medium">{titleOf(notification)}</span>
        <span className="block text-sm text-muted-foreground">{standing(notification, now)}</span>
      </p>
      <Answers notification={notification} className="ml-auto" />
    </Card>
  )
}
