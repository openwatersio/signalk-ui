let guarding = 0

/** Whether a page has changes that leaving it would lose. For ways out that aren't a change of page, such as signing out. */
export const hasUnsaved = () => guarding > 0

/** Counts a page as having some, until the function it returns is called. */
export function guardUnsaved() {
  guarding++
  return () => void guarding--
}
