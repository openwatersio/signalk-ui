import { cn } from 'cn'
import { ChevronRight, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { listNames } from '@/plugins/PluginList'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { useNow } from '@/data/useBoatData'
import { AccessRequestRow, useAccessRequests } from '@/notifications/AccessRequest'
import { useHousekeeping, useHousekeepingChecks } from '@/notifications/housekeeping'
import { subjectOf, titleOf, type BoatNotification } from '@/notifications/model'
import { Answers, LevelIcon, Standing } from '@/notifications/parts'
import { useBoatNotifications, useConnectionState, useIsBoatUpToDate } from '@/server/connection'
import { dataPath } from './DataPage'
import { useIsAdmin } from '@/server/queries'

/** Everything that needs someone: what the boat's data raises, for everyone, and for admins what Signal K itself needs. */
export function NotificationsPage() {
  return useIsAdmin() ? <ForAdmins /> : <Notifications />
}

function ForAdmins() {
  return (
    <Notifications access={useAccessRequests()} housekeeping={useHousekeeping()} checks={useHousekeepingChecks()} />
  )
}

interface NotificationsProps {
  /** What only admins see. */
  access?: ReturnType<typeof useAccessRequests>
  housekeeping?: ReturnType<typeof useHousekeeping>
  checks?: ReturnType<typeof useHousekeepingChecks>
}

const NO_ACCESS: ReturnType<typeof useAccessRequests> = {
  requests: [],
  isLoading: false,
  failed: undefined,
  isKnown: true
}

const NO_CHECKS: ReturnType<typeof useHousekeepingChecks> = { isPending: false, waiting: [] }

function Notifications({
  access: { requests, isLoading, failed } = NO_ACCESS,
  housekeeping = [],
  checks = NO_CHECKS
}: NotificationsProps) {
  const boat = useBoatNotifications()
  const isUpToDate = useIsBoatUpToDate()
  const isConnected = useConnectionState() === 'open'
  const now = useNow()
  const hasAccess = requests.length > 0 || !!failed
  return (
    <Page title="Notifications">
      {!boat.length &&
        !hasAccess &&
        !housekeeping.length &&
        // It only says that all is well once it can tell.
        (!isConnected ? (
          <Message title="Waiting for Signal K">Notifications show up here once it answers.</Message>
        ) : checks.failed ? (
          <Message title="Couldn’t check the plugins" action={<Button onClick={checks.failed.retry}>Try again</Button>}>
            {checks.failed.why}
          </Message>
        ) : !isUpToDate || isLoading || checks.isPending ? (
          <Loading />
        ) : checks.waiting.length > 0 ? (
          <Message title={`Checking ${listNames(checks.waiting)}`}>
            An error shows up here if it lasts a minute.
          </Message>
        ) : (
          <Message title="Nothing needs your attention">Notifications show up here when something does.</Message>
        ))}
      {(boat.length > 0 || hasAccess || housekeeping.length > 0) && (
        <Card role="list" className="mt-6 divide-y">
          {boat.map((notification) => (
            <BoatRow key={notification.key} notification={notification} now={now} />
          ))}
          {failed && (
            <div role="listitem">
              <Row
                media={<UserPlus aria-hidden className="size-6 flex-none text-primary" />}
                title="Couldn’t load access requests"
                line={failed.why}
                end={
                  <Button size="sm" variant="secondary" onClick={() => void failed.retry()}>
                    Try again
                  </Button>
                }
              />
            </div>
          )}
          {requests.map((request) => (
            <div key={request.requestId} role="listitem">
              <AccessRequestRow request={request} />
            </div>
          ))}
          {housekeeping.map(({ id, content }) => (
            <div key={id} role="listitem">
              {content}
            </div>
          ))}
        </Card>
      )}
    </Page>
  )
}

/**
 * One thing on the boat. The whole row leads to the value it's about, and its answers sit on top of that, before the
 * chevron as on every other row.
 */
function BoatRow({ notification, now }: { notification: BoatNotification; now: number }) {
  return (
    <div
      role="listitem"
      className={cn(
        'relative flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-muted/50',
        notification.isAcknowledged && 'text-muted-foreground'
      )}
    >
      <LevelIcon level={notification.level} className={cn(notification.isAcknowledged && 'opacity-60')} />
      <Link
        to={dataPath(subjectOf(notification))}
        className="min-w-0 flex-1 outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
      >
        <span className="block leading-snug font-medium">{titleOf(notification)}</span>
        <span className="block truncate text-sm leading-snug text-muted-foreground">
          <Standing notification={notification} now={now} />
        </span>
      </Link>
      <Answers notification={notification} className="relative" />
      <ChevronRight className="size-5 flex-none text-muted-foreground/70" />
    </div>
  )
}
