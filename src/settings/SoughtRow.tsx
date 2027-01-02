import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { cn } from 'cn'
import { useSought } from './useSought'

/** A row in a card that an address can lead to, by its `id` as the `setting`. It draws the divider its row can't. */
export function SoughtRow({ id, children }: { id: string; children: ReactNode }) {
  const { className, ...sought } = useSought(id, useSearchParams()[0].get('setting') === id)
  return (
    <div
      {...sought}
      className={cn(
        'relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:bg-border',
        className
      )}
    >
      {children}
    </div>
  )
}
