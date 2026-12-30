import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queries } from '@/server/queries'
import { readNotification } from './model'
import { Answers } from './parts'

const collision = (acknowledged: boolean) =>
  readNotification('notifications.navigation.collision', {
    state: 'alarm',
    message: 'Collision danger',
    method: [],
    id: 'cc20b016',
    status: { acknowledged, canSilence: true, canAcknowledge: true, canClear: true }
  })!

const asked = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', (url: string, { method }: RequestInit) => {
    asked(method, url)
    return new Promise(() => {})
  })
})
afterEach(() => {
  cleanup()
  asked.mockClear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function show(login: object) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(queries.login.queryKey, login as never)
  const answers = (acknowledged: boolean) => (
    <QueryClientProvider client={client}>
      <Answers notification={collision(acknowledged)} />
    </QueryClientProvider>
  )
  const { rerender } = render(answers(false))
  expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  rerender(answers(true))
}

it('takes no press of Clear in the second after it takes the place of Acknowledge', async () => {
  show({ authenticationRequired: false })
  const clear = screen.getByRole('button', { name: 'Clear' })
  fireEvent.click(clear)
  await act(() => vi.advanceTimersByTimeAsync(900))
  fireEvent.click(clear)
  await act(() => vi.advanceTimersByTimeAsync(50))
  expect(asked).not.toHaveBeenCalled()

  await act(() => vi.advanceTimersByTimeAsync(100))
  fireEvent.click(clear)
  await act(() => vi.advanceTimersByTimeAsync(1))
  expect(asked.mock.calls).toEqual([['DELETE', '/signalk/v2/api/notifications/cc20b016']])
})

it('offers no Clear to someone who can only look', () => {
  show({ status: 'loggedIn', authenticationRequired: true, username: 'watch', userLevel: 'readonly' })
  expect(screen.queryByRole('button')).toBeNull()
})
