import { describe, expect, it } from 'vitest'
import { appPath, buildApps, defaultPages, starterPaths } from './model'

describe('buildApps', () => {
  it('uses the name we wrote, then the app’s own, then one made from the package name', () => {
    const apps = buildApps([
      { name: 'a-app', signalk: { displayName: 'Signal K Barograph' } },
      { name: '@someone/signalk-b-thing-plugin' },
      { name: '@signalk/freeboard-sk', signalk: { displayName: 'Something else' } }
    ])
    expect(apps).toMatchObject([
      { id: '@someone/signalk-b-thing-plugin', name: 'B thing' },
      { id: 'a-app', name: 'Barograph' },
      { id: '@signalk/freeboard-sk', name: 'Freeboard-SK', category: 0 }
    ])
  })

  it('finds the icon inside the app’s own files', () => {
    const [app] = buildApps([{ name: '@mxtommy/kip', signalk: { appIcon: './assets/icon.png' } }])
    expect(app!.icon).toBe('/@mxtommy/kip/assets/icon.png')
    expect(buildApps([{ name: 'plain' }])[0]!.icon).toBeUndefined()
  })

  it('opens an app at its own page, or in the stock UI when it was made to live there', () => {
    const [own, embedded] = buildApps([
      { name: 'a-own', keywords: ['signalk-webapp', 'signalk-embeddable-webapp'] },
      { name: '@b/embedded-app', keywords: ['signalk-embeddable-webapp'] }
    ])
    expect(own!.open).toBe('/a-own/')
    expect(embedded!.open).toBe('/admin/#/e/_b_embedded_app')
  })

  it('leaves out this UI and the stock admin UI', () => {
    expect(buildApps([{ name: 'signalk-ui' }, { name: '@signalk/server-admin-ui' }, { name: 'other' }])).toHaveLength(1)
  })

  it('sorts by name, whatever the capitals', () => {
    const names = buildApps([
      { name: 'x', signalk: { displayName: 'zulu' } },
      { name: 'y', signalk: { displayName: 'Alpha' } },
      { name: 'z', signalk: { displayName: 'mike' } }
    ]).map((app) => app.name)
    expect(names).toEqual(['Alpha', 'mike', 'zulu'])
  })
})

it('starts with a widget for each of a few things the boat reports, then every app', () => {
  const reported = ['environment.depth.belowKeel', 'navigation.speedThroughWater', 'navigation.speedOverGround']
  // One for each kind, from the first of its paths the boat reports, and none for what it doesn't report.
  expect(starterPaths(reported)).toEqual(['navigation.speedOverGround', 'environment.depth.belowKeel'])
  expect(starterPaths([])).toEqual([])
  expect(defaultPages(buildApps([{ name: 'a' }]), ['environment.depth.belowKeel'])).toEqual([
    {
      items: [
        {
          type: 'widget',
          id: 'start:environment.depth.belowKeel',
          widget: 'number',
          paths: { value: { path: 'environment.depth.belowKeel' } }
        },
        { type: 'app', id: 'a' }
      ]
    }
  ])
})

it('starts with every app on one page', () => {
  expect(defaultPages(buildApps([{ name: 'b' }, { name: 'a' }]))).toEqual([
    {
      items: [
        { type: 'app', id: 'a' },
        { type: 'app', id: 'b' }
      ]
    }
  ])
})

it('keeps a scoped package name in one part of the address', () => {
  expect(appPath('@mxtommy/kip')).toBe('/apps/%40mxtommy%2Fkip')
})
