import { expect, test } from 'vitest'
import { openSides, sheetOn } from './lines'

test('something draws the line between it and what is before it only where that is nothing', () => {
  const all = [
    [0, 0, 2, 1],
    [2, 0, 1, 1],
    [1, 1, 1, 1],
    [4, 1, 1, 1],
    [1, 2, 1, 1]
  ] as const
  const sides = all.map((box) => openSides(box, all))
  // The page's own edges need none. The third has space on its left, and the fourth on its left and above it.
  expect(sides).toEqual([undefined, undefined, 'left', 'left top', 'left'])
})

test('one beside part of it is enough to draw that line', () => {
  const tall = [1, 0, 1, 2] as const
  expect(openSides(tall, [tall, [0, 1, 1, 1]])).toBeUndefined()
  // At a corner nothing is shared.
  expect(openSides([1, 1, 1, 1], [[0, 0, 1, 1]])).toBe('left top')
})

test('the glass has as many points wherever the same widgets are, so it can glide', () => {
  const points = (style: object) => String(Object.values(style)[0]).split(', ')
  const before = points(sheetOn([[0, 0, 1, 1], [1, 0, 2, 1]], 6, 8)) // prettier-ignore
  const after = points(sheetOn([[1, 0, 1, 1], [5, 3, 2, 3]], 6, 8)) // prettier-ignore
  expect(after).toHaveLength(before.length)
  expect(after).toHaveLength(12)
  expect(sheetOn([], 6, 8)).toEqual({ '--sheet': 'inset(100%)' })
})
