import { useLayoutEffect, useSyncExternalStore, type RefObject } from 'react'

let inView: readonly string[] = []
const listeners = new Set<() => void>()
const set = (next: readonly string[]) => {
  inView = next
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Call where a notification is shown on a page, so it gets no toast as well while `box` can be seen. */
export function useSaysOnPage(key: string, box: RefObject<Element | null>) {
  useLayoutEffect(() => {
    let isListed = false
    const list = (isSeen: boolean) => {
      if (isSeen === isListed) return
      isListed = isSeen
      const at = inView.indexOf(key)
      set(isSeen ? [...inView, key] : inView.filter((_, i) => i !== at))
    }
    // Before anything is drawn, so its toast never flashes by. A warning is news only once, so one that comes while its
    // card is scrolled away has to be told apart at once too.
    const { x, y, width, height } = box.current!.getBoundingClientRect()
    list(document.elementsFromPoint(x + width / 2, y + height / 2).includes(box.current!))
    const observer = new IntersectionObserver((entries) => list(entries.at(-1)!.isIntersecting))
    observer.observe(box.current!)
    return () => {
      observer.disconnect()
      list(false)
    }
  }, [key, box])
}

/** The keys of the notifications that can be seen on the open page. */
export const useOnPage = () => useSyncExternalStore(subscribe, () => inView)
