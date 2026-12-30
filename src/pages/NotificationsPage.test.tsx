import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FailingPlugins } from '@/plugins/FailingPlugins'
import { readNotification } from '@/notifications/model'
import { connection } from '@/server/connection'
import { queries } from '@/server/queries'
import { plugin, store } from '@/test/samples'
import { NotificationsPage } from './NotificationsPage'

const ALL_WELL = 'Nothing needs your attention'
const ERROR = [{ id: 'tides', statusType: 'plugin', type: 'error', message: 'No connection' }]
const FINE = [{ id: 'tides', statusType: 'plugin', type: 'status', message: 'Running' }]

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', () => new Promise(() => {}))
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  connection.state = 'open'
  connection.isUpToDate = true
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  connection.state = 'connecting'
  connection.isUpToDate = false
})

const HISTORY = { ids: [], configuredAvailable: true }

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(queries.login.queryKey, { authenticationRequired: false } as never)
  const has = async ({ queryKey }: { queryKey: readonly unknown[] }, data: unknown) => {
    client.setQueryData(queryKey, data)
    await pass(1)
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FailingPlugins>
          <NotificationsPage />
        </FailingPlugins>
      </MemoryRouter>
    </QueryClientProvider>
  )
  return has
}

async function openWith(statuses: unknown) {
  const has = open()
  await has(queries.plugins, [plugin('tides', { name: 'Tides' })])
  await has(queries.webapps, [])
  await has(queries.store, store({ storeAvailable: true }))
  await has(queries.version, '2.38.2')
  await has(queries.history, HISTORY)
  await has(queries.statuses, statuses)
  return has
}

it('says all is well only once everything has been heard from', async () => {
  const has = open()
  const steps: [Parameters<typeof has>[0], unknown][] = [
    [queries.plugins, [plugin('tides')]],
    [queries.webapps, []],
    [queries.store, store({ storeAvailable: true })],
    [queries.version, '2.38.2'],
    [queries.history, HISTORY],
    [queries.statuses, FINE]
  ]
  for (const [query, data] of steps) {
    expect(screen.queryByText(ALL_WELL)).toBeNull()
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy()
    await has(query, data)
  }
  expect(screen.getByText(ALL_WELL)).toBeTruthy()
})

it.each([
  ['says so when the store can’t be read', 500, 'Couldn’t check the plugins'],
  ['needs nothing from a store that is turned off', 404, ALL_WELL]
])('%s', async (_, status, expected) => {
  vi.stubGlobal('fetch', (url: string) =>
    url.includes('appstore/available') ? Promise.resolve(new Response('', { status })) : new Promise(() => {})
  )
  const has = open()
  await has(queries.plugins, [plugin('tides')])
  await has(queries.webapps, [])
  await has(queries.version, '2.38.2')
  await has(queries.history, HISTORY)
  await has(queries.statuses, FINE)
  expect(screen.getByText(expected)).toBeTruthy()
})

it('doesn’t wait for a server too old to say which plugins keep history', async () => {
  const has = open()
  await has(queries.plugins, [plugin('tides')])
  await has(queries.webapps, [])
  await has(queries.store, store({ storeAvailable: true }))
  await has(queries.statuses, FINE)
  await has(queries.version, '2.30.0')
  expect(screen.getByText(ALL_WELL)).toBeTruthy()
})

it('waits for what the boat has', async () => {
  connection.isUpToDate = false
  await openWith(FINE)
  expect(screen.queryByText(ALL_WELL)).toBeNull()
})

it('says which plugin it is checking until its error has lasted long enough to list', async () => {
  await openWith(ERROR)
  expect(screen.getByText('Checking Tides')).toBeTruthy()
  expect(screen.queryByText(ALL_WELL)).toBeNull()
  await pass(65_000)
  expect(screen.getByText('Tides has a problem')).toBeTruthy()
  expect(screen.queryByText('Checking Tides')).toBeNull()
})

it('says all is well when an error passes', async () => {
  const has = await openWith(ERROR)
  await has(queries.statuses, FINE)
  expect(screen.getByText('Checking Tides')).toBeTruthy()
  await pass(65_000)
  expect(screen.getByText(ALL_WELL)).toBeTruthy()
})

it('lists every kind together, each with its icon and without headings', async () => {
  const value = { state: 'warn', message: 'House battery is at 20%', method: [] }
  connection.notifications = [readNotification('notifications.electrical.batteries.house', value)!]
  const rows = () =>
    within(screen.getByRole('list'))
      .getAllByRole('listitem')
      .map((row) => [
        row.querySelector('.font-medium')?.textContent,
        [...row.querySelector('svg')!.classList].find((name) => name.startsWith('lucide-'))
      ])
  const battery = ['House battery is at 20%', 'lucide-triangle-exclamation-point']
  const update = ['Signal K has an update', 'lucide-circle-arrow-up']
  try {
    const has = await openWith(ERROR)
    await has(queries.store, store({ storeAvailable: true, serverUpdate: '99.0.0' }))
    await pass(65_000)
    expect(rows()).toEqual([battery, ['Tides has a problem', 'lucide-puzzle'], update])

    // With security on, what an admin dismissed isn't known here, so the plugin isn't listed.
    await has(queries.accessRequests, [{ requestId: '1', accessIdentifier: 'galley' }])
    await has(queries.login, { status: 'loggedIn', authenticationRequired: true, username: 'a', userLevel: 'admin' })
    expect(rows()).toEqual([battery, ['galley wants access', 'lucide-monitor-smartphone'], update])
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Notifications'])
  } finally {
    connection.notifications = []
  }
})
