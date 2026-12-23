import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { RestartButton } from '@/app/Restart'
import { SERVER_PACKAGE } from '@/addons/model'
import { useAddon } from '@/addons/useAddons'
import { Row } from '@/components/Card'
import { Button } from '@/components/ui/button'
import { queries, useUpdateServer } from '@/server/queries'
import { VERSION } from './pages'
import { useSought } from './useSought'

/** Signal K's version, and its update when it can install one itself. First in its card, above the server's pages. */
export function ServerVersion() {
  const { className, ...sought } = useSought(VERSION, useSearchParams()[0].get('setting') === VERSION)
  const version = useQuery(queries.version).data
  const store = useQuery(queries.store).data
  const update = useUpdateServer()
  // npm runs after the server answers. The store lists the server's own install while it works, like an add-on's.
  const step = useAddon(SERVER_PACKAGE).addon?.change?.step
  const next = store?.serverUpdate
  const line = !next
    ? store
      ? 'Up to date'
      : undefined
    : step === 'done'
      ? `Version ${next} is installed. Restart Signal K to use it.`
      : step === 'failed'
        ? `Version ${next} didn’t install. The server log says why.`
        : store.canUpdateServer
          ? `Version ${next} is available`
          : store.isInDocker
            ? `Version ${next} is available. Update the Docker image to get it.`
            : `Version ${next} is available. Update it the way it was installed.`
  const isWorking = update.isPending || step === 'waiting' || step === 'working'
  return (
    <div
      {...sought}
      className={cn(
        'relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-border',
        className
      )}
    >
      <Row
        title={version ? `Signal K ${version}` : 'Signal K'}
        line={line}
        end={
          next &&
          store.canUpdateServer &&
          (step === 'done' ? (
            <RestartButton />
          ) : (
            <Button
              size="sm"
              disabled={isWorking}
              onClick={() =>
                update.mutate(next, {
                  onError: (problem) => toast.error('Couldn’t update Signal K', { description: problem.message })
                })
              }
            >
              {isWorking ? 'Updating…' : step === 'failed' ? 'Try again' : 'Update'}
            </Button>
          ))
        }
      />
    </div>
  )
}
