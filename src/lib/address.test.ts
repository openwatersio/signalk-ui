import { expect, it } from 'vitest'
import { createMemoryRouter } from 'react-router'
import { addressOf, placeAt } from '@/data/vessels'
import { namesIn, stepsIn } from './address'

const routes = [{ path: 'settings/connections/:id' }, { path: 'settings/connections/:id/devices/:device' }]
/** What a page at the address reads, from a router like the app's. */
const read = (address: string) => {
  const { location, matches } = createMemoryRouter(routes, { initialEntries: [address] }).state
  return namesIn(location.pathname, matches.at(-1)!.params)
}
const NAMES = [
  'mast',
  'mast head',
  'mast/head',
  'mast%2Fhead',
  'mast%252Fhead',
  '50%',
  '%',
  'a%20b',
  'é?#&',
  'can0.115'
]

it.each(NAMES)('reads %s back from the address a link gives it', (name) =>
  expect(read(`/settings/connections/${encodeURIComponent(name)}`)).toEqual({ id: name })
)

it.each(NAMES.flatMap((id) => ['devices', 'mast/head', 'mast%2Fhead', id].map((device) => [id, device])))(
  'reads %s and %s back when both are in the address',
  (id, device) =>
    expect(read(`/settings/connections/${encodeURIComponent(id)}/devices/${encodeURIComponent(device)}`)).toEqual({
      id,
      device
    })
)

it('reads a name that is also a word of the address', () => {
  expect(read('/settings/connections/settings')).toEqual({ id: 'settings' })
  expect(read('/settings/connections/devices/devices/connections')).toEqual({ id: 'devices', device: 'connections' })
})

// The router decodes none of an address when one part of it can't be decoded.
it('reads each name by itself where part of the address can’t be decoded', () => {
  expect(read('/settings/connections/50%')).toEqual({ id: '50%' })
  expect(read('/settings/connections/mast%252Fhead/devices/50%')).toEqual({ id: 'mast%2Fhead', device: '50%' })
  expect(read('/settings/connections/50%/devices/mast%252Fhead')).toEqual({ id: '50%', device: 'mast%2Fhead' })
  expect(read('/settings/connections/50%/devices/a%2Fb%20c')).toEqual({ id: '50%', device: 'a/b c' })
})

it('leaves the rest of an address alone', () =>
  expect(namesIn('/data/a%252Fb/c', { '*': 'a%2Fb/c' })).toEqual({ '*': 'a%2Fb/c' }))

/** Where Data is at the address of a path, from a router like the app's. */
const placeOf = (context: string, path: string) => {
  const { location } = createMemoryRouter([{ path: 'data/*' }], { initialEntries: [addressOf(context, path)] }).state
  return placeAt(stepsIn(location.pathname, '/data'))
}

it.each([
  'navigation.speedOverGround',
  'environment.inside.mast/head.temperature',
  'environment.inside.mast%2Fhead.temperature',
  'environment..temperature',
  '.temperature',
  'tanks.50%.level',
  'a b.é?#&'
])('reads the path %s back from its address in Data', (path) => {
  expect(placeOf('vessels.self', path)).toEqual({ isList: false, context: 'vessels.self', path })
  const other = 'vessels.urn:mrn:imo:mmsi:230099999'
  expect(placeOf(other, path)).toEqual({ isList: false, context: other, path })
})

it('takes a slash at the end of an address for no step', () => {
  expect(stepsIn('/data', '/data')).toEqual([])
  expect(stepsIn('/data/', '/data')).toEqual([])
  expect(stepsIn('/data/navigation/', '/data')).toEqual(['navigation'])
  expect(stepsIn('/database/x', '/data')).toEqual([])
})
