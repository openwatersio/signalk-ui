import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/home.json'
import type { Webapp } from '@/server/types'
import { appPath, buildApps, defaultPages, starterPaths } from './model'

describe('buildApps', () => {
  it.each(contract.apps)('$name', ({ webapps, expected }) => {
    expect(buildApps(webapps as Webapp[]).map(({ id, name, icon, open }) => ({ id, name, icon, open }))).toEqual(
      expected
    )
  })

  it('knows the category of an app we wrote about', () => {
    expect(buildApps([{ name: '@signalk/freeboard-sk' }])[0]!.category).toBe(0)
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
