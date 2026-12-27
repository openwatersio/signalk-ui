import { describe, expect, it } from 'vitest'
import {
  COLUMNS,
  drawnAt,
  minsOf,
  moveNear,
  overlaps,
  placesOf,
  readingOrder,
  readPlace,
  resize,
  ROWS,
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
const mins = (places: Places, min: [number, number] = [3, 3]) => new Map([...places.keys()].map((id) => [id, min]))
const thing = (id: string, units: [number, number] = [1, 1], more: Partial<Thing> = {}): Thing => ({
  id,
  units,
  min: [3, 3],
  ...more
})
const isSound = (places: Places) => {
  const all = [...places.values()]
  return all.every(
    (one, index) =>
      one[0] >= 0 &&
      one[1] >= 0 &&
      one[0] + one[2] <= COLUMNS &&
      !all.slice(index + 1).some((two) => overlaps(one, two))
  )
}

it('reads only a place that is on a dashboard', () => {
  expect(readPlace([0, 0, 24, 16])).toEqual([0, 0, 24, 16])
  for (const junk of [
    undefined,
    '0,0',
    [0, 0, 1],
    [0, 0, 0, 1],
    [20, 0, 6, 1],
    [-1, 0, 2, 2],
    [0.5, 0, 2, 2],
    [0, 1e9, 2, 2]
  ])
    expect(readPlace(junk)).toBeUndefined()
})

describe('a dashboard with no places yet', () => {
  it('fills from the top left, larger while everything fits the screen', () => {
    expect(flat(placesOf([thing('a', [2, 1]), thing('b'), thing('c', [1, 2])]))).toEqual({
      a: [0, 0, 8, 4],
      b: [8, 0, 4, 4],
      c: [12, 0, 4, 8]
    })
    const many = placesOf(Array.from({ length: 30 }, (_, index) => thing(String(index))))
    expect(many.get('0')).toEqual([0, 0, 3, 3])
    expect(rowsOf(many)).toBe(ROWS)
    // With more than the screen has room for, it goes on below.
    const most = placesOf(Array.from({ length: 60 }, (_, index) => thing(String(index))))
    expect(rowsOf(most)).toBeGreaterThan(ROWS)
    expect(isSound(most)).toBe(true)
  })

  it('gives the apps two thirds, or all of it with nothing else', () => {
    const app = (id: string) => thing(id, [2, 2], { isFrame: true })
    expect(flat(placesOf([app('chart')]))).toEqual({ chart: [0, 0, 24, 16] })
    expect(flat(placesOf([app('chart'), thing('speed', [2, 1]), thing('depth', [2, 1])]))).toEqual({
      chart: [0, 0, 16, 16],
      speed: [16, 0, 8, 4],
      depth: [16, 4, 8, 4]
    })
    // One more than fits makes them shorter, and as wide as they were.
    const readings = ['1', '2', '3', '4', '5'].map((id) => thing(id, [2, 1]))
    expect(placesOf([app('chart'), ...readings]).get('5')).toEqual([16, 12, 8, 3])
    expect(flat(placesOf([app('a'), app('b'), app('c')]))).toEqual({
      a: [0, 0, 12, 8],
      b: [12, 0, 12, 8],
      c: [0, 8, 24, 8]
    })
  })

  it('puts what has no place among what has, and one of two in the same place elsewhere', () => {
    const places = placesOf([
      thing('a', [1, 1], { place: [0, 0, 6, 6] }),
      thing('b', [1, 1], { place: [2, 2, 6, 6] }),
      thing('c')
    ])
    expect(places.get('a')).toEqual([0, 0, 6, 6])
    expect(isSound(places)).toBe(true)
  })
})

describe('dragging', () => {
  it('leaves the rest alone when it lands in empty space, which stays empty behind it', () => {
    const places = board({ a: [0, 0, 4, 4], b: [4, 0, 4, 4] })
    expect(flat(moveNear(places, 'a', 15, 9, mins(places)))).toEqual({ a: [15, 9, 4, 4], b: [4, 0, 4, 4] })
    // It stops at the edges.
    expect(moveNear(places, 'a', 99, -5, mins(places))!.get('a')).toEqual([20, 0, 4, 4])
  })

  it('trades places on a full dashboard, without being lined up exactly', () => {
    const places = placesOf(Array.from({ length: 24 }, (_, index) => thing(String(index))))
    expect(rowsOf(places)).toBe(ROWS)
    const next = moveNear(places, '0', 7, 1, mins(places))!
    expect(next.get('0')).toEqual(places.get('2'))
    expect(next.get('2')).toEqual(places.get('0'))
    expect(isSound(next)).toBe(true)
  })

  it('moves a chart to the other side of its widgets', () => {
    const places = board({ chart: [0, 0, 16, 16], a: [16, 0, 8, 8], b: [16, 8, 8, 8] })
    expect(flat(moveNear(places, 'chart', 7, 0, mins(places)))).toEqual({
      chart: [8, 0, 16, 16],
      a: [0, 0, 8, 8],
      b: [0, 8, 8, 8]
    })
  })

  it('makes a chart that fills the dashboard smaller for what is dropped on it, and no smaller than it can be', () => {
    const places = board({ chart: [0, 0, 24, 12], a: [0, 12, 24, 4] })
    const next = moveNear(places, 'a', 0, 0, mins(places))!
    expect(isSound(next)).toBe(true)
    const tight = board({ chart: [0, 0, 24, 14], a: [0, 14, 24, 2] })
    const least = new Map([
      ['chart', [24, 14]],
      ['a', [2, 2]]
    ] as const)
    expect(moveNear(tight, 'a', 0, 6, least)).toBeUndefined()
  })
})

describe('resizing', () => {
  it('moves the edge between two things for both', () => {
    const places = board({ chart: [0, 0, 16, 16], a: [16, 0, 8, 8], b: [16, 8, 8, 8] })
    expect(flat(resize(places, 'chart', [0, 0, 19, 16], mins(places)))).toEqual({
      chart: [0, 0, 19, 16],
      a: [19, 0, 5, 8],
      b: [19, 8, 5, 8]
    })
    // They can get no smaller, and there is nowhere else for them.
    expect(resize(places, 'chart', [0, 0, 22, 16], mins(places))).toBeUndefined()
  })

  it('pushes what is ahead while there is space', () => {
    const places = board({ a: [0, 0, 4, 4], b: [4, 0, 4, 4] })
    expect(resize(places, 'a', [0, 0, 7, 4], mins(places))!.get('b')).toEqual([7, 0, 4, 4])
  })
})

describe('the menu', () => {
  it('steps by a cell, or past what is in the way, and stops at the edge', () => {
    const places = board({
      a: [1, 0, 4, 4],
      b: [5, 0, 4, 4],
      ...{ c: [9, 0, 15, 16] as Place, d: [0, 4, 9, 12] as Place }
    })
    expect(step(places, 'a', 'left')!.get('a')).toEqual([0, 0, 4, 4])
    expect(step(board({ a: [0, 0, 4, 4] }), 'a', 'left')).toBeUndefined()
    const next = step(places, 'a', 'right')!
    expect(next.get('a')).toEqual([5, 0, 4, 4])
    expect(next.get('b')![0]).toBeLessThan(5)
  })

  it('changes a size by a cell, the other way at the edge', () => {
    const places = board({ a: [20, 0, 4, 4] })
    const least = mins(places)
    expect(stretch(places, 'a', 'wider', least)!.get('a')).toEqual([19, 0, 5, 4])
    expect(stretch(places, 'a', 'taller', least)!.get('a')).toEqual([20, 0, 4, 5])
    expect(stretch(places, 'a', 'narrower', least)!.get('a')).toEqual([20, 0, 3, 4])
    expect(stretch(board({ a: [0, 0, 3, 3] }), 'a', 'narrower', least)).toBeUndefined()
  })
})

it('never puts two things in one place, whatever is dragged where', () => {
  // The same numbers each time.
  let seed = 7
  const pick = (below: number) => (seed = (seed * 16807) % 2147483647) % below
  let places = placesOf(
    Array.from({ length: 14 }, (_, index) => thing(String(index), [1 + (index % 2), 1 + (index % 3 ? 0 : 1)]))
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
        ? moveNear(places, id, pick(COLUMNS), pick(ROWS), least)
        : how === 1
          ? resize(places, id, [column, row, 3 + pick(22 - column), 3 + pick(Math.max(1, 14 - row))], least)
          : step(places, id, (['left', 'right', 'up', 'down'] as const)[pick(4)]!)
    if (!next) continue
    expect([...next.keys()].sort()).toEqual([...places.keys()].sort())
    expect(isSound(next)).toBe(true)
    expect([...next.values()].every(([, , width, height]) => width >= 3 && height >= 3)).toBe(true)
    places = next
  }
})

it('finds the largest space for something new, and none when it would be too small', () => {
  const places = board({ a: [0, 0, 20, 12], b: [20, 0, 4, 6] })
  expect(spaceFor(places, [4, 4], [3, 3])).toEqual([0, 12, 4, 4])
  // Four rows are too few for an app.
  expect(spaceFor(places, [24, 16], [6, 5])).toBeUndefined()
  expect(spaceFor(board({ a: [0, 0, 16, 16] }), [24, 16], [6, 5])).toEqual([16, 0, 8, 16])
  expect(spaceFor(board({ a: [0, 0, 24, 14] }), [4, 4], [3, 3])).toBeUndefined()
})

it('draws a widget at the largest size it comes in that fits', () => {
  expect(drawnAt([0, 0, 8, 4], ['2x2', '2x1', '1x1'])).toBe('2x1')
  expect(drawnAt([0, 0, 8, 8], ['1x2', '1x1', '2x1'])).toBe('2x1')
  expect(drawnAt([0, 0, 6, 9], ['1x2', '1x1', '2x1'])).toBe('1x2')
  expect(drawnAt([0, 0, 2, 2], ['2x1'])).toBe('2x1')
})

it('reads by row, then from the left', () => {
  expect(readingOrder(board({ a: [4, 4, 2, 2], b: [9, 0, 2, 2], c: [0, 4, 2, 2] }))).toEqual(['b', 'c', 'a'])
})
