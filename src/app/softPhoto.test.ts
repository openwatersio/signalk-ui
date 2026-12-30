import { expect, test } from 'vitest'
import { blurAcross } from './softPhoto'

const blur = (pixels: number[], width: number, height: number) => [
  ...blurAcross(blurAcross(pixels, width, height), height, width)
]
const reds = (pixels: number[]) => pixels.filter((_, index) => index % 4 === 0)

test('one color stays as it is, up to the edges', () => {
  const pixels = Array.from({ length: 5 * 3 }, () => [200, 100, 50, 255]).flat()
  for (const [index, value] of blur(pixels, 5, 3).entries()) expect(value).toBeCloseTo(pixels[index]!, 2)
})

test('a bright spot spreads evenly around where it was', () => {
  const [width, height] = [31, 21]
  const pixels = Array.from({ length: width * height }, (_, index) =>
    index === 10 * width + 15 ? [255, 255, 255, 255] : [0, 0, 0, 255]
  ).flat()
  const red = reds(blur(pixels, width, height))
  const at = (x: number, y: number) => red[y * width + x]!
  expect(Math.max(...red)).toBe(at(15, 10))
  expect(at(15, 10)).toBeLessThan(10)
  for (const [x, y] of [
    [12, 10],
    [18, 10],
    [15, 7],
    [15, 13]
  ] as const)
    expect(at(x, y)).toBeCloseTo(at(18, 10), 3)
  expect(red.reduce((sum, value) => sum + value, 0)).toBeCloseTo(255, 0)
})
