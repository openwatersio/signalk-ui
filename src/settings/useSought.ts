import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

/** Visits that have gone to their setting. Coming back to one returns to where the page was scrolled instead. */
const arrived = new Set<string>()

/** Goes to a setting when the address asks for it. Spread the result on the setting's row, which it marks. */
export function useSought(id: string, isSought: boolean, block: ScrollLogicalPosition = 'center') {
  const row = useRef<HTMLDivElement>(null)
  // An address typed into the browser has no key of its own, so the setting tells those apart.
  const visit = `${useLocation().key} ${id}`
  // An effect, so it comes after the shell has scrolled a new page to its top. It focuses the row rather than its control,
  // so the row stands out until something else is touched and no on-screen keyboard opens.
  useEffect(() => {
    if (!isSought || arrived.has(visit)) return
    arrived.add(visit)
    row.current?.focus({ preventScroll: true })
    row.current?.scrollIntoView({ block })
  }, [isSought, visit, block])
  return {
    ref: row,
    tabIndex: isSought ? -1 : undefined,
    className: isSought ? 'transition-colors outline-none focus:bg-primary/15' : undefined
  }
}
