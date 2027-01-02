import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { toast } from 'sonner'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { connection } from '@/server/connection'
import { queries } from '@/server/queries'
import { readNotification } from './model'
import { Answers } from './parts'

const API = '/signalk/v2/api/notifications'
const AT = '2026-12-30T10:00:00.000Z'
const LATER = '2026-12-30T10:05:00.000Z'
/** One that waits for someone has no time, unless it was acknowledged before it got worse: the server keeps that. */
const raised = (id: string, acknowledged: boolean, acknowledgedAt = acknowledged ? AT : undefined) =>
  readNotification(`notifications.${id}`, {
    state: 'alarm',
    message: 'Collision danger',
    method: [],
    id,
    status: {
      acknowledged,
      acknowledgedAt,
      canSilence: true,
      canAcknowledge: true,
      canClear: true
    }
  })!

const asked = vi.fn()
/** What the server says of a notification when asked, which the page may not have heard yet. */
let onServer: { state: string; status: object }
let answersAfter: number
// One clock for them all, since the wait after an answer is kept for the whole page.
beforeAll(() => void vi.useFakeTimers())
afterAll(() => void vi.useRealTimers())
beforeEach(() => {
  onServer = { state: 'alarm', status: { acknowledged: true, acknowledgedAt: AT } }
  answersAfter = 10
  connection.state = 'open'
  vi.stubGlobal('fetch', async (url: string, { method = 'GET' }: RequestInit = {}) => {
    asked(`${method} ${url}`)
    await new Promise((done) => setTimeout(done, answersAfter))
    return Response.json({ value: onServer })
  })
})
afterEach(async () => {
  await pass(5000)
  cleanup()
  connection.notifications = []
  connection.state = 'connecting'
  asked.mockClear()
  vi.unstubAllGlobals()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

/** Shows a list, and gives back how to change it. */
function show(login: object, ...list: ReturnType<typeof raised>[]) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(queries.login.queryKey, login as never)
  const answers = (all: typeof list) => (
    <QueryClientProvider client={client}>
      {all.map((n) => (
        <Answers key={n.key} notification={n} />
      ))}
    </QueryClientProvider>
  )
  connection.notifications = list
  const { rerender } = render(answers(list))
  return (...next: typeof list) => {
    connection.notifications = next
    rerender(answers(next))
  }
}
const ANYONE = { authenticationRequired: false }

it('clears one that was acknowledged', async () => {
  show(ANYONE, raised('a', true))
  await pass(1000)
  press('Clear')
  await pass(50)
  expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`, `DELETE ${API}/a`])
})

it('leaves one that has got worse and waits for someone again', async () => {
  onServer.status = { acknowledged: false }
  show(ANYONE, raised('a', true))
  await pass(1000)
  press('Clear')
  await pass(50)
  expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`])
})

it('leaves one that got worse and was acknowledged again before this device heard', async () => {
  onServer = { state: 'emergency', status: { acknowledged: true, acknowledgedAt: LATER } }
  show(ANYONE, raised('a', true))
  await pass(1000)
  press('Clear')
  await pass(50)
  expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`])
})

it('leaves one that this device heard got worse while the server’s answer was on its way', async () => {
  answersAfter = 500
  const change = show(ANYONE, raised('a', true))
  await pass(1000)
  press('Clear')
  await pass(100)
  change(raised('a', false, AT))
  await pass(1000)
  expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`])
})

it('leaves one when the connection went down while the server’s answer was on its way', async () => {
  answersAfter = 500
  show(ANYONE, raised('a', true))
  await pass(1000)
  press('Clear')
  await pass(100)
  // What was heard last stays as it was, and may no longer be so.
  connection.state = 'lost'
  await pass(1000)
  expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`])
})

it('takes no press for one that was acknowledged again while this device was away, until it has been in view', async () => {
  onServer.status = { acknowledged: true, acknowledgedAt: LATER }
  const change = show(ANYONE, raised('a', true))
  await pass(5000)
  // What a connection that was down starts over with: nothing in between.
  change(raised('a', true, LATER))
  press('Clear')
  await pass(50)
  expect(asked).not.toHaveBeenCalled()

  await pass(1000)
  press('Clear')
  await pass(50)
  expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`, `DELETE ${API}/a`])
})

it('keeps a keyboard’s place on the x when it is acknowledged again', async () => {
  const change = show(ANYONE, raised('a', true))
  screen.getByRole('button', { name: 'Clear' }).focus()
  change(raised('a', true, LATER))
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Clear' }))
})

it('has nothing to say of one that ended first', async () => {
  const said = vi.spyOn(toast, 'error')
  onServer = { state: 'normal', status: { acknowledged: false } }
  show(ANYONE, raised('a', true))
  await pass(1000)
  press('Clear')
  await pass(50)
  expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`])
  expect(said).not.toHaveBeenCalled()
})

it('takes no second press of a double click, on the same row or on one that moves into its place', async () => {
  const change = show(ANYONE, raised('b', false), raised('a', true))
  // The one below has had its Clear for a while.
  await pass(5000)
  press('Acknowledge')
  change(raised('a', true), raised('b', true))
  for (const clear of screen.getAllByRole('button', { name: 'Clear' })) fireEvent.click(clear)
  await pass(900)
  expect(asked.mock.calls.flat()).toEqual([`POST ${API}/b/acknowledge`])

  await pass(200)
  fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[1]!)
  await pass(50)
  expect(asked).toHaveBeenLastCalledWith(`DELETE ${API}/b`)
})

it('takes no press meant for Acknowledge when another device has just acknowledged it', async () => {
  const change = show(ANYONE, raised('a', false))
  await pass(5000)
  change(raised('a', true))
  press('Clear')
  await pass(50)
  expect(asked).not.toHaveBeenCalled()
})

it('waits from when the server answered, when it was slow to', async () => {
  answersAfter = 3000
  const change = show(ANYONE, raised('b', false), raised('a', true))
  await pass(5000)
  press('Acknowledge')
  await pass(3000)
  change(raised('a', true), raised('b', true))
  // The one that moved up has had its Clear all along.
  fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0]!)
  await pass(50)
  expect(asked.mock.calls.flat()).toEqual([`POST ${API}/b/acknowledge`])
})

it('offers no Clear before it is acknowledged, or to someone who can only look', () => {
  show(ANYONE, raised('a', false))
  expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  cleanup()
  show(
    { status: 'loggedIn', authenticationRequired: true, username: 'watch', userLevel: 'readonly' },
    raised('a', true)
  )
  expect(screen.queryByRole('button')).toBeNull()
})
