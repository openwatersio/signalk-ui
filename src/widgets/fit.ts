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

/** How long a number keeps the room of a longer one it has just been, in milliseconds. */
export const HOLD = 60_000

/**
 * The most each of several numbers has been within the hold, such as how wide a value was. A value that hovers where
 * it gains a digit then stays where it is. One that is more than `spare` above what it is now is passed over. `of`
 * says what the numbers are of, and others start afresh.
 */
export function useLately(now: readonly number[], of: string, spare = Infinity): number[] {
  const afresh = () => ({ of, each: now.map((value) => [value]) })
  const [seen, setSeen] = useState(afresh)
  const isSame = seen.of === of && seen.each.length === now.length
  const isNew = !isSame || now.some((value, index) => !seen.each[index]!.includes(value))
  // More room is given at once, since a number has to fit.
  const current = !isNew
    ? seen
    : isSame
      ? {
          of,
          each: seen.each.map((values, index) => (values.includes(now[index]!) ? values : [...values, now[index]!]))
        }
      : afresh()
  if (isNew) setSeen(current)

  // One for each amount it no longer is, counted from when it last was.
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => {
    current.each.forEach((values, index) => {
      for (const value of values) {
        const key = [of, index, value].join('\n')
        const timer = timers.current.get(key)
        if (value === now[index]) {
          clearTimeout(timer)
          timers.current.delete(key)
        } else if (!timer)
          timers.current.set(
            key,
            setTimeout(() => {
              timers.current.delete(key)
              setSeen((last) =>
                last.of === of
                  ? {
                      of,
                      each: last.each.map((all, at) => (at === index ? all.filter((other) => other !== value) : all))
                    }
                  : last
              )
            }, HOLD)
          )
      }
    })
  })
  useEffect(() => {
    const all = timers.current
    return () => {
      for (const timer of all.values()) clearTimeout(timer)
      all.clear()
    }
  }, [])
  return now.map((value, index) => Math.max(...current.each[index]!.filter((each) => each <= value + spare)))
}

/**
 * How large an element is inside, and again whenever that changes. Until it has been measured, or where nothing is
 * laid out, it is `usual`.
 */
export function useBox(usual: { width: number; height: number }) {
  const [element, ref] = useState<HTMLElement | null>(null)
  const [box, setBox] = useState<{ width: number; height: number }>()
  useLayoutEffect(() => {
    if (!element) return
    const keep = (width: number, height: number) => {
      if (width > 0 && height > 0)
        setBox((last) => (last?.width === width && last.height === height ? last : { width, height }))
    }
    keep(element.clientWidth, element.clientHeight)
    if (typeof ResizeObserver === 'undefined') return
    const watching = new ResizeObserver(([entry]) => {
      if (entry) keep(entry.contentRect.width, entry.contentRect.height)
    })
    watching.observe(element)
    return () => watching.disconnect()
  }, [element])
  return { ref, box: box ?? usual }
}
