import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { queries } from '@/server/queries'
import type { LoginStatus } from '@/server/types'
import { nameOf, readName, useDismissals } from './dismissals'

afterEach(() => vi.unstubAllGlobals())

function open(login: Partial<LoginStatus>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(queries.login.queryKey, login as LoginStatus)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(() => useDismissals(true), { wrapper }).result
}

it('keeps them in this browser with security off, and asks the server for nothing', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const result = open({ authenticationRequired: false })
  expect(result.current.isKnown).toBe(true)
  await act(() => result.current.add(['error tides']))
  await act(() => result.current.add(['error tides', 'change tides']))
  expect(result.current.names).toEqual(['error tides', 'change tides'])
  expect(localStorage.getItem('signalk-ui.dismissed-addons')).toBe('["error tides","change tides"]')
  await act(() => result.current.remove(['error tides']))
  expect(result.current.names).toEqual(['change tides'])
  await act(() => result.current.remove(['change tides']))
  expect(fetch).not.toHaveBeenCalled()
})

it('shows one again when the server couldn’t save that it was dismissed', async () => {
  vi.stubGlobal('fetch', (_: string, { method }: RequestInit) =>
    Promise.resolve(method === 'POST' ? new Response('Full', { status: 500 }) : new Response('{}'))
  )
  const result = open({ authenticationRequired: true, status: 'loggedIn', userLevel: 'admin' })
  await waitFor(() => expect(result.current.isKnown).toBe(true))
  await act(() => expect(result.current.add(['error tides'])).rejects.toThrow('Full'))
  await waitFor(() => expect(result.current.names).toEqual([]))
})

it('shows one again when the server is gone by then too', async () => {
  let isGone = false
  vi.stubGlobal('fetch', () => (isGone ? Promise.reject(new Error('Gone')) : Promise.resolve(new Response('{}'))))
  const result = open({ authenticationRequired: true, status: 'loggedIn', userLevel: 'admin' })
  await waitFor(() => expect(result.current.isKnown).toBe(true))
  isGone = true
  await act(() => expect(result.current.add(['error tides'])).rejects.toThrow())
  await waitFor(() => expect(result.current.names).toEqual([]))
})

it('sends a patch that keeps a name with dots and slashes whole, and that can’t fail when it has gone already', async () => {
  const sent: unknown[] = []
  vi.stubGlobal('fetch', (_: string, { method, body }: RequestInit) => {
    if (method === 'POST') sent.push(JSON.parse(body as string))
    return Promise.resolve(new Response('{}'))
  })
  const name = nameOf('error', '@boat/tide.js')
  expect(readName(name)).toEqual({ problem: 'error', pluginId: '@boat/tide.js' })
  const result = open({ authenticationRequired: true, status: 'loggedIn', userLevel: 'admin' })
  await act(() => result.current.remove([name]))
  const path = '/error @boat~1tide.js'
  expect(sent).toEqual([[expect.objectContaining({ op: 'add', path }), { op: 'remove', path }]])
})
