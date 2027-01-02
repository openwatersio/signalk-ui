import type { ReactNode } from 'react'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  createQueryClient,
  useAddUser,
  useCreateFirstAdmin,
  useDisableSecurity,
  useEnableSecurity,
  useRequestAccount,
  useSaveConnection,
  useSaveToken,
  useSignIn,
  useUpdateUser
} from './queries'

const SECRET = 'hunter2'
const CODE = 'K7PQ'
const SESSION = 'eyJhbGci'
const remote = { host: 'other.local', port: 3000, useTLS: false }
const connection = {
  id: 'other',
  enabled: true,
  type: 'SignalK',
  options: { type: 'ws', host: 'other.local', port: 3000, token: SECRET }
}
const firstAdmin = { userId: 'skipper', password: SECRET, setupCode: CODE }

type Change = { mutateAsync: (input: never) => Promise<unknown> }
const changes: [string, () => Change, object][] = [
  ['signing in', useSignIn, { username: 'skipper', password: SECRET, rememberMe: true }],
  ['asking for an account', useRequestAccount, { userId: 'skipper', password: SECRET }],
  ['adding a user', useAddUser, { userId: 'skipper', type: 'admin', password: SECRET }],
  ['changing a password', useUpdateUser, { userId: 'skipper', type: 'admin', password: SECRET }],
  ['enabling security', useEnableSecurity, firstAdmin],
  ['making the first admin', useCreateFirstAdmin, firstAdmin],
  ['disabling security', useDisableSecurity, { username: 'skipper', password: SECRET }],
  ['saving a connection', useSaveConnection, connection],
  ['saving a token', useSaveToken, { id: 'other', remote, token: SECRET }]
]

afterEach(() => vi.unstubAllGlobals())

/** What Signal K says when it did what it was sent. */
const DONE: Record<string, string> = {
  'POST /skServer/security/users/skipper': 'User added',
  'PUT /skServer/security/users/skipper': 'User updated',
  'POST /skServer/enableSecurity': 'Security enabled',
  'POST /skServer/disableSecurity': 'Security disabled, please restart the server',
  'POST /skServer/providers': 'Connection added',
  'PUT /skServer/providers/other': 'Connection updated'
}

/** Answers as Signal K does, and refuses what is sent to a path that starts with `refuses`. */
function signalK(refuses?: string) {
  const sent: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, { method, body }: RequestInit = {}) => {
      if (body) sent.push(String(body))
      if (body && refuses && path.startsWith(refuses)) return new Response('Refused', { status: 403 })
      if (path === '/signalk/v1/auth/login') return Response.json({ timeToLive: 3600, token: SESSION })
      if (path === '/skServer/loginStatus') return Response.json({ authenticationRequired: true, noUsers: true })
      if (path === '/signalk/v1/access/requests') return Response.json({ state: 'PENDING', requestId: '1' })
      if (path === '/skServer/security/users') return Response.json([{ userId: 'admin', type: 'admin' }])
      if (path === '/skServer/providers' && !body) return Response.json([connection])
      return body ? new Response(DONE[`${method} ${path}`]) : Response.json({})
    })
  )
  return sent
}

function open(use: () => Change) {
  const client = createQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => use() as ReturnType<typeof useSignIn>, { wrapper })
  const change = async (input: object) => {
    await act(() => (result.current.mutateAsync as (input: object) => Promise<unknown>)(input))
  }
  return { client, result, change }
}

function expectNothingKept(client: QueryClient) {
  const all = client.getMutationCache().getAll()
  expect(all.length).toBeGreaterThan(0)
  // An error's message isn't among what JSON shows of it.
  const kept = JSON.stringify(all.map(({ state }) => [state, state.error?.message, state.failureReason?.message]))
  for (const secret of [SECRET, CODE, SESSION]) expect(kept).not.toContain(secret)
}

it.each(changes)('keeps nothing secret with the change when %s, and says how it went', async (_what, use, input) => {
  const sent = signalK()
  const { client, result, change } = open(use)
  await change(input)
  expect(sent.join()).toContain(SECRET)
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expectNothingKept(client)

  signalK('/')
  await change(input).catch(() => {})
  await waitFor(() => expect(result.current.error?.message).toBe('Refused'))
  expectNothingKept(client)
})

it('keeps nothing secret when signing in fails after the first admin is made', async () => {
  const sent = signalK('/signalk/v1/auth/login')
  const { client, result, change } = open(useCreateFirstAdmin)
  await change(firstAdmin).catch(() => {})
  await waitFor(() => expect(result.current.error?.message).toBe('Refused'))
  expect(sent).toHaveLength(2)
  expectNothingKept(client)
})
