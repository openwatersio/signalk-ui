// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { askedBy, dashboardAt, dashboardLink, dashboardPlaces, isDashboard, ownLink } from './dashboards'

const PAGES = [
  { items: [] },
  { id: 'sail', name: 'Sailing', icon: 'wind', items: [] },
  { id: 'a b&c', items: [] },
  { name: 'Tanks', items: [] }
]

/** The addresses of dashboards with these names. */
const addresses = (...names: (string | undefined)[]) =>
  dashboardPlaces(names.map((name, index) => ({ id: `id${index}`, name, items: [] }))).map(({ address }) => address)

/** The id of the dashboard an address leads to, among those saved like this. */
const at = (pages: Parameters<typeof dashboardPlaces>[0], address: string, state: unknown = null) => {
  const { pathname, search } = new URL(address, 'http://boat')
  const places = dashboardPlaces(pages)
  return places[dashboardAt(places, askedBy({ pathname, search, state }))]?.id
}

it('gives each dashboard a place in the menu with an address of its own', () => {
  const places = dashboardPlaces(PAGES)
  expect(places).toEqual([
    { id: 'home', name: 'Home', address: 'home' },
    { id: 'sail', name: 'Sailing', icon: 'wind', address: 'sailing' },
    { id: 'a b&c', name: 'Dashboard 3', address: 'a-b-c' },
    { id: 'page-4', name: 'Tanks', address: 'tanks' }
  ])
  expect(places.map((_, index) => dashboardLink(places, index).to)).toEqual([
    '/',
    '/dashboard/sailing',
    '/dashboard/a-b-c',
    '/dashboard/tanks'
  ])
  // The first has one of its own too.
  expect(ownLink(places[0]!).to).toBe('/dashboard/home')
})

it.each([
  ['Sailing', 'sailing'],
  ['  At the Helm  ', 'at-the-helm'],
  ['Météo & Vagues', 'meteo-vagues'],
  ['Me\u0301te\u0301o', 'meteo'],
  ['Skipper’s view', 'skippers-view'],
  ["Skipper's view", 'skippers-view'],
  ['a/b?c#d%2Fe', 'a-b-c-d-2fe'],
  ['../..', 'id0'],
  ['Під вітрилами', 'під-вітрилами'],
  ['й', 'й'],
  ['ガソリン', 'ガソリン'],
  ['हिन्दी', 'हिन्दी'],
  ['⛵', 'id0'],
  ['⛵ Sailing', 'sailing'],
  ['⚓\ufe0f', 'id0'],
  ['⚓\ufe0f Anchor', 'anchor'],
  ['1\ufe0f\u20e3', '1'],
  ['\ud800', 'id0'],
  [undefined, 'home']
])('calls a dashboard named %j %j', (name, address) => {
  expect(addresses(name)).toEqual([address])
})

it('tells dashboards of the same name apart by their ids, so moving one keeps its address', () => {
  expect(addresses('Sailing', 'sailing!', 'Tanks')).toEqual(['sailing-id0', 'sailing-id1', 'tanks'])
  // What a dashboard goes by without a name counts too.
  expect(addresses(undefined, 'Home')).toEqual(['home-id0', 'home-id1'])
})

it('gives every dashboard an address no other has, whatever their order', () => {
  const pages = [
    { id: 'home', name: 'Sailing', items: [] },
    { id: 'b', name: 'Sailing', items: [] },
    { id: 'c', name: 'Sailing home', items: [] },
    { id: '..', name: '⛵', items: [] },
    { id: '\ud800', name: '⛵', items: [] }
  ]
  for (const saved of [pages, pages.toReversed()])
    for (const place of dashboardPlaces(saved)) expect(at(saved, ownLink(place).to)).toBe(place.id)
  const byId = (saved: typeof pages) =>
    Object.fromEntries(dashboardPlaces(saved.slice(0, 3)).map(({ id, address }) => [id, address]))
  expect(byId([pages[2]!, pages[1]!, pages[0]!])).toEqual(byId(pages))
})

it('knows one without a name by its id, since its place can change with what the boat reports', () => {
  const [home, more, tanks] = [{ items: [] }, { id: 'electrical-2', items: [] }, { name: 'Tanks', items: [] }]
  for (const pages of [
    [home, more, tanks],
    [home, tanks, more]
  ])
    expect(dashboardPlaces(pages).find(({ id }) => id === 'electrical-2')?.address).toBe('electrical-2')
  expect(at([home, more], '/dashboard/dashboard-2')).toBe('electrical-2')
})

it('keeps the rest of the address', () => {
  const places = dashboardPlaces(PAGES)
  const params = new URLSearchParams('sky=storm&page=sail')
  expect(dashboardLink(places, 1, params).to).toBe('/dashboard/sailing?sky=storm')
  expect(dashboardLink(places, 0, params).to).toBe('/?sky=storm')
})

describe('which dashboard an address is for', () => {
  it.each([
    ['/', 'home'],
    ['/?sky=storm', 'home'],
    ['/dashboard/home', 'home'],
    ['/dashboard/sailing', 'sail'],
    ['/dashboard/sailing/', 'sail'],
    ['/dashboard/sailing//', 'sail'],
    ['/dashboard/Sailing?sky=storm', 'sail'],
    ['/dashboard/sail', 'sail'],
    ['/dashboard/a%20b%26c', 'a b&c'],
    ['/dashboard/page-4', 'page-4'],
    ['/dashboard/gone', undefined],
    ['/dashboard/%E0%A4%A', undefined],
    ['/?page=sail', 'sail'],
    ['/?page=a+b%26c', 'a b&c'],
    ['/?page=page-4', 'page-4'],
    // Releases never had a name there.
    ['/?page=sailing', undefined]
  ])('%s', (address, id) => {
    expect(at(PAGES, address)).toBe(id)
  })

  it('goes by a name before an id, except in ?page=', () => {
    const pages = [
      { id: 'home', items: [] },
      { id: 'underway', name: 'Motoring', items: [] },
      { id: 'b', name: 'Underway', items: [] }
    ]
    expect(at(pages, '/dashboard/underway')).toBe('b')
    expect(at(pages, '/?page=underway')).toBe('underway')
  })

  it('opens the first of those with a name, and each by its own address', () => {
    const pages = [
      { id: 'a', name: 'Sailing', items: [] },
      { id: 'b', name: 'Sailing', items: [] }
    ]
    expect(at(pages, '/dashboard/sailing')).toBe('a')
    expect(at(pages, '/dashboard/sailing-b')).toBe('b')
  })

  it('stays the one it was in the history when that is renamed', () => {
    const renamed = [
      { id: 'home', name: 'Sailing', items: [] },
      { id: 'sail', name: 'Racing', items: [] }
    ]
    expect(at(renamed, '/dashboard/sailing', { dashboard: 'sail' })).toBe('sail')
    expect(at(renamed, '/dashboard/sailing', { dashboard: 'gone' })).toBe('home')
    expect(at(renamed, '/dashboard/sailing', { saved: true })).toBe('home')
  })
})

it('knows which addresses are a dashboard’s', () => {
  expect(['/', '/dashboard/sailing', '/dashboard/a%2Fb/'].map(isDashboard)).toEqual([true, true, true])
  expect(['/data', '/dashboard', '/dashboard/a/b', '/apps/kip'].map(isDashboard)).toEqual([false, false, false, false])
})
