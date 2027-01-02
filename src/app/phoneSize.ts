import { useSyncExternalStore } from 'react'

const matches = (query: string) => {
  const media = matchMedia(query)
  const watch = (changed: () => void) => {
    media.addEventListener('change', changed)
    return () => media.removeEventListener('change', changed)
  }
  return () => useSyncExternalStore(watch, () => media.matches)
}

/** Whether the screen is a phone's, upright or held sideways, where an open app has no main menu beside it or under it. */
export const useIsPhoneSize = matches('(width < 48rem), (max-height: 28rem)')

/**
 * Whether the screen is as narrow as a phone held upright, as `md:` has it. The main menu is then a row under a
 * dashboard, and every other page has Back. Held sideways, most phones are wide enough for the menu at the side.
 */
export const useIsNarrow = matches('(width < 48rem)')
