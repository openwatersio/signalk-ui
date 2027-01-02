import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queries } from '@/server/queries'
import { plugin, store } from '@/test/samples'
import { HistoryPage } from './HistoryPage'

beforeEach(() => {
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
})
afterEach(() => vi.unstubAllGlobals())

function open(ids: string[], plugins: unknown, configuredAvailable = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(queries.version.queryKey, '2.38.2')
  client.setQueryData(queries.webapps.queryKey, [])
  client.setQueryData(queries.store.queryKey, store({ storeAvailable: true }))
  if (plugins) client.setQueryData(queries.plugins.queryKey, plugins as never)
  client.setQueryData(queries.history.queryKey, {
    ids,
    defaultId: ids[0],
    configuredId: 'influx',
    configuredAvailable
  } as never)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    </QueryClientProvider>
  )
}
const influx = (enabled: boolean) => [
  plugin('@signalk/influx', { id: 'influx', name: 'InfluxDB', data: { enabled, configuration: {} } })
]
const page = () => screen.queryByRole('link', { name: 'InfluxDB' })?.getAttribute('href')
const PAGE = '/plugins/%40signalk%2Finflux'

it('says to enable the chosen plugin only when it is disabled', () => {
  open([], influx(false))
  expect(screen.getByText('InfluxDB isn’t running')).toBeTruthy()
  expect(screen.getByText(/^Enable it to get history back/)).toBeTruthy()
  expect(page()).toBe(PAGE)
})

it('leads to the page of one that is enabled and keeps nothing', () => {
  open([], influx(true))
  expect(screen.getByText('InfluxDB isn’t keeping history')).toBeTruthy()
  expect(screen.queryByText(/enable/i)).toBeNull()
  expect(page()).toBe(PAGE)
})

it('does the same while another stands in for it', () => {
  open(['parquet'], influx(true))
  expect(screen.getByText(/isn’t keeping history, so parquet is in use for now\./)).toBeTruthy()
  expect(screen.queryByText(/enable/i)).toBeNull()
  expect(page()).toBe(PAGE)
})

it('says when a disabled one takes over again', () => {
  open(['parquet'], influx(false))
  expect(screen.getByText(/InfluxDB takes over when it’s enabled/)).toBeTruthy()
})

it('gives no advice until it knows whether the plugin is enabled', () => {
  open([], undefined)
  expect(screen.getByText('influx isn’t keeping history')).toBeTruthy()
  expect(screen.queryByText(/enable/i)).toBeNull()
})

it('doesn’t say to enable one that needs its settings first', () => {
  const schema = { type: 'object', properties: { url: { type: 'string' } } }
  open([], [plugin('@signalk/influx', { id: 'influx', name: 'InfluxDB', schema, data: {} } as never)])
  expect(screen.queryByText(/enable/i)).toBeNull()
  expect(page()).toBe(PAGE)
})

it('waits for one that is starting', () => {
  open([], influx(true), true)
  expect(screen.queryByText(/keeping history/)).toBeNull()
  expect(screen.queryByRole('link', { name: 'Find a plugin' })).toBeNull()
})
