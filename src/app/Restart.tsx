import { createContext, use, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { RotateCw } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Confirm } from '@/components/Confirm'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { Spinner } from '@/components/Message'
import { listNames } from '@/addons/AddonList'
import { SERVER_PACKAGE, type Addon } from '@/addons/model'
import { useAddons } from '@/addons/useAddons'
import { connection } from '@/server/connection'
import { ServerError } from '@/server/http'
import { queries, restartServer, useLogin } from '@/server/queries'
import { sawUptime, useWaiting, wentAway } from './waiting'

type State = 'idle' | 'asking' | 'restarting' | 'slow' | 'refused'
const SLOW_MS = 90_000

const RestartContext = createContext<{ ask: () => void }>({ ask: () => {} })
/** Asks before restarting, then waits for the server to come back. */
export const useRestart = () => use(RestartContext)

/** Restarting leaves you on the page you were on. */
export function RestartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('idle')
  const returns = useSyncExternalStore(connection.subscribe, () => connection.returns)
  const [returnsBefore, setReturnsBefore] = useState(0)
  const isWaiting = state === 'restarting' || state === 'slow' || state === 'refused'

  // Also true when someone restarts it by hand after a refusal.
  if (isWaiting && returns > returnsBefore) setState('idle')
  // Counted from when this opened, so signing in long after a restart says nothing.
  const [returnsAtFirst] = useState(returns)
  useEffect(() => {
    if (returns > returnsAtFirst) toast.success('Signal K is back')
  }, [returns, returnsAtFirst])
  // Coming back can also be the network dropping out, so only the server's uptime says whether it started again.
  const uptime = useQuery(queries.statistics).data?.uptime
  useEffect(() => {
    if (uptime !== undefined) sawUptime(uptime)
  }, [uptime])
  const isLost = useSyncExternalStore(connection.subscribe, () => connection.state === 'lost')
  useEffect(() => {
    if (isLost) wentAway()
  }, [isLost])
  useEffect(() => {
    if (state !== 'restarting') return
    const timer = setTimeout(() => setState('slow'), SLOW_MS)
    return () => clearTimeout(timer)
  }, [state])

  const restart = () => {
    setReturnsBefore(connection.returns)
    setState('restarting')
    restartServer().catch((error: unknown) => {
      if (error instanceof ServerError && error.status === 401) setState('refused')
      // Losing the connection is what a restart looks like. Anything else is a real failure.
      else if (!(error instanceof ServerError && error.status === 0)) {
        setState('idle')
        toast.error('Couldn’t restart Signal K', { description: error instanceof Error ? error.message : undefined })
      }
    })
  }

  return (
    <RestartContext value={useMemo(() => ({ ask: () => setState('asking') }), [])}>
      {children}
      <Confirm
        open={state === 'asking'}
        title="Restart Signal K?"
        action="Restart"
        onConfirm={restart}
        onClose={() => setState((s) => (s === 'asking' ? 'idle' : s))}
      >
        Instruments, alarms and anything else that uses Signal K stop working until it’s back, usually in less than a
        minute.
      </Confirm>
      <AlertDialog open={isWaiting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-3">
              {state !== 'refused' && <Spinner />}
              {state === 'refused' ? 'Restart Signal K yourself' : 'Restarting Signal K…'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {state === 'restarting' && 'You’ll come back to this page when it’s done.'}
              {state === 'slow' &&
                'This is taking longer than usual. If nothing on your boat starts Signal K automatically, start it by hand. This page carries on when it’s back.'}
              {state === 'refused' &&
                'Signal K only restarts itself when security is turned on. Restart it the way you normally do. This page carries on when it’s back.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {state !== 'restarting' && (
            <AlertDialogFooter>
              <Button variant="secondary" onClick={() => setState('idle')}>
                Close
              </Button>
            </AlertDialogFooter>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </RestartContext>
  )
}

const isBusy = ({ change }: Addon) => change?.step === 'working' || change?.step === 'waiting'

/** Only admins can restart Signal K, and it refuses everyone when security is off. */
function useCanRestart() {
  const { data: login } = useLogin()
  return !!login?.authenticationRequired && login.userLevel === 'admin'
}

const isDone = ({ change }: Addon) => change?.step === 'done'
const nameOf = ({ id, name }: Addon) => ({ name: id === SERVER_PACKAGE ? 'Signal K' : name })

/**
 * Says on every page that changes wait for a restart, with the button for it, until Signal K has restarted. One restart
 * finishes any number of changes. For admins, since only they can restart it.
 */
export function RestartBar() {
  const { changed } = useAddons()
  const settings = useWaiting()
  const { ask } = useRestart()
  const canRestart = useCanRestart()
  const box = useRef<HTMLDivElement>(null)
  usePublishedHeight(box, '--restart-bar')
  // A restart would cut these off.
  const busy = changed.filter(isBusy)
  const waiting = [...changed.filter(isDone).map(nameOf), ...settings]
  return (
    // Always there, since a screen reader only says what joins a live region it already knows.
    <div ref={box} role="status" className="flex-none">
      {waiting.length > 0 && (
        <div className="flex items-center gap-3 border-b bg-card px-4 py-2 md:px-6">
          <RotateCw className="size-5 flex-none text-primary" />
          <div className="min-w-0 flex-1 text-sm leading-snug lg:flex lg:gap-2">
            <p className="flex-none font-medium">Restart Signal K to finish</p>
            <p className={cn('text-muted-foreground', canRestart && 'truncate')}>
              {busy.length ? `Still working on ${listNames(busy.map(nameOf))}` : listNames(waiting)}
              {!canRestart && '. Restart it the way you normally do.'}
            </p>
          </div>
          {canRestart && (
            <Button size="sm" className="flex-none" disabled={busy.length > 0} onClick={ask}>
              Restart
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
