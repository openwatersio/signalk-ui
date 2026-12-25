import { useLayoutEffect, useRef, useState } from 'react'

/** The first of a few wordings, longest first, that fits its box on one line, or the last when none does. */
export function useFitting(wordings: readonly string[]) {
  const box = useRef<HTMLSpanElement>(null)
  const [index, setIndex] = useState(0)
  const all = wordings.join('\n')
  useLayoutEffect(() => {
    const outer = box.current
    if (!outer) return
    // Measured out of sight in the box's own type, since the box may be showing a shorter one.
    const measure = () => {
      const probe = document.createElement('span')
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap'
      outer.append(probe)
      const room = outer.getBoundingClientRect().width
      const each = all.split('\n')
      const first = each.findIndex((wording) => {
        probe.textContent = wording
        return probe.getBoundingClientRect().width <= room
      })
      probe.remove()
      setIndex(first < 0 ? each.length - 1 : first)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watching = new ResizeObserver(measure)
    watching.observe(outer)
    // The first measure can come before the font has loaded, and is then of another font's letters.
    void document.fonts?.ready.then(measure)
    return () => watching.disconnect()
  }, [all])
  return { box, wording: wordings[Math.min(index, wordings.length - 1)] ?? '' }
}
