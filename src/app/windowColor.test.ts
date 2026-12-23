import { describe, expect, it } from 'vitest'
import { luminance, mix, parse, scrimFor, shade, summarize, toHex } from './windowColor'

describe('colors', () => {
  it('reads and writes hex', () => {
    expect(parse('#5C5045')).toEqual([92, 80, 69])
    expect(toHex([92, 80, 69])).toBe('#5c5045')
    expect(toHex([0.4, 254.6, 9])).toBe('#00ff09')
  })

  it('mixes two colors by a share', () => {
    expect(mix([0, 0, 0], [200, 100, 50], 0.5)).toEqual([100, 50, 25])
    expect(shade([200, 100, 50], 0.45)).toEqual([110, 55, 27.5])
  })

  it('measures brightness as contrast does', () => {
    expect(luminance([0, 0, 0])).toBe(0)
    expect(luminance([255, 255, 255])).toBeCloseTo(1)
  })
})

describe('scrimFor', () => {
  it('leaves a dark color alone', () => {
    expect(scrimFor([40, 60, 80])).toBe(0)
  })

  it('darkens a bright color until white words read on it', () => {
    for (const color of [parse('#ffffff'), parse('#c8cdd2'), parse('#8c8c8c')]) {
      const scrim = scrimFor(color)
      expect(scrim).toBeGreaterThan(0)
      // White on the result has a contrast of at least 4.5 to 1.
      expect(1.05 / (luminance(shade(color, scrim)) + 0.05)).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('summarize', () => {
  it('finds the average and the brightest column of a strip', () => {
    // Two rows of sixteen pixels, dark but for one white column.
    const pixels = Array.from({ length: 32 }, (_, at) => (at % 16 === 5 ? [255, 255, 255, 255] : [15, 15, 15, 255]))
    const { average, brightest } = summarize(pixels.flat())
    expect(average).toEqual([30, 30, 30])
    expect(brightest).toEqual([255, 255, 255])
    // The strip is dark on the whole, and the clock may still sit on its bright part.
    expect(scrimFor(average)).toBe(0)
    expect(scrimFor(brightest)).toBeGreaterThan(0)
  })
})
