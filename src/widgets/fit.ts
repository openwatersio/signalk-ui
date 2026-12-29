import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/** The fewest letters that say how a name starts. */
const START = 3

/**
 * A name cut before its last word, as in "Fresh wa… 1", with as much of the start as fits. Nothing when the last word
 * leaves no room for a start.
 */
export function cutBeforeEnd(name: string, fits: (text: string) => boolean): string | undefined {
  const [, start, end] = /^(.*\S)\s+(\S+)$/su.exec(name.trim()) ?? []
  if (!start) return undefined
  const letters = [...start]
  const cutAt = (length: number) => `${letters.slice(0, length).join('').trimEnd()}… ${end}`
  // Halving, since each try lays out the page.
  let [shortest, longest] = [START - 1, letters.length - 1]
  while (shortest < longest) {
    const middle = Math.ceil((shortest + longest) / 2)
    if (fits(cutAt(middle))) shortest = middle
    else longest = middle - 1
  }
  return shortest < START ? undefined : cutAt(shortest)
}

/**
 * The first of a few wordings, longest first, that fits its box on one line, or the last when none does. With
 * `keepsEnd`, `cut` is then that one with its last word whole, where there is room for it.
 */
export function useFitting(wordings: readonly string[], keepsEnd = false) {
  // Held as state, so a box that is drawn later is measured then.
  const [box, setBox] = useState<HTMLSpanElement | null>(null)
  const [index, setIndex] = useState(0)
  const [cut, setCut] = useState<string>()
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
      const fits = (text: string) => {
        probe.textContent = text
        return probe.getBoundingClientRect().width <= room
      }
      const first = each.findIndex(fits)
      setIndex(first < 0 ? each.length - 1 : first)
      setCut(first < 0 && keepsEnd ? cutBeforeEnd(each.at(-1) ?? '', fits) : undefined)
      probe.remove()
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watching = new ResizeObserver(measure)
    watching.observe(box)
    // The first measure can come before the font has loaded, and is then of another font's letters.
    void document.fonts?.ready.then(measure)
    return () => watching.disconnect()
  }, [box, all, keepsEnd])
  return { box: setBox, wording: wordings[Math.min(index, wordings.length - 1)] ?? '', cut }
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
