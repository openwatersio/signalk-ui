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
import { useExtensions } from '@/extensions/useExtensions'
import { connection } from '@/server/connection'
import { ServerError } from '@/server/http'
import { restartServer } from '@/server/queries'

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
    if (returns) toast.success('Signal K is back')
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

/** One restart finishes any number of changes, so this stays on every page until it happens. */
export function RestartBar() {
  const { changed } = useExtensions()
  const { ask } = useRestart()
  const done = changed.filter((e) => e.change?.step === 'done')
  const busy = changed.filter((e) => e.change?.step === 'working' || e.change?.step === 'waiting')
  if (!done.length) return null
  return (
    <div role="status" className="flex flex-none items-center gap-4 border-t bg-card px-4 py-3 md:px-8">
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-medium">Restart Signal K to finish</p>
        <p className="truncate text-sm text-muted-foreground">
          {busy.length ? `Still working on ${listNames(busy)}` : listNames(done)}
        </p>
      </div>
      <Button disabled={busy.length > 0} onClick={ask}>
        Restart
      </Button>
    </div>
  )
}

const listNames = (extensions: { name: string }[]) => new Intl.ListFormat('en').format(extensions.map((e) => e.name))
