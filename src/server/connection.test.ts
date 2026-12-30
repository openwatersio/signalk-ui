// @vitest-environment jsdom
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SELF } from '@/data/vessels'
import { needsRestartFor, sawUptime, wentAway } from '@/app/waiting'
import { connection } from './connection'
import { queries } from './queries'

const OWN = 'vessels.urn:mrn:signalk:uuid:own'
const OTHER = 'vessels.urn:mrn:imo:mmsi:244710820'

class FakeSocket {
  static last: FakeSocket
  sent: { context: string; subscribe?: { path: string }[]; unsubscribe?: unknown }[] = []
  onopen?: () => void
  onmessage?: (event: { data: string }) => void
  onclose?: () => void
  constructor() {
    FakeSocket.last = this
  }
  send(text: string) {
    this.sent.push(JSON.parse(text) as (typeof this.sent)[number])
  }
  close() {}
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
}

const speed = (context: string, value: number) => ({
  context,
  updates: [{ $source: 'ais.AI', values: [{ path: 'navigation.speedOverGround', value }] }]
})
const speedOf = (context: string) =>
  connection.feed(context).live.data.find((item) => item.path === 'navigation.speedOverGround')?.value

let stop: () => void
let client: QueryClient
let socket: FakeSocket
const reading: (() => void)[] = []
const read = (live: { read: (notify: () => void) => () => void }) => {
  const done = live.read(() => {})
  reading.push(done)
  return () => {
    reading.splice(reading.indexOf(done), 1)
    done()
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('location', { href: 'http://localhost/ui/' })
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('null', { status: 404 })))
  client = new QueryClient()
  stop = connection.start(client)
  socket = FakeSocket.last
  socket.onopen!()
  socket.receive({ self: OWN })
})

afterEach(() => {
  for (const done of reading.splice(0)) done()
  stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps each vessel’s data to itself, and your own under either of its names', () => {
  read(connection.feed(SELF).live)
  read(connection.feed(OTHER).live)
  socket.receive(speed(OWN, 3))
  socket.receive(speed(OTHER, 9))
  socket.receive(speed('vessels.urn:mrn:imo:mmsi:1', 20))
  vi.runOnlyPendingTimers()
  expect(speedOf(SELF)).toBe(3)
  expect(speedOf(OTHER)).toBe(9)
})

it('lists other vessels, never your own', () => {
  read(connection.vessels)
  expect(connection.vessels.data).toBeUndefined()
  for (const context of [OWN, OTHER]) socket.receive({ context, updates: [{ values: [{ path: 'name', value: 'x' }] }] })
  vi.advanceTimersByTime(2500)
  expect(connection.vessels.data?.map((v) => v.context)).toEqual([OTHER])
})

it('drops vessels that go silent, even when nothing else is heard', () => {
  read(connection.vessels)
  socket.receive({ context: OTHER, updates: [{ values: [{ path: 'name', value: 'x' }] }] })
  vi.advanceTimersByTime(50 * 60_000)
  expect(connection.vessels.data).toHaveLength(1)
  vi.advanceTimersByTime(12 * 60_000)
  expect(connection.vessels.data).toEqual([])
})

it('doesn’t say there are no others before the server could answer', () => {
  socket.onclose!()
  read(connection.vessels)
  vi.advanceTimersByTime(70_000)
  expect(connection.vessels.data).toBeUndefined()
})

it('says there are no others when nothing comes', () => {
  read(connection.vessels)
  vi.advanceTimersByTime(2500)
  expect(connection.vessels.data).toEqual([])
})

it('asks once for each vessel, and ends them all together when nothing is read', () => {
  const doneOwn = read(connection.feed(SELF).live)
  read(connection.feed(OTHER).live)()
  read(connection.feed(OTHER).live)()
  const sent = () => socket.sent.filter((m) => m.subscribe?.[0]?.path === '*').map((m) => m.context)
  expect(sent()).toEqual([SELF, OTHER])
  expect(socket.sent.some((m) => m.unsubscribe)).toBe(false)
  doneOwn()
  expect(socket.sent).toContainEqual({ context: '*', unsubscribe: [{ path: '*' }] })
  read(connection.feed(OTHER).live)
  expect(sent()).toEqual([SELF, OTHER, OTHER])
})

it('doesn’t go back to a tree it has already loaded', () => {
  const feed = connection.feed(OTHER)
  const tree = { navigation: { speedOverGround: { value: 1, $source: 'ais.AI' } } }
  read(feed.live)
  feed.load(tree)
  socket.receive(speed(OTHER, 9))
  vi.runOnlyPendingTimers()
  feed.load(tree)
  expect(speedOf(OTHER)).toBe(9)
})

it('keeps what came while the tree was being read, which can be older', async () => {
  const feed = connection.feed(OTHER)
  read(feed.live)
  let answer!: (tree: Record<string, unknown>) => void
  const loading = feed.loadFrom(() => new Promise((resolve) => (answer = resolve)))
  socket.receive(speed(OTHER, 9))
  answer({
    navigation: { speedOverGround: { value: 1, $source: 'ais.AI' }, headingTrue: { value: 2, $source: 'ais.AI' } }
  })
  await loading
  expect(speedOf(OTHER)).toBe(9)
  expect(feed.live.data.find((item) => item.path === 'navigation.headingTrue')?.value).toBe(2)
  // Only what came during that read. The next tree is newer than it.
  await feed.loadFrom(() => Promise.resolve({ navigation: { speedOverGround: { value: 4, $source: 'ais.AI' } } }))
  expect(speedOf(OTHER)).toBe(4)
})

it('says data is current only once all of it has been read since it was last followed', () => {
  const feed = connection.feed(OTHER)
  const { live } = feed
  const tree = () => ({ navigation: { speedOverGround: { value: 9, $source: 'ais.AI' } } })
  const first = tree()
  const done = read(live)
  socket.receive(speed(OTHER, 9))
  vi.advanceTimersByTime(600)
  expect(live.isCurrent).toBe(false)
  feed.load(first)
  expect(live.isCurrent).toBe(true)
  // Read again later, it holds what the server may have let go of, and no answer says so.
  done()
  expect(live.isCurrent).toBe(false)
  read(live)
  feed.load(first)
  vi.advanceTimersByTime(60_000)
  expect(speedOf(OTHER)).toBe(9)
  expect(live.isCurrent).toBe(false)
  feed.load({})
  expect(speedOf(OTHER)).toBeUndefined()
  expect(live.isCurrent).toBe(true)
  socket.onclose!()
  expect(live.isCurrent).toBe(false)
  // One that arrives with no changes behind it.
  feed.load(tree())
  expect(live.isCurrent).toBe(false)
})

it('says the list of vessels is current once the server has had time to answer', () => {
  read(connection.vessels)
  socket.receive({ context: OTHER, updates: [{ values: [{ path: 'name', value: 'x' }] }] })
  vi.advanceTimersByTime(400)
  expect(connection.vessels.isCurrent).toBe(false)
  vi.advanceTimersByTime(200)
  expect(connection.vessels.data).toHaveLength(1)
  expect(connection.vessels.isCurrent).toBe(true)
})

it('keeps a vessel nobody is reading current while something else is read', () => {
  read(connection.feed(SELF).live)
  const feed = connection.feed(OTHER)
  const done = read(feed.live)
  feed.load({ navigation: { speedOverGround: { value: 1, $source: 'ais.AI' } } })
  done()
  socket.receive(speed(OTHER, 9))
  vi.advanceTimersByTime(600)
  read(feed.live)
  expect(speedOf(OTHER)).toBe(9)
  expect(feed.live.isCurrent).toBe(true)
})

it('has the notifications the boat already had once the server answers what came after them', () => {
  const raise = (path: string) =>
    socket.receive({ context: OWN, updates: [{ values: [{ path, value: { state: 'alarm', message: path } }] }] })
  const sent = socket.sent as { subscribe?: { path: string }[]; requestId?: string }[]
  const at = sent.findIndex((message) => message.requestId)
  // The answer only means something when it is asked after them.
  expect(sent[at - 1]!.subscribe![0]!.path).toBe('notifications.*')
  raise('notifications.a')
  vi.advanceTimersByTime(60_000)
  expect(connection.hasNotifications).toBe(false)
  socket.receive({ requestId: sent[at]!.requestId, statusCode: 404 })
  expect(connection.hasNotifications).toBe(true)
  expect(connection.notifications.map((n) => n.path)).toEqual(['notifications.a'])

  // A new connection starts the list over, and is up to date once it has answered too.
  expect(connection.isUpToDate).toBe(true)
  const passedFor: boolean[] = []
  const stop = connection.subscribe(() => passedFor.push(connection.isUpToDate))
  socket.onopen!()
  stop()
  // Not even for a moment does the old list pass for the new one.
  expect(new Set(passedFor)).toEqual(new Set([false]))
  expect(connection.notifications).toEqual([])
  expect(connection.isUpToDate).toBe(false)
  socket.receive({ requestId: sent[at]!.requestId, statusCode: 404 })
  expect(connection.isUpToDate).toBe(true)
})

describe('what ended', () => {
  const tell = (path: string, state: string, status = {}) =>
    FakeSocket.last.receive({
      context: OWN,
      updates: [{ $source: 'n2k', values: [{ path, value: { state, message: path, status } }] }]
    })
  const caughtUp = () => {
    const { requestId } = FakeSocket.last.sent.find((one) => 'requestId' in one) as unknown as { requestId: string }
    FakeSocket.last.receive({ requestId, statusCode: 404 })
  }
  const dropAndOpen = () => {
    FakeSocket.last.onclose!()
    vi.advanceTimersByTime(2000)
    FakeSocket.last.onopen!()
  }
  const ended = () => connection.ended.map(({ path, endedAt }) => [path.slice(-1), endedAt !== undefined])

  it('is kept until it is raised again or cleared, unless someone acknowledged it', () => {
    caughtUp()
    for (const name of ['a', 'b', 'c']) tell(`notifications.${name}`, 'alarm')
    tell('notifications.c', 'alarm', { acknowledged: true })
    for (const name of ['a', 'b', 'c']) tell(`notifications.${name}`, 'normal')
    expect(ended()).toEqual([
      ['b', true],
      ['a', true]
    ])
    tell('notifications.a', 'alarm')
    expect(ended()).toEqual([['b', true]])
    connection.forgetEnded(connection.ended)
    expect(ended()).toEqual([])
  })

  it('has what a lost connection left out, once an instrument has had time to repeat itself', () => {
    caughtUp()
    for (const name of ['a', 'b', 'c']) tell(`notifications.${name}`, 'alarm')
    dropAndOpen()
    tell('notifications.a', 'alarm')
    caughtUp()
    vi.advanceTimersByTime(4 * 60_000)
    tell('notifications.b', 'alarm')
    expect(ended()).toEqual([])
    vi.advanceTimersByTime(60_000)
    expect(ended()).toEqual([['c', false]])
  })

  it('leaves out one whose end is the first this hears of someone acknowledging it', () => {
    tell('notifications.a', 'alarm')
    tell('notifications.a', 'normal', { acknowledged: true })
    expect(ended()).toEqual([])
  })

  it('goes by what Signal K repeats of one that is over', () => {
    caughtUp()
    for (const name of ['a', 'b']) tell(`notifications.${name}`, 'alarm')
    dropAndOpen()
    tell('notifications.a', 'normal')
    tell('notifications.b', 'normal', { acknowledged: true })
    caughtUp()
    expect(ended()).toEqual([['a', false]])
    vi.advanceTimersByTime(6 * 60_000)
    expect(ended()).toEqual([['a', false]])
  })

  it('is forgotten after a day, whatever the clock says', () => {
    tell('notifications.a', 'alarm')
    tell('notifications.a', 'normal')
    vi.setSystemTime(Date.now() + 3 * 86_400_000)
    vi.advanceTimersByTime(86_399_000)
    expect(ended()).toEqual([['a', true]])
    vi.advanceTimersByTime(1000)
    expect(ended()).toEqual([])
  })

  it('waits as long again when the connection is lost twice', () => {
    caughtUp()
    tell('notifications.a', 'alarm')
    dropAndOpen()
    caughtUp()
    vi.advanceTimersByTime(4 * 60_000)
    dropAndOpen()
    caughtUp()
    vi.advanceTimersByTime(4 * 60_000)
    expect(ended()).toEqual([])
    vi.advanceTimersByTime(60_000)
    expect(ended()).toEqual([['a', false]])
  })

  it('isn’t for the next person who signs in', () => {
    tell('notifications.a', 'alarm')
    tell('notifications.a', 'normal')
    stop()
    stop = connection.start(client)
    expect(ended()).toEqual([])
  })
})

describe('with live data turned off', () => {
  const waiting = () => Object.keys(localStorage).filter((key) => key.startsWith('signalk-ui.waiting.'))
  /** What answers where live data would be, or 0 when nothing does. */
  let status = 404
  /** What the settings say about live data. */
  let isOn = false
  let isAdmin = true
  /** Each attempt to connect fails, as it does without live data. */
  const attempt = async (times = 1) => {
    for (let i = 0; i < times; i++) {
      FakeSocket.last.onclose!()
      await vi.advanceTimersByTimeAsync(2000)
    }
  }
  const restartUnseen = 8

  beforeEach(() => {
    status = 404
    isOn = false
    isAdmin = true
    vi.stubGlobal('fetch', (path: string) =>
      !status
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(
            path === '/skServer/settings' && status < 500
              ? isAdmin
                ? Response.json({ interfaces: { ws: isOn } })
                : new Response('null', { status: 401 })
              : new Response('null', { status })
          )
    )
  })
  afterEach(() => {
    wentAway()
    sawUptime(0, Infinity)
    localStorage.clear()
  })

  it('knows that Signal K has restarted, however that was done', async () => {
    needsRestartFor('Server features')
    const before = connection.returns
    status = 0
    await attempt()
    expect(waiting()).toHaveLength(1)
    expect(connection.returns).toBe(before)
    status = 404
    await attempt()
    expect(waiting()).toEqual([])
    expect(connection.returns).toBe(before + 1)
    await attempt()
    expect(connection.returns).toBe(before + 1)
  })

  it('knows it for someone who can’t read the settings', async () => {
    isAdmin = false
    const before = connection.returns
    status = 0
    await attempt()
    status = 404
    await attempt()
    expect(connection.returns).toBe(before + 1)
  })

  it('doesn’t take shutting down for being back', async () => {
    needsRestartFor('Server features')
    const before = connection.returns
    // The address for live data goes a while before the rest does.
    await attempt(3)
    expect(connection.returns).toBe(before)
    expect(waiting()).toHaveLength(1)
    status = 502
    await attempt()
    status = 404
    await attempt()
    expect(connection.returns).toBe(before + 1)
    expect(waiting()).toEqual([])
  })

  it('keeps what waits when only the network was away', async () => {
    needsRestartFor('Server features')
    status = 0
    await attempt()
    // The address is there, though it only answers a WebSocket.
    status = 426
    await attempt(restartUnseen)
    expect(waiting()).toHaveLength(1)
  })

  it('keeps what waits when a proxy says there is no such address', async () => {
    isOn = true
    needsRestartFor('Security')
    status = 0
    await attempt()
    status = 404
    await attempt(restartUnseen)
    expect(waiting()).toHaveLength(1)
  })

  describe('from before', () => {
    beforeEach(async () => {
      status = 0
      await attempt()
      status = 404
      await attempt()
      needsRestartFor('Security')
      await attempt(restartUnseen)
      expect(waiting()).toHaveLength(1)
    })

    it('knows of the next restart by Signal K agreeing to it and going away', async () => {
      const before = connection.returns
      connection.expectRestart(Date.now(), connection.returns)
      await attempt()
      expect(waiting()).toHaveLength(1)
      status = 502
      await attempt()
      status = 404
      await attempt()
      expect(waiting()).toEqual([])
      expect(connection.returns).toBe(before + 1)
    })

    it('keeps what is saved after the restart when Signal K’s answer comes late', async () => {
      const asked = Date.now()
      connection.expectRestart(asked, connection.returns)
      const { returns } = connection
      status = 0
      await attempt()
      status = 404
      await attempt()
      expect(connection.returns).toBe(returns + 1)
      needsRestartFor('Network settings')
      connection.expectRestart(asked, returns)
      await attempt(restartUnseen)
      expect(waiting()).toHaveLength(1)
      expect(connection.returns).toBe(returns + 1)
    })

    it('keeps what waits when the page is opened again without a restart', async () => {
      stop()
      stop = connection.start(new QueryClient())
      await attempt(restartUnseen)
      expect(waiting()).toHaveLength(1)
    })

    it('knows of a restart too quick to see it away', async () => {
      connection.expectRestart(Date.now(), connection.returns)
      await attempt(restartUnseen)
      expect(waiting()).toEqual([])
    })

    it('knows of it after a reload in the middle', async () => {
      connection.expectRestart(Date.now(), connection.returns)
      stop()
      stop = connection.start(new QueryClient())
      status = 0
      await attempt()
      status = 404
      await attempt()
      expect(waiting()).toEqual([])
    })
  })

  it('takes no late answer from before the restart', async () => {
    await attempt(restartUnseen)
    needsRestartFor('Security')
    const answers: ((response: Response) => void)[] = []
    connection.expectRestart(Date.now(), connection.returns)
    vi.stubGlobal('fetch', () => new Promise((resolve) => answers.push(resolve)))
    await attempt()
    status = 0
    await attempt()
    expect(answers).toHaveLength(1)
    const before = connection.returns
    answers[0]!(new Response('null', { status: 404 }))
    await vi.advanceTimersByTimeAsync(0)
    expect(connection.returns).toBe(before)
    expect(waiting()).toHaveLength(1)
  })
})

it('doesn’t keep metadata that was on its way when it changed', async () => {
  const path = 'environment.depth.belowTransducer'
  const answers: ((meta: object) => void)[] = []
  const query = { ...queries.valueMeta(path), queryFn: () => new Promise<object>((resolve) => answers.push(resolve)) }
  const stop = new QueryObserver(client, query as never).subscribe(() => {})
  socket.receive({ context: OWN, updates: [{ meta: [{ path, value: { units: 'm' } }] }] })
  await vi.advanceTimersByTimeAsync(1)
  expect(answers).toHaveLength(2)
  answers[1]!({ units: 'm' })
  answers[0]!({ units: 'ft' })
  await vi.advanceTimersByTimeAsync(1)
  expect(client.getQueryData(queries.valueMeta(path).queryKey)).toEqual({ units: 'm' })
  stop()
})

it('asks again for the metadata a notification’s headline came from when it changes', () => {
  const path = 'environment.depth.belowTransducer'
  const { queryKey } = queries.valueMeta(path)
  client.setQueryData(queryKey, { displayName: 'Keel depth' })
  const change = (context: string) =>
    socket.receive({ context, updates: [{ $source: 'defaults', meta: [{ path, value: { units: 'm' } }] }] })
  change(OTHER)
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(false)
  change(OWN)
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true)
})
