import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { USES_NPM, queries } from '@/server/queries'
import { entry, store } from '@/test/samples'
import { RestartBar } from './Restart'
import { needsRestartFor, sawUptime, wentAway } from './waiting'

beforeEach(() => {
  vi.stubGlobal('fetch', () => new Promise(() => {}))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
})
afterEach(() => {
  act(() => {
    wentAway()
    sawUptime(0, Date.now() + 1000)
  })
  vi.unstubAllGlobals()
})

const ADMIN = { authenticationRequired: true, status: 'loggedIn', userLevel: 'admin' }

function open(login: object, isStoreKnown = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(queries.login.queryKey, login as never)
  if (isStoreKnown) client.setQueryData(queries.store.queryKey, store())
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RestartBar />
      </MemoryRouter>
    </QueryClientProvider>
  )
  return client
}

it('names what waits, with a button, until Signal K has restarted', () => {
  open(ADMIN)
  expect(screen.getByRole('status').textContent).toBe('')
  act(() => needsRestartFor('Network settings'))
  act(() => needsRestartFor('Security'))
  expect(screen.getAllByText('Network settings and Security')[0]).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Restart' })).toBeTruthy()
  act(() => {
    wentAway()
    sawUptime(0, Date.now() + 1000)
  })
  expect(screen.getByRole('status').textContent).toBe('')
})

it('says to restart it by hand when Signal K would refuse, with security off', () => {
  open({ authenticationRequired: false })
  act(() => needsRestartFor('Network settings'))
  expect(screen.getByText('Restart Signal K yourself to finish')).toBeTruthy()
  expect(screen.getAllByText('Network settings')[0]).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

it('ends a long list in how many more there are', () => {
  open(ADMIN)
  act(() => {
    for (const name of ['A', 'B', 'C', 'D']) needsRestartFor(name)
  })
  expect(screen.getByText('A, B, C, and D')).toBeTruthy()
  act(() => needsRestartFor('E'))
  expect(screen.getByRole('status').textContent).toContain('A, B, C, and 2 more')
})

it('waits for what is being installed, and to know whether anything is', async () => {
  const bar = () => screen.getByRole('status').textContent
  const client = open(ADMIN, false)
  act(() => needsRestartFor('Network settings'))
  expect(bar()).toBe('')
  const says = (...installing: object[]) =>
    act(async () => void client.setQueryData(queries.store.queryKey, store({ installing: installing as never })))
  await says({ ...entry('a'), isRemoving: true })
  expect(bar()).toBe('')
  await says()
  await waitFor(() => expect(bar()).toContain('Network settings'))
  let finish = () => {}
  const asked = client.getMutationCache().build(client, {
    mutationKey: [...USES_NPM, 'install'],
    networkMode: 'always',
    mutationFn: () => new Promise<void>((resolve) => (finish = resolve))
  })
  await act(async () => void asked.execute(undefined))
  await waitFor(() => expect(bar()).toBe(''))
  await act(async () => finish())
  await waitFor(() => expect(bar()).toContain('Network settings'))
})

it('asks for a restart when Signal K has no store to ask', async () => {
  vi.stubGlobal('fetch', async () => new Response('Not found', { status: 404 }))
  open(ADMIN, false)
  act(() => needsRestartFor('Network settings'))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Restart' })).toBeTruthy())
})
