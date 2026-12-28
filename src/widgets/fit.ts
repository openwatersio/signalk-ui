import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * The first of a few wordings, longest first, that fits its box on one line, or the last when none does. `isTight` says
 * that the one shown wouldn't fit with `spare` pixels less.
 */
export function useFitting(wordings: readonly string[], spare = 0) {
  // Held as state, so a box that is drawn later is measured then.
  const [box, setBox] = useState<HTMLSpanElement | null>(null)
  const [index, setIndex] = useState(0)
  const [isTight, setIsTight] = useState(false)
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
      const widths = each.map((wording) => {
        probe.textContent = wording
        return probe.getBoundingClientRect().width
      })
      const first = widths.findIndex((width) => width <= room)
      probe.remove()
      const shown = first < 0 ? each.length - 1 : first
      setIndex(shown)
      setIsTight(widths[shown]! > room - spare)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watching = new ResizeObserver(measure)
    watching.observe(box)
    // The first measure can come before the font has loaded, and is then of another font's letters.
    void document.fonts?.ready.then(measure)
    return () => watching.disconnect()
  }, [box, all, spare])
  return { box: setBox, wording: wordings[Math.min(index, wordings.length - 1)] ?? '', isTight }
}

/** How long a number keeps the size of a longer one it has just been, in milliseconds. */
export const HOLD = 30_000

/**
 * The room to size a number for: its own, or that of a longer one it has been within the hold. A value that hovers
 * where it gains a digit then stays one size. `of` says what the number is of, and another one starts afresh.
 */
export function useHeld(width: number, of: string) {
  const [held, setHeld] = useState({ width, of })
  // Room for a longer number is given at once, since it has to fit.
  if (held.of !== of || width > held.width) setHeld({ width, of })
  const room = held.of === of ? Math.max(width, held.width) : width
  const latest = useRef(width)
  /** The longest it has been since the hold began. */
  const longest = useRef(width)
  useEffect(() => {
    latest.current = width
    longest.current = Math.max(longest.current, width)
  })
  const isShorter = width < room
  useEffect(() => {
    if (!isShorter) return
    longest.current = latest.current
    // Counted from when it last was that long. A length in between that it has had since is held in its turn.
    const timer = setTimeout(() => setHeld({ width: longest.current, of }), HOLD)
    return () => clearTimeout(timer)
  }, [isShorter, room, of])
  return room
}
