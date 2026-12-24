import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { connection, useBoatNotifications } from '@/server/connection'
import { LIMITS, readNotification, titleOf } from './model'

const DEPTH = 'environment.depth.belowTransducer'
const raise = (path: string, message?: string, source = 'a') =>
  readNotification(`notifications.${path}`, { state: 'warn', message }, undefined, source)!

afterEach(() => {
  connection.notifications = []
  vi.unstubAllGlobals()
})

const wrapped = (client = new QueryClient()) => ({
  wrapper: ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
})

it('takes no name that isn’t words', async () => {
  for (const displayName of [{ en: 'Depth' }, ' ', null, 7]) {
    const fetched = vi.fn(() => Promise.resolve(Response.json({ displayName })))
    vi.stubGlobal('fetch', fetched)
    connection.notifications = [raise(DEPTH)]
    const client = new QueryClient()
    const { result, unmount } = renderHook(useBoatNotifications, wrapped(client))
    await waitFor(() => expect(client.getQueryData(['valueMeta', DEPTH])).toEqual({ displayName }))
    expect(result.current.map(titleOf)).toEqual(['Depth below transducer'])
    unmount()
  }
})

it('names a value as someone named it, where the message doesn’t', async () => {
  const asked: string[] = []
  vi.stubGlobal('fetch', (path: string) => {
    asked.push(path)
    return Promise.resolve(
      path.includes('belowTransducer')
        ? Response.json({ displayName: 'Keel depth', units: 'm', zones: [{ upper: 2, state: 'warn' }] })
        : new Response('null', { status: 404 })
    )
  })
  connection.notifications = [
    raise(DEPTH),
    raise(DEPTH, 'Keel depth at or below 2', LIMITS),
    raise(DEPTH, 'Keel depth at or below 2'),
    raise(DEPTH, 'Shallow water'),
    raise('navigation.anchor'),
    raise('mob')
  ]
  const { result, rerender } = renderHook(useBoatNotifications, wrapped())
  await waitFor(() =>
    expect(result.current.map(titleOf)).toEqual([
      'Keel depth',
      'Keel depth at or below 2 m',
      'Keel depth at or below 2',
      'Shallow water',
      'Anchor',
      'Man overboard'
    ])
  )
  const before = result.current
  rerender()
  expect(result.current).toBe(before)
  // Only for what needs it, and once for each value.
  expect(asked).toEqual([
    '/signalk/v1/api/vessels/self/environment/depth/belowTransducer/meta?displayUnitsOverride=true',
    '/signalk/v1/api/vessels/self/navigation/anchor/meta?displayUnitsOverride=true'
  ])
})
