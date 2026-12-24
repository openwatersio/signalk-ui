import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queries } from '@/server/queries'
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

function open(login: object) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(queries.login.queryKey, login as never)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RestartBar />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

it('names what waits, with a button, until Signal K has restarted', () => {
  open({ authenticationRequired: true, status: 'loggedIn', userLevel: 'admin' })
  expect(screen.getByRole('status').textContent).toBe('')
  act(() => needsRestartFor('Network settings'))
  act(() => needsRestartFor('Security'))
  expect(screen.getByText('Network settings and Security')).toBeTruthy()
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
  expect(screen.getByText('Network settings')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})
