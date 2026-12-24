import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FailingAddons } from '@/addons/FailingAddons'
import { connection } from '@/server/connection'
import { queries } from '@/server/queries'
import { useAnnouncements } from './housekeeping'

const DISMISSED = 'signalk-ui.dismissed-addons'

beforeEach(() => vi.stubGlobal('fetch', () => new Promise(() => {})))
afterEach(() => {
  vi.unstubAllGlobals()
  connection.state = 'connecting'
  localStorage.clear()
  dispatchEvent(new StorageEvent('storage', { key: DISMISSED }))
})

const PLUGIN = { id: 'tides', packageName: 'tides', name: 'Tides', version: '1.0.0', type: 'wasm', state: 'disabled' }
const STORE = { available: [], installed: [], updates: [], installing: [] as object[], storeAvailable: true }

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  const has = ({ queryKey }: { queryKey: readonly unknown[] }, data: unknown) =>
    act(async () => {
      client.setQueryData(queryKey, data)
      // Queries tell their readers a moment later.
      await new Promise((resolve) => setTimeout(resolve))
    })
  client.setQueryData(queries.login.queryKey, { authenticationRequired: false } as never)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FailingAddons>{children}</FailingAddons>
      </MemoryRouter>
    </QueryClientProvider>
  )
  return { has, result: renderHook(() => useAnnouncements(), { wrapper }).result }
}

it('knows nothing of add-ons until what is installed has loaded, whichever comes first', async () => {
  const { has, result } = open()
  await has(queries.store, STORE)
  expect(result.current).toMatchObject({ installs: undefined, failing: undefined, updates: undefined })
  await has(queries.webapps, [])
  await has(queries.plugins, [PLUGIN])
  expect(result.current.failing).toMatchObject([{ key: 'cantRun tides', title: 'Tides can’t run' }])
  expect(result.current).toMatchObject({ installs: [], updates: [] })
})

it('knows which add-ons can’t run without the store', async () => {
  const { has, result } = open()
  await has(queries.webapps, [])
  await has(queries.plugins, [PLUGIN])
  expect(result.current.failing).toHaveLength(1)
  expect(result.current.installs).toBeUndefined()
})

it('leads from a failed update of Signal K to where it is updated', async () => {
  const { has, result } = open()
  await has(queries.webapps, [])
  await has(queries.plugins, [])
  await has(queries.store, {
    ...STORE,
    installing: [{ name: 'signalk-server', version: '9.0.0', installFailed: true }]
  })
  expect(result.current.installs).toMatchObject([
    { title: 'Couldn’t update Signal K', to: '/settings?setting=version' }
  ])
})

it('keeps a failed update dismissed while the store loads', async () => {
  localStorage.setItem(DISMISSED, '["change tides"]')
  dispatchEvent(new StorageEvent('storage', { key: DISMISSED }))
  connection.state = 'open'
  const { has, result } = open()
  await has(queries.webapps, [])
  await has(queries.plugins, [{ ...PLUGIN, state: 'enabled' }])
  await has(queries.store, { ...STORE, installing: [{ name: 'tides', version: '2.0.0', installFailed: true }] })
  expect(result.current.installs).toEqual([])
  await has(queries.store, { ...STORE, installing: [{ name: 'tides', version: '2.0.0', isInstalling: true }] })
  await has(queries.store, { ...STORE, installing: [{ name: 'tides', version: '2.0.0', installFailed: true }] })
  expect(result.current.installs).toHaveLength(1)
})

it('says which pages already show a failed update and the restart after one', async () => {
  const { has, result } = open()
  await has(queries.webapps, [])
  await has(queries.plugins, [{ ...PLUGIN, state: 'enabled' }])
  const now = (state: object) =>
    has(queries.store, { ...STORE, installing: [{ name: 'tides', version: '2.0.0', ...state }] })
  await now({ installFailed: true })
  expect(result.current.installs).toMatchObject([{ to: '/addons/tides', alsoOn: ['/addons/updates'] }])
  await now({})
  expect(result.current.restart).toMatchObject([{ to: '/notifications', alsoOn: ['/addons/tides', '/addons/updates'] }])
})

it('doesn’t count on Updates to show an install that failed or finished', async () => {
  const { has, result } = open()
  await has(queries.webapps, [])
  await has(queries.plugins, [])
  const now = (state: object) =>
    has(queries.store, { ...STORE, installing: [{ name: 'tides', version: '2.0.0', ...state }] })
  await now({ installFailed: true })
  expect(result.current.installs).toMatchObject([{ alsoOn: [] }])
  // Signal K can't restart itself with security off, so Updates has no button for it.
  await now({})
  expect(result.current.restart).toMatchObject([{ alsoOn: ['/addons/tides'] }])
})
