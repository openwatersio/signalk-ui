import { useRef, useSyncExternalStore, type TouchEvent } from 'react'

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
  // First, so it still folds where the browser's storage is full.
  show(next)
  try {
    if (next) localStorage.setItem(KEY, FOLDED)
    else localStorage.removeItem(KEY)
  } catch {
    // It stays that way until the page closes.
  }
}

// Another window on this screen. Its key is null when everything was cleared.
addEventListener('storage', ({ key }) => (key === KEY || key === null) && show(read()))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const useMenuFolded = () => useSyncExternalStore(subscribe, () => isFolded)

/** How far from the screen's edge a swipe is the browser's or the device's own, which goes back. */
export const EDGE_PX = 24
const SWIPE_PX = 40

/** Folds the menu with a finger going left on it, and opens it with one going right. */
export function useFoldSwipe(isOff: boolean) {
  const from = useRef<{ x: number; y: number }>(undefined)
  return {
    onTouchStart: ({ touches, target }: TouchEvent) => {
      const touch = touches[0]
      const isOurs =
        !isOff &&
        touches.length === 1 &&
        touch!.clientX >= EDGE_PX &&
        // While dashboards are arranged, a finger on one drags it.
        !(target as Element).closest('[data-draggable]') &&
        matchMedia('(min-width: 64rem)').matches
      from.current = isOurs ? { x: touch!.clientX, y: touch!.clientY } : undefined
    },
    onTouchMove: ({ touches }: TouchEvent) => {
      if (!from.current) return
      // Another finger can have landed beside the menu, where its start isn't heard.
      if (touches.length > 1) return void (from.current = undefined)
      const across = touches[0]!.clientX - from.current.x
      const down = Math.abs(touches[0]!.clientY - from.current.y)
      if (Math.max(Math.abs(across), down) < SWIPE_PX) return
      // It counts once, by the way it went first.
      from.current = undefined
      if (Math.abs(across) > 2 * down) setMenuFolded(across < 0)
    },
    onTouchEnd: () => (from.current = undefined),
    onTouchCancel: () => (from.current = undefined)
  }
}
