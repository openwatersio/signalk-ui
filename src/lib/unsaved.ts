import { useSyncExternalStore } from 'react'

let guarding = 0

/** Whether a page has changes that leaving it would lose. For ways out that aren't a change of page, such as signing out. */
export const hasUnsaved = () => guarding > 0

/** Counts a page as having some, until the function it returns is called. */
export function guardUnsaved() {
  guarding++
  return () => void guarding--
}

let asking = 0
const listeners = new Set<() => void>()
const changeAsking = (by: number) => {
  asking += by
  for (const listener of listeners) listener()
}

/** Counts as asking whether to leave with unsaved changes, until the function it returns is called. */
export function askToLeave() {
  changeAsking(1)
  return () => changeAsking(-1)
}

/** Whether a page is asking that. What covers the screen has to let the question be seen. */
export const useIsAskingToLeave = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    () => asking > 0
  )
