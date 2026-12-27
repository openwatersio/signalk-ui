import { useSyncExternalStore } from 'react'

/**
 * Whether the side menu is folded to icons where there is room for its names. It belongs to the screen and not to the
 * person, so it stays on the device. See docs/specs/navigation.md.
 */
const KEY = 'signalk-ui.menu'
const FOLDED = 'folded'
const listeners = new Set<() => void>()
const read = () => localStorage.getItem(KEY) === FOLDED
let isFolded = read()

const show = (next: boolean) => {
  isFolded = next
  for (const listener of listeners) listener()
}

export function setMenuFolded(next: boolean) {
  if (next) localStorage.setItem(KEY, FOLDED)
  else localStorage.removeItem(KEY)
  show(next)
}

// Another window on this screen. Its key is null when everything was cleared.
addEventListener('storage', ({ key }) => (key === KEY || key === null) && show(read()))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const useMenuFolded = () => useSyncExternalStore(subscribe, () => isFolded)
