import { useEffect, type ReactNode } from 'react'
import { useBlocker } from 'react-router'
import { Confirm } from '@/components/Confirm'
import type { SAVED } from '@/settings/saved'

/** Asks before leaving with unsaved changes, unless the navigation says they were just saved. */
export function LeaveGuard({ when, children }: { when: boolean; children?: ReactNode }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      when &&
      // Leaving an editor at `?edit` only changes the search.
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search) &&
      !(nextLocation.state as typeof SAVED | null)?.saved
  )
  useEffect(() => {
    if (!when) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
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
