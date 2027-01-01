import { describe, expect, it } from 'vitest'
import type { Size } from './model'
import { overlaps, type Place } from './places'
import { cut, share } from './share'

const ALL: Place = [0, 0, 9, 6]

describe('cutting a length', () => {
  it('goes by the shares, in whole cells that leave nothing over', () => {
    expect(cut(0, 24, [2, 1])).toEqual([
      [0, 16],
      [16, 8]
    ])
    expect(cut(3, 16, [1, 1, 1])).toEqual([
      [3, 5],
      [8, 6],
      [14, 5]
    ])
    expect(cut(0, 24, [])).toEqual([])
  })
})

describe('sharing a place', () => {
  const engine: Size[] = ['2x2', '2x1']
  const tank: Size[] = ['1x2', '1x1', '2x1']
  const device: Size[] = ['2x1', '1x1']

  it('fills it with a few, and makes none more than three times its own size', () => {
    expect(share(1, '1x2', tank, ALL)).toEqual([[0, 0, 3, 6]])
    expect(share(1, '2x1', device, ALL)).toEqual([[0, 0, 6, 3]])
    expect(share(2, '2x2', engine, ALL)).toEqual([
      [0, 0, 4, 6],
      [4, 0, 4, 6]
    ])
    expect(share(4, '2x2', engine, ALL)).toEqual([
      [0, 0, 4, 3],
      [4, 0, 4, 3],
      [0, 3, 4, 3],
      [4, 3, 4, 3]
    ])
  })

  it('makes the first rows taller where they don’t come out even', () => {
    expect(share(4, '2x1', ['1x1', '2x1'], [6, 0, 3, 6])).toEqual([
      [6, 0, 3, 2],
      [6, 2, 3, 2],
      [6, 4, 3, 1],
      [6, 5, 3, 1]
    ])
  })

  it('keeps each at the size it was named, where another is no larger', () => {
    // Two by two is larger still, and would lay the tanks down.
    expect(share(4, '1x2', tank, ALL).map(([, , width, height]) => [width, height])).toEqual(Array(4).fill([2, 6]))
  })

  it('stays inside, with nothing over anything else and none too small', () => {
    for (const [size, sizes] of [
      ['1x1', ['1x1', '2x1']],
      ['2x1', device],
      ['1x2', tank],
      ['2x2', engine]
    ] as [Size, Size[]][])
      for (const place of [ALL, [6, 0, 3, 6], [0, 2, 9, 2]] as Place[])
        for (let count = 1; count <= 60; count++) {
          const all = share(count, size, sizes, place)
          expect(all.length).toBeGreaterThan(0)
          expect(all.length).toBeLessThanOrEqual(count)
          for (const [index, [column, row, width, height]] of all.entries()) {
            expect(column).toBeGreaterThanOrEqual(place[0])
            expect(row).toBeGreaterThanOrEqual(place[1])
            expect(column + width).toBeLessThanOrEqual(place[0] + place[2])
            expect(row + height).toBeLessThanOrEqual(place[1] + place[3])
            expect(Math.min(width, height)).toBeGreaterThanOrEqual(1)
            for (const other of all.slice(index + 1)) expect(overlaps(all[index]!, other)).toBe(false)
          }
        }
  })

  it('holds as many as can be read, and none in too little room', () => {
    expect(share(60, '2x1', device, ALL)).toHaveLength(54)
    expect(share(1, '2x2', engine, [0, 0, 1, 6])).toEqual([])
    expect(share(0, '2x1', device, ALL)).toEqual([])
  })
})
