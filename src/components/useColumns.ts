import { useLayoutEffect, useState, type RefObject } from 'react'

/** How many columns fit in a width, in pixels: each wants at least about 300. */
const fit = (width: number) => (width >= 1500 ? 4 : width >= 960 ? 3 : width >= 620 ? 2 : 1)

/** How many columns of a column view fit in the element, from one on a phone to four on a wide screen. */
export function useColumns(element: RefObject<HTMLElement | null>) {
  const [columns, setColumns] = useState(1)
  useLayoutEffect(() => {
    const target = element.current
    if (!target) return
    // It reports the size once as soon as it starts watching, before the page is drawn.
    const observer = new ResizeObserver(([entry]) => setColumns(fit(entry!.contentRect.width)))
    observer.observe(target)
    return () => observer.disconnect()
  }, [element])
  return columns
}
