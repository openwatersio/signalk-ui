import { describe, expect, it } from 'vitest'
import {
  WIDE,
  UPRIGHT,
  drawnAt,
  minsOf,
  moveNear,
  overlaps,
  placesOf,
  readingOrder,
  readPlace,
  resize,
  rowsOf,
  spaceFor,
  step,
  stretch,
  type Place,
  type Places,
  type Thing
} from './places'

const board = (places: Record<string, Place>): Places => new Map(Object.entries(places))
const flat = (places?: Places) => places && Object.fromEntries(places)
const mins = (places: Places, min: [number, number] = [1, 1]) => new Map([...places.keys()].map((id) => [id, min]))
const thing = (id: string, units: [number, number] = [1, 1], more: Partial<Thing> = {}): Thing => ({
  id,
  units,
  min: [1, 1],
  ...more
})
const isSound = (places: Places) => {
  const all = [...places.values()]
  return all.every(
    (one, index) =>
      one[0] >= 0 &&
      one[1] >= 0 &&
      one[0] + one[2] <= WIDE.columns &&
      !all.slice(index + 1).some((two) => overlaps(one, two))
  )
}

it('reads only a place that is on a dashboard', () => {
  expect(readPlace([0, 0, 8, 6], WIDE)).toEqual([0, 0, 8, 6])
  expect(readPlace([0, 0, 8, 6], UPRIGHT)).toBeUndefined()
  for (const junk of [
    undefined,
    '0,0',
    [0, 0, 1],
    [0, 0, 0, 1],
    [7, 0, 2, 1],
    [-1, 0, 2, 2],
    [0.5, 0, 2, 2],
    [0, 1e9, 2, 2]
  ])
    expect(readPlace(junk, WIDE)).toBeUndefined()
})

describe('a dashboard with no places yet', () => {
  const app = (id: string) => thing(id, [2, 2], { isFrame: true })

  it('fills from the top left, at twice the size while everything fits the screen', () => {
    const icon = thing('icon', [1, 1], { isFixed: true })
    expect(flat(placesOf([thing('a', [2, 1]), thing('b'), icon], WIDE))).toEqual({
      a: [0, 0, 4, 2],
      b: [4, 0, 2, 2],
      icon: [6, 0, 1, 1]
    })
    const many = placesOf(
      Array.from({ length: 13 }, (_, index) => thing(String(index))),
      WIDE
    )
    expect(many.get('0')).toEqual([0, 0, 1, 1])
    // With more than the screen has room for, it goes on below.
    const most = placesOf(
      Array.from({ length: 52 }, (_, index) => thing(String(index))),
      WIDE
    )
    expect(rowsOf(most, WIDE)).toBe(7)
    expect(isSound(most)).toBe(true)
  })

  it('gives the apps three quarters, or all of it with nothing else', () => {
    expect(flat(placesOf([app('chart')], WIDE))).toEqual({ chart: [0, 0, 8, 6] })
    expect(flat(placesOf([app('chart'), thing('speed', [2, 1]), thing('depth', [2, 1])], WIDE))).toEqual({
      chart: [0, 0, 6, 6],
      speed: [6, 0, 2, 2],
      depth: [6, 2, 2, 2]
    })
    // One more than fits makes them shorter, and as wide as they were.
    const readings = ['1', '2', '3', '4'].map((id) => thing(id, [2, 1]))
    expect(placesOf([app('chart'), ...readings], WIDE).get('4')).toEqual([6, 3, 2, 1])
    expect(flat(placesOf([app('a'), app('b'), app('c')], WIDE))).toEqual({
      a: [0, 0, 4, 3],
      b: [4, 0, 4, 3],
      c: [0, 3, 8, 3]
    })
  })

  it('puts what is beside an app under it on an upright screen', () => {
    expect(flat(placesOf([app('chart'), thing('speed', [2, 1])], UPRIGHT))).toEqual({
      chart: [0, 0, 6, 6],
      speed: [0, 6, 4, 2]
    })
  })

  it('puts what has no place among what has, and one of two in the same place elsewhere', () => {
    const places = placesOf(
      [thing('a', [1, 1], { place: [0, 0, 3, 3] }), thing('b', [1, 1], { place: [1, 1, 3, 3] }), thing('c')],
      WIDE
    )
    expect(places.get('a')).toEqual([0, 0, 3, 3])
    expect(isSound(places)).toBe(true)
  })
})

describe('dragging', () => {
  it('leaves the rest alone when it lands in empty space, which stays empty behind it', () => {
    const places = board({ a: [0, 0, 2, 2], b: [2, 0, 2, 2] })
    expect(flat(moveNear(places, 'a', 5, 3, mins(places), WIDE))).toEqual({ a: [5, 3, 2, 2], b: [2, 0, 2, 2] })
    // It stops at the edges.
    expect(moveNear(places, 'a', 99, -5, mins(places), WIDE)!.get('a')).toEqual([6, 0, 2, 2])
  })

  it('trades places on a full dashboard', () => {
    const places = placesOf(
      Array.from({ length: 48 }, (_, index) => thing(String(index))),
      WIDE
    )
    expect(rowsOf(places, WIDE)).toBe(WIDE.rows)
    const next = moveNear(places, '0', 2, 0, mins(places), WIDE)!
    expect(next.get('0')).toEqual(places.get('2'))
    expect(next.get('2')).toEqual(places.get('0'))
    expect(isSound(next)).toBe(true)
  })

  it('moves a chart to the other side of its widgets', () => {
    const places = board({ chart: [0, 0, 6, 6], a: [6, 0, 2, 3], b: [6, 3, 2, 3] })
    expect(flat(moveNear(places, 'chart', 2, 0, mins(places), WIDE))).toEqual({
      chart: [2, 0, 6, 6],
      a: [0, 0, 2, 3],
      b: [0, 3, 2, 3]
    })
  })

  it('makes a chart that fills the dashboard smaller for what is dropped on it, and no smaller than it can be', () => {
    const places = board({ chart: [0, 0, 8, 5], a: [0, 5, 8, 1] })
    expect(isSound(moveNear(places, 'a', 0, 0, mins(places), WIDE)!)).toBe(true)
    const least = new Map([
      ['chart', [8, 5]],
      ['a', [1, 1]]
    ] as const)
    expect(moveNear(places, 'a', 0, 2, least, WIDE)).toBeUndefined()
  })
})

describe('resizing', () => {
  it('moves the edge between two things for both', () => {
    const places = board({ chart: [0, 0, 5, 6], a: [5, 0, 3, 3], b: [5, 3, 3, 3] })
    expect(flat(resize(places, 'chart', [0, 0, 6, 6], mins(places), WIDE))).toEqual({
      chart: [0, 0, 6, 6],
      a: [6, 0, 2, 3],
      b: [6, 3, 2, 3]
    })
    // They can get no smaller, and there is nowhere else for them.
    expect(resize(places, 'chart', [0, 0, 8, 6], mins(places), WIDE)).toBeUndefined()
  })

  it('pushes what is ahead while there is space', () => {
    const places = board({ a: [0, 0, 2, 2], b: [2, 0, 2, 2] })
    expect(resize(places, 'a', [0, 0, 4, 2], mins(places), WIDE)!.get('b')).toEqual([4, 0, 2, 2])
  })
})

describe('the menu', () => {
  it('steps by a cell, or past what is in the way, and stops at the edge', () => {
    const places = board({ a: [1, 0, 2, 2], b: [3, 0, 2, 2], c: [5, 0, 3, 6], d: [0, 2, 5, 4] })
    expect(step(places, 'a', 'left', WIDE)!.get('a')).toEqual([0, 0, 2, 2])
    expect(step(board({ a: [0, 0, 2, 2] }), 'a', 'left', WIDE)).toBeUndefined()
    const next = step(places, 'a', 'right', WIDE)!
    expect(next.get('a')).toEqual([3, 0, 2, 2])
    expect(next.get('b')![0]).toBeLessThan(3)
  })

  it('changes a size by a cell, the other way at the edge', () => {
    const places = board({ a: [6, 0, 2, 2] })
    const least = mins(places)
    expect(stretch(places, 'a', 'wider', least, WIDE)!.get('a')).toEqual([5, 0, 3, 2])
    expect(stretch(places, 'a', 'taller', least, WIDE)!.get('a')).toEqual([6, 0, 2, 3])
    expect(stretch(places, 'a', 'narrower', least, WIDE)!.get('a')).toEqual([6, 0, 1, 2])
    expect(stretch(board({ a: [0, 0, 1, 1] }), 'a', 'narrower', least, WIDE)).toBeUndefined()
    // The bottom of the screen is where it ends, and not a row further.
    expect(stretch(board({ a: [0, 0, 1, 6] }), 'a', 'taller', least, WIDE)).toBeUndefined()
  })
})

it('never puts two things in one place, whatever is dragged where', () => {
  // The same numbers each time.
  let seed = 7
  const pick = (below: number) => (seed = (seed * 16807) % 2147483647) % below
  let places = placesOf(
    Array.from({ length: 14 }, (_, index) => thing(String(index), [1 + (index % 2), 1 + (index % 3 ? 0 : 1)])),
    WIDE
  )
  const least = minsOf(
    [...places.keys()].map((id) => thing(id)),
    places
  )
  for (let turn = 0; turn < 150; turn++) {
    const id = String(pick(14))
    const [column, row] = places.get(id)!
    const how = pick(3)
    const next =
      how === 0
        ? moveNear(places, id, pick(WIDE.columns), pick(WIDE.rows), least, WIDE)
        : how === 1
          ? resize(
              places,
              id,
              [column, row, 1 + pick(WIDE.columns - column), 1 + pick(Math.max(1, WIDE.rows - row))],
              least,
              WIDE
            )
          : step(places, id, (['left', 'right', 'up', 'down'] as const)[pick(4)]!, WIDE)
    if (!next) continue
    expect([...next.keys()].sort()).toEqual([...places.keys()].sort())
    expect(isSound(next)).toBe(true)
    expect([...next.values()].every(([, , width, height]) => width >= 1 && height >= 1)).toBe(true)
    places = next
  }
})

it('finds the largest space for something new, and none when it would be too small', () => {
  const places = board({ a: [0, 0, 7, 5], b: [7, 0, 1, 3] })
  expect(spaceFor(places, [1, 1], [1, 1], WIDE)).toEqual([0, 5, 1, 1])
  // One row is too few for an app.
  expect(spaceFor(places, [8, 6], [2, 2], WIDE)).toBeUndefined()
  expect(spaceFor(board({ a: [0, 0, 6, 6] }), [8, 6], [2, 2], WIDE)).toEqual([6, 0, 2, 6])
  expect(spaceFor(board({ a: [0, 0, 8, 6] }), [1, 1], [1, 1], WIDE)).toBeUndefined()
})

it('draws a widget at the largest size it comes in that fits', () => {
  expect(drawnAt([0, 0, 3, 1], ['2x2', '2x1', '1x1'])).toBe('2x1')
  expect(drawnAt([0, 0, 2, 2], ['1x2', '1x1', '2x1'])).toBe('2x1')
  expect(drawnAt([0, 0, 2, 3], ['1x2', '1x1', '2x1'])).toBe('1x2')
  expect(drawnAt([0, 0, 1, 1], ['2x1'])).toBe('2x1')
})

it('reads by row, then from the left', () => {
  expect(readingOrder(board({ a: [4, 4, 2, 2], b: [9, 0, 2, 2], c: [0, 4, 2, 2] }))).toEqual(['b', 'c', 'a'])
})
