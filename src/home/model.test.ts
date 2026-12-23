import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/home.json'
import type { Webapp } from '@/server/types'
import { appPath, buildApps, defaultPages } from './model'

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
