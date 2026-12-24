import type { ReactNode } from 'react'
import { cn } from 'cn'

/** What a page is for, or how the thing on it is doing, in a line under the page's title. */
export const Lead = ({ isProblem, children }: { isProblem?: boolean; children: ReactNode }) => (
  <p className={cn('mb-4 max-w-prose px-1', isProblem ? 'text-destructive' : 'text-muted-foreground')}>{children}</p>
)
