import { describe, expect, it } from 'vitest'
import { arrangementOf, keepOrder, keepPlaces, setPlaces } from './arrange'
import { addItem, move, moveTo, putApp, remove, replace } from './layout'
import type { App, LayoutItem, LayoutPage, WidgetItem } from './model'
import { resize, WIDE, type Place } from './places'

const apps = ['a', 'b', 'c', 'd'].map((id): App => ({ id, name: id, open: `/${id}/` }))
const at = (place: Place) => ({ places: { '9x6': place } })
const icon = (id: string, place?: Place): LayoutItem => ({ type: 'app', id, ...(place && at(place)) })
const number = (id: string, more: Partial<WidgetItem> = {}): WidgetItem => ({
  type: 'widget',
  id,
  widget: 'number',
  size: '1x1',
  paths: { value: { path: id } },
  ...more
})
const chart: LayoutItem = { type: 'frame', id: 'chart', app: 'a' }
const ids = (page?: LayoutPage) => page?.items.map(({ id }) => id)
const placeOf = (pages: LayoutPage[], id: string, on = 0) =>
  (pages[on]?.items.find((item) => item.id === id)?.places as Record<string, number[]> | undefined)?.['9x6']

it('leaves the icon of an app that is gone out, with the place it had', () => {
  const pages = [{ items: [icon('gone', [0, 0, 1, 1]), icon('a')] }]
  const { places } = arrangementOf(pages[0], apps, WIDE)
  expect([...places.keys()]).toEqual(['a'])
  expect(placeOf(setPlaces(pages, 0, places, apps, WIDE), 'gone')).toEqual([0, 0, 1, 1])
})

describe('moving something', () => {
  const pages: LayoutPage[] = [{ items: [chart, number('x'), number('y')] }]

  it('saves a place for everything, and the order a phone shows is the one it is read in', () => {
    const { places } = arrangementOf(pages[0], apps, WIDE)
    const next = setPlaces(pages, 0, new Map(places).set('x', [6, 4, 1, 1]), apps, WIDE)
    expect(next[0]!.items).toEqual([
      { ...chart, ...at([0, 0, 6, 6]) },
      number('y', at([6, 2, 2, 2])),
      number('x', at([6, 4, 1, 1]))
    ])
  })

  it('keeps the order of the list once it is another one', () => {
    const own = [{ items: [number('y', at([1, 0, 1, 1])), number('x', at([0, 0, 1, 1]))] }]
    const { places } = arrangementOf(own[0], apps, WIDE)
    expect(ids(setPlaces(own, 0, new Map(places).set('x', [0, 2, 1, 1]), apps, WIDE)[0])).toEqual(['y', 'x'])
  })

  it('gives a phone the size a widget is now drawn at', () => {
    const own = [{ items: [number('x', at([0, 0, 1, 1])), number('y', at([4, 0, 1, 1]))] }]
    const { places } = arrangementOf(own[0], apps, WIDE)
    const next = setPlaces(own, 0, new Map(places).set('x', [0, 0, 2, 1]), apps, WIDE)
    expect(next[0]!.items.find(({ id }) => id === 'x')).toMatchObject({ size: '2x1' })
    expect(next[0]!.items.find(({ id }) => id === 'y')).toMatchObject({ size: '1x1' })
  })
})

describe('adding, removing and changing', () => {
  const pages: LayoutPage[] = [
    { items: [number('x', at([0, 0, 1, 1])), number('y', at([1, 0, 1, 1]))] },
    { items: [icon('b')] }
  ]

  it('moves nothing that was there', () => {
    const less = keepPlaces(pages, remove(pages, 'x', 0), apps, WIDE).pages
    expect(placeOf(less, 'y')).toEqual([1, 0, 1, 1])
    const more = keepPlaces(less, addItem(less, number('z'), 0), apps, WIDE).pages
    expect(placeOf(more, 'y')).toEqual([1, 0, 1, 1])
    expect(placeOf(more, 'z')).toBeDefined()
    // The other page wasn't touched.
    expect(more[1]).toBe(pages[1])
  })

  it('gives an app that runs the largest space there is, and its icon the corner of that', () => {
    const made = keepPlaces(pages, putApp(pages, 0, { app: 'a', isPane: true }), apps, WIDE).pages
    const frame = made[0]!.items.find(({ type }) => type === 'frame')!
    expect(placeOf(made, frame.id)).toEqual([0, 1, 9, 5])
    const back = keepPlaces(made, putApp(made, 0, { app: 'a', isPane: false }, frame as never), apps, WIDE).pages
    expect(placeOf(back, 'a')).toEqual([0, 1, 1, 1])
  })

  it('keeps an icon the size it is when something else needs its space', () => {
    const page = { items: [icon('b', [8, 0, 1, 1]), number('x', at([0, 0, 8, 6]))] }
    const { places, mins } = arrangementOf(page, apps, WIDE)
    // It is pushed to where there is space, and with none it holds its ground.
    expect(resize(places, 'x', [0, 0, 9, 6], mins, WIDE)).toBeUndefined()
    const moved = resize(places, 'x', [0, 0, 9, 5], mins, WIDE)
    expect(moved?.get('b')).toEqual([8, 5, 1, 1])
  })

  it('makes room for an icon that becomes the app on a full dashboard', () => {
    const full: LayoutPage[] = [{ items: [icon('b', [0, 0, 1, 1]), number('x', at([1, 0, 8, 6]))] }]
    const next = keepPlaces(full, putApp(full, 0, { app: 'b', isPane: true }, full[0]!.items[0] as never), apps, WIDE)
    expect(next.pages).toHaveLength(1)
    expect(next.pages[0]!.items).toHaveLength(2)
  })

  it('puts what finds no room on a new dashboard after the full one', () => {
    const full: LayoutPage[] = [{ items: [number('x', at([0, 0, 9, 6]))] }, pages[1]!]
    const { pages: next, overflow } = keepPlaces(full, putApp(full, 0, { app: 'c', isPane: false }), apps, WIDE)
    expect(overflow).toBe(1)
    expect(next.map(ids)).toEqual([['x'], ['c'], ['b']])
  })

  it('goes on below on a dashboard that already does', () => {
    const long: LayoutPage[] = [{ items: [number('x', at([0, 0, 9, 8]))] }]
    const { pages: next, overflow } = keepPlaces(long, putApp(long, 0, { app: 'c', isPane: false }), apps, WIDE)
    expect(overflow).toBeUndefined()
    expect(placeOf(next, 'c')).toEqual([0, 8, 1, 1])
  })

  it('takes the size something had to another dashboard', () => {
    const large = [{ items: [number('x', at([2, 2, 4, 3]))] }, pages[1]!]
    const { pages: next } = keepPlaces(large, moveTo(large, 'x', 1, 0), apps, WIDE)
    expect(ids(next[0])).toEqual([])
    expect((placeOf(next, 'x', 1) as number[]).slice(2)).toEqual([4, 3])
  })

  it('follows a size chosen by name', () => {
    const { pages: next } = keepPlaces(pages, replace(pages, number('x', { size: '2x1' })), apps, WIDE)
    expect(placeOf(next, 'x')).toEqual([0, 0, 2, 1])
    expect(placeOf(next, 'y')).toEqual([2, 0, 1, 1])
    // The other page is as it was saved, or one saved by the name of its template would lose that.
    expect(next[1]).toBe(pages[1])
  })

  it('tells the size a widget is drawn at from the one a phone gives it', () => {
    const wide = [{ items: [number('x', { size: '1x1', ...at([0, 0, 6, 3]) })] }]
    const drawn = { ...wide[0]!.items[0]!, size: '2x1' }
    // Saved with only another name, it stays as it is on both.
    const { pages: named } = keepPlaces(wide, replace(wide, { ...drawn, name: 'Speed' } as never), apps, WIDE)
    expect(named[0]!.items[0]).toMatchObject({ name: 'Speed', size: '1x1', ...at([0, 0, 6, 3]) })
    // The one the phone has is another here.
    const { pages: small } = keepPlaces(wide, replace(wide, { ...drawn, size: '1x1' } as never), apps, WIDE)
    expect(small[0]!.items[0]).toMatchObject({ size: '1x1', ...at([0, 0, 1, 1]) })
  })

  it('keeps the size a widget had when there is no room for the one chosen', () => {
    const items = Array.from({ length: 45 }, (_, index) =>
      number(`n${index}`, at([index % 9, Math.floor(index / 9), 1, 1]))
    )
    const full: LayoutPage[] = [{ items: [...items, number('low', at([0, 5, 9, 1]))] }]
    const { pages: next, cramped } = keepPlaces(
      full,
      replace(full, number('n0', { size: '2x1', ...at([0, 0, 1, 1]) })),
      apps,
      WIDE
    )
    expect(cramped).toBe(0)
    expect(next[0]!.items[0]).toMatchObject({ size: '1x1', ...at([0, 0, 1, 1]) })
  })
})

describe('another order on a phone', () => {
  it('leaves larger screens as they were on a dashboard without places', () => {
    const pages: LayoutPage[] = [{ items: [number('x'), number('y'), icon('gone')] }, { items: [icon('b')] }]
    const before = arrangementOf(pages[0], apps, WIDE).places
    const next = keepOrder(pages, move(pages, 1, 0, 0), apps)
    expect(ids(next[0])).toEqual(['y', 'x', 'gone'])
    expect(new Map(arrangementOf(next[0], apps, WIDE).places)).toEqual(new Map(before))
    expect(next[1]).toBe(pages[1])
  })

  it('writes no places when something is added', () => {
    const pages: LayoutPage[] = [{ items: [number('x')] }]
    expect(placeOf(keepOrder(pages, addItem(pages, number('y'), 0), apps), 'x')).toBeUndefined()
  })
})
