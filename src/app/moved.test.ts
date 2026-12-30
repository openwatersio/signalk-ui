import { expect, it } from 'vitest'
import { movedTo } from './moved'

const from = (address: string) => {
  const { pathname, search, hash } = new URL(address, 'http://boat')
  const to = movedTo({ pathname, search, hash })
  return to && to.pathname + to.search + to.hash
}

it.each([
  ['/addons', '/plugins'],
  ['/addons/', '/plugins/'],
  ['/Addons/updates', '/plugins/updates'],
  ['/addons?q=wind&show=off', '/plugins?q=wind&show=off'],
  ['/addons/add/category/2?q=a%20b', '/plugins/add/category/2?q=a%20b'],
  ['/addons/%40signalk%2Fudp-nmea-plugin/log', '/plugins/%40signalk%2Fudp-nmea-plugin/log'],
  ['/addons/addons', '/plugins/addons'],
  ['/preferences', '/settings'],
  ['/preferences?from=settings', '/settings'],
  ['/settings?setting=version', '/settings/server?setting=version'],
  ['/settings/?setting=version', '/settings/server?setting=version'],
  ['/settings/server?setting=restart', '/settings?q=restart'],
  ['/settings/features?setting=addons_wasm', '/settings/features?setting=plugins_wasm'],
  ['/settings/features?a=1&setting=addons_plugins', '/settings/features?a=1&setting=plugins_plugins']
])('finds what was at %s', (old, now) => expect(from(old)).toBe(now))

it.each([
  '/',
  '/plugins',
  '/settings',
  '/settings?q=version',
  '/settings/server?setting=version',
  '/settings?setting=units',
  '/plugins/addons',
  '/addonsets',
  '/apps/addons',
  '/settings/features?setting=plugins_wasm',
  '/settings/features?setting=tools_playground',
  '/data?setting=addons_wasm'
])('leaves %s alone', (address) => expect(from(address)).toBeUndefined())
