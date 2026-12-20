import type { ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from 'cn'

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
