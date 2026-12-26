import { describe, expect, it } from 'vitest'
import { chartFor } from './chart'
import { arrangementFor, hasOneFrameIn } from './FramePage'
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
    ['a tablet', 940, 820, 'side', false],
    ['a tablet held upright', 724, 1180, 'stacked', false],
    ['a small tablet held upright', 648, 1133, 'stacked', false],
    ['a phone', 390, 786, 'panel', true],
    ['a phone on its side', 748, 390, 'side', true],
    ['a phone with its keyboard open', 390, 340, 'panel', true]
  ])('on %s', (_, width, height, expected, hasOneFrame) => {
    expect(arrangementFor(width, height)).toBe(expected)
    expect(hasOneFrameIn(width, height)).toBe(hasOneFrame)
  })
})

it('a panel let go of goes the way it was flicked, or else to the nearer end', () => {
  expect(settles(0.2, 1)).toBe(true)
  expect(settles(0.8, -1)).toBe(false)
  expect(settles(0.6, 0.1)).toBe(true)
  expect(settles(0.4, -0.1)).toBe(false)
})
