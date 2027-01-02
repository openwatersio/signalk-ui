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
  const reported = new Map(
    ['environment.depth.belowKeel', 'navigation.speedThroughWater', 'navigation.speedOverGround'].map((path) => [
      path,
      { value: 1 as unknown }
    ])
  )
  // One for each kind, from the first of its paths the boat reports, and none for what it doesn't report.
  expect(starterPaths(reported)).toEqual(['navigation.speedOverGround', 'environment.depth.belowKeel'])
  expect(starterPaths(new Map())).toEqual([])
  // One that went quiet gives way to another with a value, and stays when there is none.
  reported.set('navigation.speedOverGround', { value: null })
  reported.set('environment.depth.belowKeel', { value: null })
  expect(starterPaths(reported)).toEqual(['navigation.speedThroughWater', 'environment.depth.belowKeel'])
  expect(defaultPages(buildApps([{ name: 'a' }]), ['environment.depth.belowKeel'])).toEqual([
    {
      spacing: 'tight',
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
      spacing: 'tight',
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
