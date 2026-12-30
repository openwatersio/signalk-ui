import type { ReactNode } from 'react'
import { cn } from 'cn'
import { ChevronRight, UserPlus, X } from 'lucide-react'
import { Link } from 'react-router'
import { listNames } from '@/plugins/PluginList'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { useNow } from '@/data/useBoatData'
import { AccessRequestRow, useAccessRequests } from '@/notifications/AccessRequest'
import { useHousekeeping, useHousekeepingChecks } from '@/notifications/housekeeping'
import { stillKept, type EndedNotification } from '@/notifications/ended'
import { subjectOf, titleOf, type BoatNotification } from '@/notifications/model'
import {
  Answers,
  ClearButton,
  endedStanding,
  LevelIcon,
  Standing,
  useSend,
  useSendClearAll
} from '@/notifications/parts'
import { useSwipe } from '@/notifications/useSwipe'
import {
  connection,
  useBoatNotifications,
  useConnectionState,
  useEndedNotifications,
  useIsBoatUpToDate
} from '@/server/connection'
import { dataPath } from './DataPage'
import { useCanWrite, useIsAdmin } from '@/server/queries'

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
  const allEnded = useEndedNotifications()
  const isUpToDate = useIsBoatUpToDate()
  const isConnected = useConnectionState() === 'open'
  const now = useNow()
  const ended = stillKept(allEnded, now)
  const hasAccess = requests.length > 0 || !!failed
  const canWrite = useCanWrite()
  const clearAll = useSendClearAll()
  const clearable = canWrite
    ? boat.flatMap(({ id, canClear, acknowledgedAt }) => (id && canClear ? [{ id, acknowledgedAt }] : []))
    : []
  return (
    <Page
      title="Notifications"
      menu={
        clearable.length + ended.length > 0 && (
          <DropdownMenuItem
            disabled={clearAll.isPending}
            onClick={() => {
              connection.forgetEnded(allEnded.map(({ key }) => key))
              if (clearable.length > 0) clearAll.send(clearable)
            }}
          >
            <X /> Clear all
          </DropdownMenuItem>
        )
      }
    >
      {!boat.length &&
        !ended.length &&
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
      {(boat.length > 0 || ended.length > 0 || hasAccess || housekeeping.length > 0) && (
        <Card role="list" className="mt-6 divide-y">
          {boat.map((notification) => (
            // By its id too, so a finger on one never clears another that takes its place.
            <BoatRow key={`${notification.key} ${notification.id}`} notification={notification} now={now} />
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
          {ended.map((notification) => (
            <EndedRow key={`ended ${notification.key}`} notification={notification} now={now} />
          ))}
        </Card>
      )}
    </Page>
  )
}

/** One thing on the boat, with its answers. One that can be cleared can be swiped away too. */
function BoatRow({ notification, now }: { notification: BoatNotification; now: number }) {
  const { id, canClear, isAcknowledged, acknowledgedAt } = notification
  const { send, isPending } = useSend('clear')
  const canSwipe = useCanWrite() && canClear && id !== undefined
  return (
    <SwipeRow
      notification={notification}
      isDim={isAcknowledged}
      line={<Standing notification={notification} now={now} />}
      isPending={isPending}
      onClear={canSwipe ? (onFailed) => send({ id, acknowledgedAt }, onFailed) : undefined}
    >
      <Answers notification={notification} hasSwipe className="relative" />
    </SwipeRow>
  )
}

/** One that ended before anyone acknowledged it. Only this device lists it, so anyone can clear it. */
function EndedRow({ notification, now }: { notification: EndedNotification; now: number }) {
  const clear = () => connection.forgetEnded([notification.key])
  return (
    <SwipeRow notification={notification} isDim line={endedStanding(notification, now)} onClear={clear}>
      <span className="relative flex-none">
        <ClearButton hasSwipe onClear={clear} />
      </span>
    </SwipeRow>
  )
}

interface SwipeRowProps {
  notification: BoatNotification
  isDim: boolean
  line: ReactNode
  /** Its buttons. */
  children: ReactNode
  isPending?: boolean
  /** Missing when it can't be cleared. */
  onClear?: (onFailed: () => void) => void
}

/** The whole row leads to the value it's about, and its buttons sit on top of that, before the chevron as on every other row. */
function SwipeRow({ notification, isDim, line, children, isPending = false, onClear }: SwipeRowProps) {
  // No wait here, unlike the x: a swipe can't be a press that was meant for something else.
  const clear = () => !isPending && onClear?.(() => swipe.close())
  const swipe = useSwipe({ isOff: !onClear, onWhole: clear })
  return (
    <div
      role="listitem"
      {...swipe.row}
      // The browser keeps what goes up and down, and a pinch.
      className={cn('relative overflow-hidden', onClear && 'touch-pan-y touch-pinch-zoom')}
    >
      {swipe.aside > 0 && (
        // The x has the same name, and is what a keyboard and a screen reader find.
        <button
          type="button"
          data-behind
          aria-hidden
          tabIndex={-1}
          disabled={isPending}
          onClick={clear}
          style={{ width: swipe.aside }}
          className="absolute inset-y-0 right-0 overflow-hidden bg-muted font-medium"
        >
          Clear
        </button>
      )}
      <div
        style={swipe.aside > 0 ? { transform: `translateX(-${swipe.aside}px)` } : undefined}
        className={cn(
          'relative flex min-h-16 items-center gap-3 px-4 py-2.5',
          swipe.aside > 0 ? 'bg-card' : 'hover:bg-muted/50',
          !swipe.isHeld && 'transition-transform motion-reduce:transition-none',
          isDim && 'text-muted-foreground'
        )}
      >
        <LevelIcon level={notification.level} className={cn(isDim && 'opacity-60')} />
        <Link
          to={dataPath(subjectOf(notification))}
          className="min-w-0 flex-1 outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
        >
          <span className="block leading-snug font-medium">{titleOf(notification)}</span>
          <span className="block text-sm leading-snug text-muted-foreground">{line}</span>
        </Link>
        {children}
        <ChevronRight className="size-5 flex-none text-muted-foreground/70" />
      </div>
    </div>
  )
}
