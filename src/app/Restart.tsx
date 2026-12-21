import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSyncExternalStore } from 'react'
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
import { Spinner } from '@/components/Message'
import { listNames } from '@/extensions/ExtensionList'
import type { Extension } from '@/extensions/model'
import { useExtensions } from '@/extensions/useExtensions'
import { connection } from '@/server/connection'
import { ServerError } from '@/server/http'
import { restartServer, useLogin } from '@/server/queries'

/** Settings saved since the last restart that only take effect after one, by name. */
let waiting: readonly string[] = []
const watchers = new Set<() => void>()
const watchWaiting = (notify: () => void) => {
  watchers.add(notify)
  return () => watchers.delete(notify)
}
function setWaiting(next: readonly string[]) {
  waiting = next
  for (const notify of watchers) notify()
}
/** Call after saving something that only takes effect when Signal K restarts, such as "Server settings". */
export const needsRestartFor = (name: string) => !waiting.includes(name) && setWaiting([...waiting, name])
const useWaiting = () => useSyncExternalStore(watchWaiting, () => waiting)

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
  useEffect(() => {
    if (!returns) return
    toast.success('Signal K is back')
    setWaiting([])
  }, [returns])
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

const isBusy = ({ change }: Extension) => change?.step === 'working' || change?.step === 'waiting'

/** Waits for other installs, because a restart would cut them off. */
export function RestartButton({ onClick, label = 'Restart' }: { onClick?: () => void; label?: string }) {
  const { changed } = useExtensions()
  const { ask } = useRestart()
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

const isDone = ({ change }: Extension) => change?.step === 'done'
export function useNeedsRestart() {
  const extensions = useExtensions().changed.some(isDone)
  return useWaiting().length > 0 || extensions
}

/** What is waiting for a restart, and the button for it. One restart finishes any number of changes. */
export function RestartNeeded({ onRestart }: { onRestart?: () => void }) {
  const { changed } = useExtensions()
  const busy = changed.filter(isBusy)
  const settings = useWaiting()
  const done = listNames([...changed.filter(isDone), ...settings.map((name) => ({ name }))])
  return (
    <>
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-medium">Restart Signal K to finish</p>
        <p className="truncate text-sm text-muted-foreground">
          {busy.length ? `Still working on ${listNames(busy)}` : done}
        </p>
      </div>
      <RestartButton onClick={onRestart} />
    </>
  )
}
