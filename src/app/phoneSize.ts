import { useSyncExternalStore } from 'react'

const phone = matchMedia('(width < 48rem), (max-height: 28rem)')
const watch = (changed: () => void) => {
  phone.addEventListener('change', changed)
  return () => phone.removeEventListener('change', changed)
}

/** Whether the screen is a phone's, upright or held sideways, where an open app has no main menu beside it or under it. */
export const useIsPhoneSize = () => useSyncExternalStore(watch, () => phone.matches)
