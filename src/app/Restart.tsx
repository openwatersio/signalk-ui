import { Fragment, createContext, use, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useIsMutating, useQuery } from '@tanstack/react-query'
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
import { Spinner } from '@/components/Message'
import { listNames } from '@/plugins/PluginList'
import { SERVER_PACKAGE, type Plugin } from '@/plugins/model'
import { usePlugins } from '@/plugins/usePlugins'
import { connection } from '@/server/connection'
import { ServerError } from '@/server/http'
import { USES_NPM, queries, restartServer, useLogin } from '@/server/queries'
import { sawUptime, useWaiting } from './waiting'

type State = 'idle' | 'asking' | 'sending' | 'restarting' | 'slow' | 'refused'
const SLOW_MS = 90_000

const RestartContext = createContext<{ ask: () => void }>({ ask: () => {} })
/** Asks before restarting, then waits for the server to come back. */
export const useRestart = () => use(RestartContext)

/** Restarting leaves you on the page you were on. */
export function RestartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('idle')
  const returns = useSyncExternalStore(connection.subscribe, () => connection.returns)
  /** How things were when the restart was asked for. */
  const [before, setBefore] = useState({ returns: 0, isLost: false })
  const isWaiting = state === 'sending' || state === 'restarting' || state === 'slow' || state === 'refused'

  // Also true when someone restarts it by hand after a refusal.
  if (isWaiting && returns > before.returns) setState('idle')
  // Coming back can also be the network dropping out, so only the server's uptime says whether it started again.
  const uptime = useQuery(queries.statistics).data?.uptime
  useEffect(() => {
    if (uptime !== undefined) sawUptime(uptime)
  }, [uptime])
  const isLost = useSyncExternalStore(connection.subscribe, () => connection.state === 'lost')
  // Losing the connection is what a restart looks like, whether or not the answer got here first.
  if (state === 'sending' && isLost && !before.isLost) setState('restarting')
  useEffect(() => {
    if (state !== 'restarting') return
    const timer = setTimeout(() => setState('slow'), SLOW_MS)
    return () => clearTimeout(timer)
  }, [state])

  const restart = () => {
    const asked = Date.now()
    const { returns } = connection
    const wasLost = connection.state === 'lost'
    setBefore({ returns, isLost: wasLost })
    setState('sending')
    restartServer().then(
      () => {
        connection.expectRestart(asked, returns)
        setState((s) => (s === 'sending' ? 'restarting' : s))
      },
      (error: unknown) => {
        const status = error instanceof ServerError ? error.status : 0
        if (status === 401) return setState('refused')
        if (status === 0 && connection.state === 'lost' && !wasLost) return
        setState('idle')
        toast.error('Couldn’t restart Signal K', {
          description: error instanceof ServerError ? error.message : 'It didn’t answer.'
        })
      }
    )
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
              {state === 'refused' && 'Restart Signal K yourself'}
              {state === 'sending' && 'Asking Signal K to restart…'}
              {(state === 'restarting' || state === 'slow') && 'Restarting Signal K…'}
            </AlertDialogTitle>
            {state === 'slow' && (
              <AlertDialogDescription>
                This is taking longer than usual. If nothing on your boat starts Signal K automatically, start it by
                hand.
              </AlertDialogDescription>
            )}
            {state === 'refused' && (
              <AlertDialogDescription>
                Signal K only restarts itself when security is enabled. Restart it the way you normally do.
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
          {(state === 'slow' || state === 'refused') && (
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

const isBusy = ({ change }: Plugin) => change?.step === 'working' || change?.step === 'waiting'

/** Only admins can restart Signal K, and it refuses everyone when security is off. */
export function useCanRestart() {
  const { data: login } = useLogin()
  return !!login?.authenticationRequired && login.userLevel === 'admin'
}

/** Whether a restart would cut off something on its way: a plugin or Signal K being installed, updated or uninstalled. */
export function useIsInstalling() {
  const { changed } = usePlugins()
  // The server looks each one up before it says that it's on its way.
  const isAsking = useIsMutating({ mutationKey: USES_NPM }) > 0
  return isAsking || changed.some(isBusy)
}

const isDone = ({ change }: Plugin) => change?.step === 'done'
const nameOf = ({ id, name }: Plugin) => ({ name: id === SERVER_PACKAGE ? 'Signal K' : name })
const MOST_NAMES = 4

/**
 * At most two lines. A long list ends in how many more there are, and its names are cut short before that is.
 */
function Names({ of: things }: { of: { name: string }[] }) {
  const isLong = things.length > MOST_NAMES
  return (
    <p className={cn('min-w-0 break-words text-muted-foreground lg:flex-1', !isLong && 'line-clamp-2')}>
      {isLong ? (
        <>
          {things.slice(0, MOST_NAMES - 1).map(({ name }, i) => (
            <Fragment key={i}>
              <span className="inline-block max-w-[45%] truncate align-bottom">{name}</span>,{' '}
            </Fragment>
          ))}
          and {things.length - MOST_NAMES + 1} more
        </>
      ) : (
        listNames(things)
      )}
    </p>
  )
}

/**
 * Says on every page that changes wait for a restart, with the button for it, until Signal K has restarted. One restart
 * finishes any number of changes. For admins, since only they can restart it, and only once they can press the button.
 */
export function RestartBar() {
  const { changed, catalog } = usePlugins()
  const isInstalling = useIsInstalling()
  const settings = useWaiting()
  const { ask } = useRestart()
  const canRestart = useCanRestart()
  // Until the store has answered, nothing says whether anything is.
  const waiting = catalog.isPending || isInstalling ? [] : [...changed.filter(isDone).map(nameOf), ...settings]
  return (
    // Always there, since a screen reader only says what joins a live region it already knows.
    <div role="status" className="flex-none">
      {waiting.length > 0 && (
        <div className="flex items-center gap-3 border-b bg-card px-4 py-2 md:px-6">
          <RotateCw className="size-5 flex-none text-primary" />
          <div className="min-w-0 flex-1 text-sm leading-snug lg:flex lg:gap-2">
            <p className="flex-none font-medium">
              {canRestart ? 'Restart Signal K to finish' : 'Restart Signal K yourself to finish'}
            </p>
            <Names of={waiting} />
          </div>
          {canRestart && (
            <Button size="sm" className="flex-none" onClick={ask}>
              Restart
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
