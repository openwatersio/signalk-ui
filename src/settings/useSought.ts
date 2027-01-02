import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

/** Visits that have gone to their setting. Coming back to one returns to where the page was scrolled instead. */
const arrived = new Set<string>()
/** The visit whose setting is kept in view, which it is until someone touches the page. */
let held: string | undefined

/** Goes to a setting when the address asks for it. Spread the result on the setting's row, which it marks. */
export function useSought(id: string, isSought: boolean, block: ScrollLogicalPosition = 'center') {
  const row = useRef<HTMLDivElement>(null)
  // An address typed into the browser has no key of its own, so the setting tells those apart.
  const visit = `${useLocation().key} ${id}`
  // An effect, so it comes after the shell has scrolled a new page to its top. It focuses the row rather than its control,
  // so the row stands out until something else is touched and no on-screen keyboard opens.
  useEffect(() => {
    const element = row.current
    if (!element || !isSought || (arrived.has(visit) && held !== visit)) return
    if (!arrived.has(visit)) {
      arrived.add(visit)
      held = visit
      element.focus({ preventScroll: true })
      element.scrollIntoView({ block })
    }
    // What is above it may still be loading, and would push it out of view.
    const page = element.closest('main')
    if (!page?.firstElementChild) return
    const resized = new ResizeObserver(() => element.scrollIntoView({ block }))
    resized.observe(page)
    resized.observe(page.firstElementChild)
    const listening = new AbortController()
    const stop = () => {
      resized.disconnect()
      listening.abort()
    }
    const letGo = ({ type, target }: Event) => {
      // Coming back to the window focuses the row again.
      if (type === 'focusin' && target === element) return
      held = undefined
      stop()
    }
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'focusin'])
      addEventListener(type, letGo, { capture: true, passive: true, signal: listening.signal })
    return stop
  }, [isSought, visit, block])
  return {
    ref: row,
    tabIndex: isSought ? -1 : undefined,
    className: isSought ? 'transition-colors outline-none focus:bg-primary/15' : undefined
  }
}
