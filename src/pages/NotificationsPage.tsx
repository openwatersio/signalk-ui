import { Fragment } from 'react'
import { cn } from 'cn'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { Card } from '@/components/Card'
import { Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { useNow } from '@/data/useBoatData'
import { useHousekeeping } from '@/notifications/housekeeping'
import { subjectOf, titleOf, type BoatNotification } from '@/notifications/model'
import { Answers, LevelIcon, standing } from '@/notifications/parts'
import { useBoatNotifications, useConnectionState } from '@/server/connection'
import { dataPath } from './DataPage'
import { useIsAdmin } from '@/server/queries'

/** Everything that needs someone: what the boat's data raises, for everyone, and for admins what Signal K itself needs. */
export function NotificationsPage() {
  return useIsAdmin() ? <ForAdmins /> : <Notifications />
}

function ForAdmins() {
  return <Notifications housekeeping={useHousekeeping()} />
}

const NONE: ReturnType<typeof useHousekeeping> = []

function Notifications({ housekeeping = NONE }: { housekeeping?: ReturnType<typeof useHousekeeping> }) {
  const boat = useBoatNotifications()
  const isConnected = useConnectionState() === 'open'
  const now = useNow()
  const hasBoth = boat.length > 0 && housekeeping.length > 0
  return (
    <Page title="Notifications">
      {!boat.length &&
        !housekeeping.length &&
        // Without Signal K there is no telling, so it doesn't say that all is well.
        (isConnected ? (
          <Message title="Nothing needs your attention">Notifications show up here when something does.</Message>
        ) : (
          <Message title="Waiting for Signal K">Notifications show up here once it answers.</Message>
        ))}
      <div className="space-y-8">
        {boat.length > 0 && (
          <Section title={hasBoth ? 'Boat' : undefined}>
            <Card role="list" className="divide-y">
              {boat.map((notification) => (
                <BoatRow key={notification.key} notification={notification} now={now} />
              ))}
            </Card>
          </Section>
        )}
        {housekeeping.length > 0 && (
          <Section title={hasBoth ? 'Signal K' : undefined}>
            <Card>
              {housekeeping.map(({ id, content }) => (
                <Fragment key={id}>{content}</Fragment>
              ))}
            </Card>
          </Section>
        )}
      </div>
    </Page>
  )
}

/** One thing on the boat, leading to the value it's about. Its answers move underneath when there isn't room beside. */
function BoatRow({ notification, now }: { notification: BoatNotification; now: number }) {
  return (
    <div
      role="listitem"
      className={cn(
        'flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-4 py-2.5',
        notification.isAcknowledged && 'text-muted-foreground'
      )}
    >
      <Link
        to={dataPath(subjectOf(notification))}
        className="-mx-2 flex min-h-11 min-w-56 flex-1 items-center gap-3 rounded-lg px-2 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <LevelIcon level={notification.level} className={cn(notification.isAcknowledged && 'opacity-60')} />
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-medium">{titleOf(notification)}</span>
          <span className="block truncate text-sm leading-snug text-muted-foreground">
            {standing(notification, now)}
          </span>
        </span>
        <ChevronRight className="size-5 flex-none text-muted-foreground/70" />
      </Link>
      <Answers notification={notification} />
    </div>
  )
}
