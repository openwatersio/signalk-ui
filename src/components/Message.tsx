import type { ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'

/** Says why a page or list has nothing to show, and what to do about it. */
export function Message({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="text-[17px] font-semibold">{title}</p>
      {children && <div className="mt-1 text-pretty text-muted-foreground">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export const Spinner = ({ className }: { className?: string }) => (
  <LoaderCircle aria-hidden className={cn('size-5 flex-none animate-spin text-muted-foreground', className)} />
)

/** For a wait on the server. It stays blank briefly so fast answers don't flicker. */
export const Loading = ({ label = 'Loading' }: { label?: string }) => (
  <div
    role="status"
    aria-label={label}
    className="flex animate-in justify-center py-16 delay-300 fill-mode-backwards fade-in"
  >
    <Spinner className="size-7" />
  </div>
)

/** Shows what a query read, or why it couldn't, with a way to try again. */
export function Loaded<T>({
  query: { data, error, refetch },
  what,
  children
}: {
  query: { data: T | undefined; error: Error | null; refetch: () => unknown }
  /** Finishes "Couldn’t load…", such as "the users". */
  what: string
  children: (data: T) => ReactNode
}) {
  if (data !== undefined) return children(data)
  if (!error) return <Loading />
  return <LoadFailed what={what} error={error} onRetry={() => void refetch()} />
}

/** Says that something couldn't be read from the server, with a way to try again. */
export function LoadFailed({ what, error, onRetry }: { what: string; error: Error; onRetry: () => void }) {
  return (
    <Message title={`Couldn’t load ${what}`} action={<Button onClick={onRetry}>Try again</Button>}>
      {error.message}
    </Message>
  )
}
