import type { ReactNode } from 'react'
import { cn } from 'cn'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Side } from '@/data/angles'

/**
 * A number with a chevron on the side it points to. Both sides keep their room, so the number stays put when it changes
 * sides.
 */
export function Sided({ side, children }: { side?: Side; children: ReactNode }) {
  const Chevron = side === 'port' ? ChevronLeft : ChevronRight
  return (
    <span className="relative inline-block px-[0.6em] whitespace-nowrap">
      <span>{children}</span>
      {side && (
        <>
          <span className="sr-only"> {side}</span>
          {/* Out of the line, so it can't move the number up or down. */}
          <Chevron
            aria-hidden
            data-side={side}
            strokeWidth={3}
            className={cn(
              'absolute top-1/2 size-[0.7em] -translate-y-1/2 text-primary',
              side === 'port' ? '-left-[0.1em]' : '-right-[0.1em]'
            )}
          />
        </>
      )}
    </span>
  )
}
