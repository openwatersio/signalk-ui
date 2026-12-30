import { describe, expect, it } from 'vitest'
import { arrangementOf, keepPlaces, setPlaces } from './arrange'
import { fromOlder, turned } from './grids'
import type { App, LayoutItem, LayoutPage, WidgetItem } from './model'
import { overlaps, rowsOf, UPRIGHT, WIDE, type Grid, type Place, type Places } from './places'

const apps: App[] = [{ id: 'kip', name: 'KIP', open: '/kip/' }]
const number = (id: string, more: Partial<WidgetItem> = {}): WidgetItem => ({
  type: 'widget',
  id,
  widget: 'number',
  size: '1x1',
  ...more
})
const isClear = (places: Places, { columns }: Grid) => {
  const all = [...places.values()]
  return all.every(
    (each, index) => each[0] + each[2] <= columns && all.slice(index + 1).every((other) => !overlaps(each, other))
  )
}
const things = (places: Place[]) =>
  places.map((place, index) => ({ id: String(index), place, min: [1, 1] as [number, number] }))
const placed = (page: LayoutPage | undefined, grid: Grid) => Object.fromEntries(arrangementOf(page, apps, grid).places)

describe('what an older version saved', () => {
  it('still fills the screen, with what touched still touching', () => {
    const places = fromOlder(
      things([
        [0, 0, 16, 16],
        [16, 0, 8, 8],
        [16, 8, 4, 8],
        [20, 8, 4, 8]
      ])
    )
    expect(Object.fromEntries(places)).toEqual({ 0: [0, 0, 6, 6], 1: [6, 0, 3, 3], 2: [6, 3, 2, 3], 3: [8, 3, 1, 3] })
  })

  it('has room for as many of the smallest widgets as fit', () => {
    const small = Array.from({ length: 40 }, (_, index): Place => [(index % 8) * 3, Math.floor(index / 8) * 3, 3, 3])
    const places = fromOlder(things(small))
    expect(isClear(places, WIDE)).toBe(true)
    expect(rowsOf(places, WIDE)).toBe(WIDE.rows)
  })

  it('goes away once a wide screen has places of its own, and not for an upright one', () => {
    const items: LayoutItem[] = [number('a', { place: [0, 0, 8, 8] }), { type: 'app', id: 'kip', place: [8, 0, 4, 4] }]
    const pages: LayoutPage[] = [{ items }]
    expect(placed(pages[0], WIDE)).toEqual({ a: [0, 0, 3, 3], kip: [3, 0, 1, 1] })
    const upright = setPlaces(pages, 0, new Map(arrangementOf(pages[0], apps, UPRIGHT).places), apps, UPRIGHT)
    expect(upright[0]!.items[0]).toMatchObject({ place: [0, 0, 8, 8] })
    expect(placed(upright[0], WIDE)).toEqual(placed(pages[0], WIDE))
    const wide = setPlaces(upright, 0, arrangementOf(upright[0], apps, WIDE).places, apps, WIDE)
    expect(wide[0]!.items.some((item) => 'place' in item)).toBe(false)
    expect(placed(wide[0], WIDE)).toEqual(placed(pages[0], WIDE))
  })
})

it('puts a chart over what is beside it on an upright screen', () => {
  const places = turned(
    things([
      [0, 0, 6, 6],
      [6, 0, 3, 2],
      [6, 2, 3, 2],
      [6, 4, 3, 1],
      [6, 5, 3, 1]
    ])
  )
  expect(Object.fromEntries(places)).toEqual({
    0: [0, 0, 6, 6],
    1: [0, 6, 3, 2],
    2: [3, 6, 3, 2],
    3: [0, 8, 3, 1],
    4: [3, 8, 3, 1]
  })
})

it('keeps the order it is read in on an upright screen', () => {
  const places = turned(
    things(Array.from({ length: 8 }, (_, index): Place => [(index % 4) * 2, Math.floor(index / 4), 2, 1]))
  )
  expect([...places.values()]).toEqual([
    [0, 0, 2, 1],
    [2, 0, 2, 1],
    [4, 0, 2, 1],
    [0, 1, 2, 1],
    [2, 1, 2, 1],
    [4, 1, 2, 1],
    [0, 2, 2, 1],
    [2, 2, 2, 1]
  ])
})

describe('an upright screen', () => {
  const at = (place: Place) => ({ places: { '9x6': place } })
  const pages: LayoutPage[] = [{ items: [number('a', at([0, 0, 2, 2])), number('b', at([7, 0, 2, 2]))] }]

  it('follows the wide arrangement until it has its own', () => {
    expect(placed(pages[0], UPRIGHT)).toEqual({ a: [0, 0, 2, 2], b: [2, 0, 2, 2] })
    const own = setPlaces(
      pages,
      0,
      new Map(arrangementOf(pages[0], apps, UPRIGHT).places).set('b', [4, 7, 2, 2]),
      apps,
      UPRIGHT
    )
    expect(placed(own[0], UPRIGHT).b).toEqual([4, 7, 2, 2])
    expect(placed(own[0], WIDE)).toEqual(placed(pages[0], WIDE))
    const wide = setPlaces(own, 0, new Map(arrangementOf(own[0], apps, WIDE).places).set('b', [0, 3, 2, 2]), apps, WIDE)
    expect(placed(wide[0], UPRIGHT).b).toEqual([4, 7, 2, 2])
  })

  it('leaves an order someone chose on a phone alone', () => {
    const [page] = pages
    const own = [{ items: page!.items.toReversed() }]
    const next = setPlaces(
      own,
      0,
      new Map(arrangementOf(own[0], apps, UPRIGHT).places).set('b', [4, 7, 2, 2]),
      apps,
      UPRIGHT
    )
    expect(next[0]!.items.map(({ id }) => id)).toEqual(['b', 'a'])
  })

  it('has room for what was added on a wide one', () => {
    const own = setPlaces(pages, 0, arrangementOf(pages[0], apps, UPRIGHT).places, apps, UPRIGHT)
    const { pages: next } = keepPlaces(own, [{ items: [...own[0]!.items, number('c')] }], apps, WIDE)
    for (const grid of [WIDE, UPRIGHT]) {
      const { places } = arrangementOf(next[0], apps, grid)
      expect(places.size).toBe(3)
      expect(isClear(places, grid)).toBe(true)
    }
  })
})
