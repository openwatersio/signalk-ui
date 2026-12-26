import { useEffect, type RefObject } from 'react'

/** Keeps an element's height in a CSS variable on the document, for what has to sit below it, while the element is there. */
export function usePublishedHeight(box: RefObject<HTMLElement | null>, variable: `--${string}`, isThere = true) {
  useEffect(() => {
    const element = box.current
    if (!isThere || !element) return
    const { style } = document.documentElement
    const publish = () => style.setProperty(variable, `${element.offsetHeight}px`)
    // Known before anything is drawn below it, so nothing jumps.
    publish()
    const sizes = new ResizeObserver(publish)
    sizes.observe(element)
    return () => {
      sizes.disconnect()
      style.removeProperty(variable)
    }
  }, [box, variable, isThere])
}
