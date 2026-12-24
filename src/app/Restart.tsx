import { createContext, use, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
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
import { useLeadingToast } from '@/components/useLeadingToast'
import { Spinner } from '@/components/Message'
import { listNames } from '@/addons/AddonList'
import type { Addon } from '@/addons/model'
import { useAddons } from '@/addons/useAddons'
import { connection } from '@/server/connection'
import { ServerError } from '@/server/http'
import { queries, restartServer, useLogin } from '@/server/queries'
import { needsRestartFor, sawUptime, useWaiting, wentAway } from './waiting'

export { needsRestartFor }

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

/** Waits for other installs, because a restart would cut them off. Not there when Signal K would refuse. */
export function RestartButton({ onClick, label = 'Restart' }: { onClick?: () => void; label?: string }) {
  const { changed } = useAddons()
  const { ask } = useRestart()
  const canRestart = useCanRestart()
  if (!canRestart) return null
  return (
    <Button
      className="flex-none"
      disabled={changed.some(isBusy)}
      onClick={() => {
        onClick?.()
        ask()
      }}
    >
      {label}
    </Button>
  )
}

/** Only admins can restart Signal K, and it refuses everyone when security is off. */
export function useCanRestart() {
  const { data: login } = useLogin()
  return !!login?.authenticationRequired && login.userLevel === 'admin'
}

/**
 * Says that settings were saved and wait for a restart, which Notifications lists.
 *
 * @returns takes what to call them there, such as "Network settings".
 */
export function useSavedForRestart() {
  const sayLeadingTo = useLeadingToast()
  return (name: string) => {
    needsRestartFor(name)
    sayLeadingTo('/notifications', 'Saved. Restart Signal K to finish.')
  }
}

const isDone = ({ change }: Addon) => change?.step === 'done'
export function useNeedsRestart() {
  const addons = useAddons().changed.some(isDone)
  return useWaiting().length > 0 || addons
}

/** What is waiting for a restart, and the button for it. One restart finishes any number of changes. */
export function RestartNeeded() {
  const { changed } = useAddons()
  const busy = changed.filter(isBusy)
  const settings = useWaiting()
  const done = listNames([...changed.filter(isDone), ...settings.map(({ name }) => ({ name }))])
  return (
    <>
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-medium">Restart Signal K to finish</p>
        <p className="truncate text-sm text-muted-foreground">
          {busy.length ? `Still working on ${listNames(busy)}` : done}
        </p>
      </div>
      <RestartButton />
    </>
  )
}
