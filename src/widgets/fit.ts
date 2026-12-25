import { useLayoutEffect, useState } from 'react'

/** The first of a few wordings, longest first, that fits its box on one line, or the last when none does. */
export function useFitting(wordings: readonly string[]) {
  // Held as state, so a box that is drawn later is measured then.
  const [box, setBox] = useState<HTMLSpanElement | null>(null)
  const [index, setIndex] = useState(0)
  const all = JSON.stringify(wordings)
  useLayoutEffect(() => {
    if (!box) return
    const each = JSON.parse(all) as string[]
    // Measured out of sight in the box's own type, since the box may be showing a shorter one.
    const measure = () => {
      const probe = document.createElement('span')
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap'
      box.append(probe)
      const room = box.getBoundingClientRect().width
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
    watching.observe(box)
    // The first measure can come before the font has loaded, and is then of another font's letters.
    void document.fonts?.ready.then(measure)
    return () => watching.disconnect()
  }, [box, all])
  return { box: setBox, wording: wordings[Math.min(index, wordings.length - 1)] ?? '' }
}
