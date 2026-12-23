import { useEffect, type ReactNode } from 'react'
import { useBlocker, type Location } from 'react-router'
import { Confirm } from '@/components/Confirm'
import type { SAVED } from '@/settings/saved'

let guarding = 0

/** Whether a page has changes that leaving it would lose. For ways out that aren't a change of page, such as signing out. */
export const hasUnsaved = () => guarding > 0

interface LeaveGuardProps {
  when: boolean
  /** Says a move to somewhere keeps the changes, as turning a page of what is being edited does. */
  stays?: (next: Location) => boolean
  children?: ReactNode
}

/** Asks before leaving with unsaved changes, unless the navigation says they were just saved. */
export function LeaveGuard({ when, stays, children }: LeaveGuardProps) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      when &&
      !stays?.(nextLocation) &&
      // Leaving an editor at `?edit` only changes the search.
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search) &&
      !(nextLocation.state as typeof SAVED | null)?.saved
  )
  useEffect(() => {
    if (!when) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', warn)
    guarding++
    return () => {
      removeEventListener('beforeunload', warn)
      guarding--
    }
  }, [when])
  return (
    <Confirm
      open={blocker.state === 'blocked'}
      title="Leave without saving?"
      action="Leave"
      cancel="Keep editing"
      destructive
      onConfirm={() => blocker.proceed?.()}
      onClose={() => blocker.state === 'blocked' && blocker.reset()}
    >
      {children ?? 'Your changes to these settings will be lost.'}
    </Confirm>
  )
}
