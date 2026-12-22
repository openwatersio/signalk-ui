import { expect, it } from 'vitest'
import type { ServerSettings } from '@/server/types'
import { createSettingsSearch, settingsGroups } from './pages'

const server = { options: {}, interfaces: { rest: true, 'my-part': true } } as unknown as ServerSettings
const situation = { isSecure: true, waiting: 0, canChooseHistory: true, security: {}, server }
const find = (query: string, more: Partial<typeof situation> = {}) =>
  createSettingsSearch(settingsGroups({ ...situation, ...more }))(query).map((f) => f.to)

it('finds one setting, and where it is', () => {
  const [port] = createSettingsSearch(settingsGroups(situation))('port')
  expect(port).toMatchObject({ title: 'Port', line: 'Server · Network', to: '/settings/server?setting=network_port' })
})

it.each([
  ['mmsi', '/settings/boat?setting=mmsi'],
  ['catamaran', '/settings/boat?setting=hullType'],
  ['server https', '/settings/server?setting=network_ssl'],
  ['https port', '/settings/server?setting=network_sslport'],
  ['cors', '/settings/security?setting=allowedCorsOrigins'],
  ['my-part', '/settings/server?setting=interfaces_my-part'],
  ['nmea 2000', '/settings/connections'],
  ['restore', '/settings/server/backups'],
  ['conections', '/settings/connections'],
  ['units', '/preferences?from=settings'],
  ['background', '/preferences?from=settings']
])('finds %s', (query, to) => expect(find(query)).toContain(to))

it('finds a page by its name without everything on it', () => {
  expect(find('server')[0]).toBe('/settings/server')
  expect(find('server')).not.toContain('/settings/server?setting=network_port')
})

it('leaves out settings that can’t be changed', () => {
  expect(find('websites', { isSecure: false })).toEqual([])
  expect(find('websites', { security: { immutableConfig: true } as object })).toEqual([])
  expect(find('https port', { server: { ...server, runFromSystemd: true } as ServerSettings })).not.toContain(
    '/settings/server?setting=network_sslport'
  )
})

it('gives every setting an address of its own', () => {
  const all = find('')
  expect(new Set(all).size).toBe(all.length)
})
