import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Shown } from './layout'
import type { Place, Places } from './places'

/* What shows where one thing ends and the next begins on a dashboard with no space: a line, and one sheet of glass. */

/** Left, top, width and height, in any unit. */
type Box = readonly [left: number, top: number, width: number, height: number]

/** For what is picked up and beside nothing. */
export const ALL_SIDES = 'left top'

const touches = (start: number, size: number, other: number, its: number) => start < other + its && other < start + size

/**
 * The sides something has to draw a line on besides its right and bottom, which it always does. What is before it draws
 * the one between them, since a see-through line drawn by both is twice as strong. Nothing is before it at the edge of
 * an empty space. The edge of the page needs no line.
 */
export function openSides([left, top, width, height]: Box, all: Iterable<Box>): string | undefined {
  let [isLeftOpen, isTopOpen] = [left > 0, top > 0]
  for (const [x, y, w, h] of all) {
    if (x + w === left && touches(top, height, y, h)) isLeftOpen = false
    if (y + h === top && touches(left, width, x, w)) isTopOpen = false
  }
  return [isLeftOpen && 'left', isTopOpen && 'top'].filter(Boolean).join(' ') || undefined
}

/**
 * The sheet of glass behind widgets, cut to where they are. Each goes around its own box and back to the corner, so the
 * same widgets always have as many points, and the sheet glides along when they do. The glass itself is in styles/theme.css.
 */
const sheet = (boxes: readonly Box[], across: string, down: string): CSSProperties => {
  const point = (x: number, y: number) => `calc(${x} * ${across}) calc(${y} * ${down})`
  const points = boxes.flatMap(([x, y, w, h]) => [
    '0 0',
    point(x, y),
    point(x + w, y),
    point(x + w, y + h),
    point(x, y + h),
    point(x, y)
  ])
  return { ['--sheet' as string]: points.length ? `polygon(${points.join(', ')})` : 'inset(100%)' }
}

/** The sheet behind widgets on a board. */
export const sheetOn = (places: readonly Place[], rows: number, columns: number) =>
  sheet(places, `${100 / columns}%`, `${100 / rows}%`)

/** A side to the pixel, which is at the same place as that of the one it touches, though each was rounded by itself. */
const meet = (end: number, starts: readonly number[]) => starts.find((start) => Math.abs(start - end) <= 1) ?? end

/** Where the widgets in a list are, which the browser lays out. Without what a drag does to them, which moves
 * them only on the screen. */
export function useLaidOut(shown: readonly Shown[], className: string) {
  const list = useRef<HTMLUListElement>(null)
  const [boxes, setBoxes] = useState<Places>(new Map())
  const order = shown.map(({ item }) => (item.type === 'widget' ? `${item.id} ${item.widget} ${item.size}` : '')).join()
  useLayoutEffect(() => {
    const element = list.current!
    const measure = () => {
      const found = shown.flatMap(({ item }, index) => {
        const tile = element.children[index] as HTMLElement | undefined
        return item.type === 'widget' && tile ? [{ id: item.id, tile }] : []
      })
      const lefts = found.map(({ tile }) => tile.offsetLeft)
      const tops = found.map(({ tile }) => tile.offsetTop)
      const next = found.map(({ id, tile }): [string, Place] => {
        const { offsetLeft: left, offsetTop: top, offsetWidth, offsetHeight } = tile
        return [id, [left, top, meet(left + offsetWidth, lefts) - left, meet(top + offsetHeight, tops) - top]]
      })
      setBoxes((was) => (String([...was]) === String(next) ? was : new Map(next)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- A new list comes with every value. Only its order matters.
  }, [order, className])
  return { list, boxes, style: sheet([...boxes.values()], '1px', '1px') }
}
