import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

describe('clearing', () => {
  const API = '/signalk/v2/api/notifications'
  const asked = vi.fn()
  /** What the server says of each when asked. One that isn't here is still acknowledged. */
  let isAcknowledged: Record<string, boolean>
  const AT = '2026-12-30T10:00:00.000Z'
  const raised = (id: string, acknowledged = true, path = id, acknowledgedAt = acknowledged ? AT : undefined) =>
    readNotification(`notifications.${path}`, {
      state: 'alarm',
      message: id,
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
  const openWithAll = async (...all: ReturnType<typeof raised>[]) => {
    isAcknowledged = {}
    connection.notifications = all
    await openWith(FINE)
    vi.stubGlobal('fetch', (url: string, { method = 'GET' }: RequestInit = {}) => {
      asked(`${method} ${url}`)
      return Promise.resolve(
        Response.json({
          value: {
            state: 'alarm',
            status: { acknowledged: isAcknowledged[url.split('/').at(-1)!] ?? true, acknowledgedAt: AT }
          }
        })
      )
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(360)
  }
  afterEach(() => {
    connection.notifications = []
    asked.mockClear()
    vi.restoreAllMocks()
  })
  const row = (name: string) => screen.getByText(name).closest('[role=listitem]')!
  /** Each point is where the finger is, from where it lands to where it lifts. */
  const swipe = (name: string, ...points: [x: number, y: number][]) => {
    const at = ([clientX, clientY]: [number, number]) => ({ touches: [{ clientX, clientY }] })
    fireEvent.touchStart(row(name), at(points[0]!))
    for (const point of points.slice(1)) fireEvent.touchMove(row(name), at(point))
    fireEvent.touchEnd(row(name), { touches: [] })
  }
  const behind = (name: string) => row(name).querySelector<HTMLElement>('[data-behind]')

  it('clears one that is swiped past half its row', async () => {
    await openWithAll(raised('a'), raised('b'))
    swipe('a', [300, 100], [200, 102], [80, 104])
    await pass(50)
    expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`, `DELETE ${API}/a`])
  })

  it('leaves the button in view after a short swipe, which clears it', async () => {
    await openWithAll(raised('a'))
    swipe('a', [300, 100], [220, 100])
    await pass(50)
    expect(asked).not.toHaveBeenCalled()
    expect(behind('a')!.textContent).toBe('Clear')
    fireEvent.click(behind('a')!)
    await pass(50)
    expect(asked).toHaveBeenLastCalledWith(`DELETE ${API}/a`)
  })

  it('puts it back when a finger returns, touches the row, or touches elsewhere', async () => {
    await openWithAll(raised('a'))
    swipe('a', [300, 100], [80, 100], [290, 100])
    expect(behind('a')).toBeNull()
    swipe('a', [300, 100], [220, 100])
    fireEvent.click(screen.getByText('a'))
    expect(behind('a')).toBeNull()
    swipe('a', [300, 100], [220, 100])
    fireEvent.pointerDown(document.body)
    expect(behind('a')).toBeNull()
    await pass(50)
    expect(asked).not.toHaveBeenCalled()
  })

  it('leaves scrolling, the edge of the screen and a second finger alone', async () => {
    await openWithAll(raised('a'))
    swipe('a', [300, 100], [292, 130], [60, 140])
    swipe('a', [innerWidth - 5, 100], [100, 100])
    fireEvent.touchStart(row('a'), { touches: [{ clientX: 300, clientY: 100 }] })
    fireEvent.touchMove(row('a'), { touches: [{ clientX: 80, clientY: 100 }] })
    const two = [80, 200].map((clientX) => ({ clientX, clientY: 100 }))
    fireEvent.touchStart(row('a'), { touches: two })
    fireEvent.touchEnd(row('a'), { touches: [] })
    await pass(50)
    expect(behind('a')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('puts it back when a second finger lands elsewhere', async () => {
    await openWithAll(raised('a'), raised('b'))
    const [one, further, other] = [200, 80, 300].map((clientX) => ({ clientX, clientY: 100 }))
    fireEvent.touchStart(row('a'), { touches: [other] })
    fireEvent.touchMove(row('a'), { touches: [one] })
    fireEvent.touchStart(row('b'), { touches: [one, other] })
    fireEvent.touchMove(row('a'), { touches: [further, other] })
    fireEvent.touchEnd(row('b'), { touches: [further] })
    fireEvent.touchEnd(row('a'), { touches: [] })
    await pass(50)
    expect(behind('a')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('clears none that takes the place of the one under a finger', async () => {
    await openWithAll(raised('first', true, 'collision'))
    fireEvent.touchStart(row('first'), { touches: [{ clientX: 300, clientY: 100 }] })
    fireEvent.touchMove(row('first'), { touches: [{ clientX: 80, clientY: 100 }] })
    act(() => {
      connection.notifications = [raised('second', true, 'collision')]
      connection['notify']()
    })
    fireEvent.touchEnd(row('second'), { touches: [] })
    await pass(50)
    expect(behind('second')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('forgets a finger once another taps elsewhere, or once it got worse', async () => {
    await openWithAll(raised('a'))
    const at = (clientX: number) => ({ touches: [{ clientX, clientY: 100 }] })
    fireEvent.touchStart(row('a'), at(300))
    fireEvent.touchMove(row('a'), at(200))
    fireEvent.pointerDown(document.body)
    fireEvent.touchMove(row('a'), at(80))
    fireEvent.touchEnd(row('a'), { touches: [] })
    expect(behind('a')).toBeNull()

    fireEvent.touchStart(row('a'), at(300))
    fireEvent.touchMove(row('a'), at(200))
    for (const acknowledged of [false, true])
      act(() => {
        connection.notifications = [raised('a', acknowledged)]
        connection['notify']()
      })
    fireEvent.touchMove(row('a'), at(80))
    fireEvent.touchEnd(row('a'), { touches: [] })
    await pass(50)
    expect(behind('a')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('ends a swipe, and puts the button back, when it was acknowledged again while this device was away', async () => {
    await openWithAll(raised('a'))
    const at = (clientX: number) => ({ touches: [{ clientX, clientY: 100 }] })
    // What a connection that was down starts over with: nothing in between.
    const again = () =>
      act(() => {
        connection.notifications = [raised('a', true, 'a', '2026-12-30T10:05:00.000Z')]
        connection['notify']()
      })
    fireEvent.touchStart(row('a'), at(300))
    fireEvent.touchMove(row('a'), at(200))
    again()
    fireEvent.touchMove(row('a'), at(80))
    fireEvent.touchEnd(row('a'), { touches: [] })
    await pass(50)
    expect(behind('a')).toBeNull()
    expect(asked).not.toHaveBeenCalled()

    act(() => {
      connection.notifications = [raised('a')]
      connection['notify']()
    })
    swipe('a', [300, 100], [220, 100])
    expect(behind('a')?.textContent).toBe('Clear')
    again()
    expect(behind('a')).toBeNull()
  })

  it('puts back one swiped while an earlier swipe is still being checked', async () => {
    await openWithAll(raised('a'))
    vi.stubGlobal('fetch', (url: string) => (asked(url), new Promise(() => {})))
    swipe('a', [300, 100], [80, 100])
    await pass(50)
    act(() => {
      connection.notifications = [raised('a', true, 'a', '2026-12-30T10:05:00.000Z')]
      connection['notify']()
    })
    swipe('a', [300, 100], [80, 100])
    await pass(50)
    expect(behind('a')).toBeNull()
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('swipes none that waits for someone', async () => {
    await openWithAll(raised('a', false))
    swipe('a', [300, 100], [40, 100])
    await pass(50)
    expect(behind('a')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('puts one back that got worse while it was swiped', async () => {
    await openWithAll(raised('a'))
    isAcknowledged = { a: false }
    swipe('a', [300, 100], [40, 100])
    await pass(50)
    expect(asked.mock.calls.flat()).toEqual([`GET ${API}/a`])
    expect(behind('a')).toBeNull()
  })

  const clearAll = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    await pass(50)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Clear all' }))
    await pass(50)
  }

  it('clears all that were acknowledged, and says how many it couldn’t', async () => {
    const said = vi.spyOn(toast, 'error')
    await openWithAll(raised('a'), raised('b'), raised('c'), raised('waits', false))
    isAcknowledged = { b: false, c: false }
    await clearAll()
    const calls = asked.mock.calls.flat() as string[]
    expect(calls.filter((call) => call.startsWith('DELETE'))).toEqual([`DELETE ${API}/a`])
    expect(calls).not.toContain(`GET ${API}/waits`)
    expect(said.mock.calls.map(([title]) => title)).toEqual(['Couldn’t clear 2 notifications'])
  })

  it('has no menu when none can be cleared', async () => {
    await openWithAll(raised('a', false))
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
  })
})
