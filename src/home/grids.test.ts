import { describe, expect, it } from 'vitest'
import { arrangementOf, keepPlaces, setPlaces } from './arrange'
import { fromOlder, turned } from './grids'
import type { App, LayoutItem, LayoutPage, WidgetItem } from './model'
import { overlaps, UPRIGHT, WIDE, type Grid, type Place, type Places } from './places'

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
    expect(Object.fromEntries(places)).toEqual({ 0: [0, 0, 5, 6], 1: [5, 0, 3, 3], 2: [5, 3, 2, 3], 3: [7, 3, 1, 3] })
  })

  it('has room for as many of the smallest widgets as fit', () => {
    const small = Array.from({ length: 40 }, (_, index): Place => [(index % 8) * 3, Math.floor(index / 8) * 3, 3, 3])
    const places = fromOlder(things(small))
    expect(isClear(places, WIDE)).toBe(true)
    expect([...places.values()]).toEqual(small.map(([column, row]) => [column / 3, row / 3, 1, 1]))
  })

  it('keeps rows of icons and small widgets even, with no gaps between them', () => {
    const row = Array.from({ length: 12 }, (_, index): Place => [(index % 6) * 4, Math.floor(index / 6) * 4, 4, 4])
    expect([...fromOlder(things(row)).values()]).toEqual(row.map((place) => place.map((each) => each / 4)))
  })

  it('counts over what this version saved, since only an older one can have written it after', () => {
    const own = [number('a', { places: { '8x6': [0, 0, 2, 2] } }), number('b', { places: { '8x6': [2, 0, 2, 2] } })]
    // Someone went back to version 0.3, which knows nothing of `places` and keeps them.
    const back = [
      { ...own[0]!, place: [16, 0, 8, 8] },
      { ...own[1]!, place: [0, 0, 16, 16] }
    ]
    const page = { items: [...back, number('c', { place: [16, 8, 8, 8] })] }
    expect(placed(page, WIDE)).toEqual({ a: [5, 0, 3, 3], b: [0, 0, 5, 6], c: [5, 3, 3, 3] })
  })

  it('keeps a full screen of icons and small widgets full', () => {
    const places = fromOlder(
      things([
        [0, 0, 8, 8],
        [8, 0, 8, 8],
        [16, 0, 4, 4],
        [20, 0, 4, 4],
        [16, 4, 8, 4],
        [0, 8, 8, 8],
        [8, 8, 8, 8],
        [16, 8, 8, 8]
      ])
    )
    expect(isClear(places, WIDE)).toBe(true)
    expect([...places.values()].reduce((sum, [, , width, height]) => sum + width * height, 0)).toBe(48)
  })

  it('keeps icons even where they fill the screen or go on below it, or something only touches its edges', () => {
    const icons = (count: number) =>
      Array.from({ length: count }, (_, index): Place => [(index % 6) * 4, Math.floor(index / 6) * 4, 4, 4])
    for (const [places, isFixed] of [
      [icons(24), true],
      [icons(30), true],
      [icons(30), false],
      [[icons(1)[0]!, icons(24)[23]!], false]
    ] as [Place[], boolean][]) {
      const converted = fromOlder(things(places).map((thing) => ({ ...thing, isFixed })))
      expect([...converted.values()]).toEqual(places.map((place) => place.map((each) => each / 4)))
    }
  })

  it('is gone from everything after a move, also from what it left where it was', () => {
    const a = number('a', { place: [0, 0, 8, 8], places: { '8x6': [0, 0, 2, 2] } })
    const pages = [{ items: [a, number('b', { place: [8, 0, 4, 4] })] }]
    const { places } = arrangementOf(pages[0], apps, WIDE)
    expect(places.get('a')).toEqual([0, 0, 2, 2])
    const next = setPlaces(pages, 0, new Map(places).set('b', [2, 0, 2, 2]), apps, WIDE)
    expect(next[0]!.items.some((item) => 'place' in item)).toBe(false)
    expect(placed(next[0], WIDE)).toEqual({ a: [0, 0, 2, 2], b: [2, 0, 2, 2] })
  })

  it('has an app that comes back where it was, unless something else is there now', () => {
    const icon: LayoutItem = { type: 'app', id: 'kip', place: [8, 0, 4, 4] }
    const at = (place: Place) => [icon, number('a', { places: { '8x6': place } })]
    expect(placed({ items: at([0, 0, 2, 2]) }, WIDE)).toEqual({ a: [0, 0, 2, 2], kip: [2, 0, 1, 1] })
    const taken = placed({ items: at([2, 0, 2, 2]) }, WIDE)
    expect(taken.a).toEqual([2, 0, 2, 2])
    expect(taken.kip).toEqual([0, 0, 1, 1])
  })

  it('goes away once a wide screen has places of its own, and not for an upright one', () => {
    const items: LayoutItem[] = [number('a', { place: [0, 0, 8, 8] }), { type: 'app', id: 'kip', place: [8, 0, 4, 4] }]
    const pages: LayoutPage[] = [{ items }]
    expect(placed(pages[0], WIDE)).toEqual({ a: [0, 0, 2, 2], kip: [2, 0, 1, 1] })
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
      [6, 0, 2, 2],
      [6, 2, 2, 2],
      [6, 4, 2, 1],
      [6, 5, 2, 1]
    ])
  )
  expect(Object.fromEntries(places)).toEqual({
    0: [0, 0, 6, 6],
    1: [0, 6, 2, 2],
    2: [2, 6, 2, 2],
    3: [4, 6, 2, 1],
    4: [4, 7, 2, 1]
  })
})

it('makes an app as wide as an upright screen once it is wider than half of it, and leaves a widget as it was', () => {
  const wide = (width: number, isFrame: boolean) =>
    turned([{ id: 'one', place: [0, 0, width, 4], min: [1, 1], isFrame }]).get('one')
  expect(wide(4, true)).toEqual([0, 0, 6, 4])
  expect(wide(3, true)).toEqual([0, 0, 3, 4])
  expect(wide(5, false)).toEqual([0, 0, 5, 4])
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
  const at = (place: Place) => ({ places: { '8x6': place } })
  const pages: LayoutPage[] = [{ items: [number('a', at([0, 0, 2, 2])), number('b', at([6, 0, 2, 2]))] }]

  it('follows the wide arrangement until it has its own', () => {
    expect(placed(pages[0], UPRIGHT)).toEqual({ a: [0, 0, 2, 2], b: [2, 0, 2, 2] })
    const own = setPlaces(
      pages,
      0,
      new Map(arrangementOf(pages[0], apps, UPRIGHT).places).set('b', [4, 6, 2, 2]),
      apps,
      UPRIGHT
    )
    expect(placed(own[0], UPRIGHT).b).toEqual([4, 6, 2, 2])
    expect(placed(own[0], WIDE)).toEqual(placed(pages[0], WIDE))
    const wide = setPlaces(own, 0, new Map(arrangementOf(own[0], apps, WIDE).places).set('b', [0, 3, 2, 2]), apps, WIDE)
    expect(placed(wide[0], UPRIGHT).b).toEqual([4, 6, 2, 2])
  })

  it('leaves an order someone chose on a phone alone', () => {
    const [page] = pages
    const own = [{ items: page!.items.toReversed() }]
    const next = setPlaces(
      own,
      0,
      new Map(arrangementOf(own[0], apps, UPRIGHT).places).set('b', [4, 6, 2, 2]),
      apps,
      UPRIGHT
    )
    expect(next[0]!.items.map(({ id }) => id)).toEqual(['b', 'a'])
  })

  it('leaves the list alone, which a phone and a wide screen without places go by', () => {
    for (const items of [pages[0]!.items, [number('a'), number('b')]]) {
      const page = { items }
      const own = setPlaces(
        [page],
        0,
        new Map(arrangementOf(page, apps, UPRIGHT).places).set('a', [0, 6, 2, 2]),
        apps,
        UPRIGHT
      )
      expect(own[0]!.items.map(({ id }) => id)).toEqual(['a', 'b'])
      expect(placed(own[0], WIDE)).toEqual(placed(page, WIDE))
      // A move on the wide one still sets the order.
      const wide = setPlaces(
        own,
        0,
        new Map(arrangementOf(own[0], apps, WIDE).places).set('a', [0, 4, 2, 2]),
        apps,
        WIDE
      )
      expect(wide[0]!.items.map(({ id }) => id)).toEqual(['b', 'a'])
    }
  })

  it('goes on following when only a setting changed or something was removed', () => {
    const label = { options: { label: 'A' } }
    const [a, b] = pages[0]!.items as [WidgetItem, WidgetItem]
    // Its settings hold the size it is drawn at.
    const { pages: renamed } = keepPlaces(pages, [{ items: [{ ...a, ...label, size: '2x1' }, b] }], apps, UPRIGHT)
    expect(renamed[0]!.items).toEqual([{ ...a, ...label }, b])
    const { pages: fewer } = keepPlaces(pages, [{ items: [b] }], apps, UPRIGHT)
    expect(fewer[0]!.items).toEqual([b])
    const bare = [{ items: [number('a'), number('b')] }]
    expect(keepPlaces(bare, [{ items: bare[0]!.items.slice(1) }], apps, UPRIGHT).pages[0]!.items).toEqual([number('b')])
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
