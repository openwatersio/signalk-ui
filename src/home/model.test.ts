import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/home.json'
import type { Webapp } from '@/server/types'
import { appPath, buildApps } from './model'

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

it('keeps a scoped package name in one part of the address', () => {
  expect(appPath('@mxtommy/kip')).toBe('/apps/%40mxtommy%2Fkip')
})
