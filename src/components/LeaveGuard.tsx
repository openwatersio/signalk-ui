import { useEffect, useRef, type ReactNode } from 'react'
import { useBlocker, type Location } from 'react-router'
import { Confirm } from '@/components/Confirm'
import { askToLeave, guardUnsaved } from '@/lib/unsaved'
import type { SAVED } from '@/settings/saved'

interface LeaveGuardProps {
  /** Whether something here isn't saved yet, a save on its way included. */
  when: boolean
  /** While a save is on its way, leaving asks nothing. The changes still count as unsaved, since the save can fail. */
  isSaving?: boolean
  /** Says a move to somewhere keeps the changes, as turning a page of what is being edited does. */
  stays?: (next: Location) => boolean
  children?: ReactNode
}

/** Asks before leaving with unsaved changes, unless the navigation says they were just saved. */
export function LeaveGuard({ when, isSaving = false, stays, children }: LeaveGuardProps) {
  const asks = when && !isSaving
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      asks &&
      !stays?.(nextLocation) &&
      // Leaving an editor at `?edit` only changes the search.
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search) &&
      !(nextLocation.state as typeof SAVED | null)?.saved
  )
  const isLeaving = useRef(false)
  useEffect(() => (when ? guardUnsaved() : undefined), [when])
  const isAsking = blocker.state === 'blocked'
  useEffect(() => (isAsking ? askToLeave() : undefined), [isAsking])
  useEffect(() => {
    if (!asks) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', warn)
    // The iPhone app reads it, and asks before it leaves the page.
    document.documentElement.dataset.unsaved = ''
    return () => {
      removeEventListener('beforeunload', warn)
      delete document.documentElement.dataset.unsaved
    }
  }, [asks])
  return (
    <Confirm
      open={isAsking}
      title="Leave without saving?"
      action="Leave"
      cancel="Keep editing"
      destructive
      onConfirm={() => {
        isLeaving.current = true
        blocker.proceed?.()
      }}
      onClose={() => {
        // It also closes after "Leave". Going back happens a moment later, and a reset before that would block it again.
        if (!isLeaving.current && isAsking) blocker.reset()
        isLeaving.current = false
      }}
    >
      {children ?? 'Your changes to these settings will be lost.'}
    </Confirm>
  )
}
