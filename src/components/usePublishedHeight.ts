import { useEffect, type RefObject } from 'react'

/** Keeps an element's height in a CSS variable on the document, for what has to sit below it. */
export function usePublishedHeight(box: RefObject<HTMLElement | null>, variable: `--${string}`) {
  useEffect(() => {
    const element = box.current!
    const { style } = document.documentElement
    const sizes = new ResizeObserver(() => style.setProperty(variable, `${element.offsetHeight}px`))
    sizes.observe(element)
    return () => {
      sizes.disconnect()
      style.removeProperty(variable)
    }
  }, [box, variable])
}
