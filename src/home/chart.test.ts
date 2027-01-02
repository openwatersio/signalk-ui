import { describe, expect, it } from 'vitest'
import { chartFor } from './chart'
import { arrangementFor } from './FramePage'
import { buildApps } from './model'
import { settles } from './Panel'

describe('the chart on a page', () => {
  const apps = buildApps(
    ['signalk-binnacle', '@mxtommy/kip', '@signalk/freeboard-sk', 'signalk-charts-provider-simple'].map((name) => ({
      name
    }))
  )

  it('is Freeboard-SK until another chart app is opened', () => {
    expect(chartFor(apps)?.id).toBe('@signalk/freeboard-sk')
    expect(chartFor(apps, { 'signalk-binnacle': 5, '@signalk/freeboard-sk': 3 })?.id).toBe('signalk-binnacle')
    // Opened last, but not a chart to steer by.
    expect(chartFor(apps, { '@mxtommy/kip': 9, 'signalk-charts-provider-simple': 9 })?.id).toBe('@signalk/freeboard-sk')
  })

  it('is whichever is installed, or nothing', () => {
    expect(chartFor(buildApps([{ name: 'signalk-binnacle' }]))?.id).toBe('signalk-binnacle')
    expect(chartFor(buildApps([{ name: '@mxtommy/kip' }]))).toBeUndefined()
  })
})

describe('fitting a page with a chart to the screen', () => {
  it.each([
    ['a tablet', 940, 820, 'placed'],
    ['a tablet held upright', 724, 1180, 'placed'],
    ['a small tablet held upright', 648, 1133, 'placed'],
    ['a phone', 390, 786, 'panel'],
    ['a phone on its side', 748, 390, 'side'],
    ['a phone with its keyboard open', 390, 340, 'panel']
  ])('on %s', (_, width, height, expected) => {
    expect(arrangementFor(width, height)).toBe(expected)
  })
})

it('a panel let go of goes the way it was flicked, or else to the nearest height', () => {
  const heights = [0, 56, 400] as const
  const at = (height: number, speed = 0) => settles(height, heights, speed)
  expect([at(20), at(40), at(200), at(300)]).toEqual([0, 1, 1, 2])
  // A flick goes one on, from wherever it was let go of.
  expect([at(10, 1), at(80, 1), at(390, -1), at(50, -1)]).toEqual([1, 2, 1, 0])
  // At either end there is no further to go.
  expect([at(400, 1), at(0, -1)]).toEqual([2, 0])
})
