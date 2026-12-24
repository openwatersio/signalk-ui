import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SELF } from '@/data/vessels'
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
  socket.onopen!()
  expect(connection.notifications).toEqual([])
  expect(connection.isUpToDate).toBe(false)
  socket.receive({ requestId: sent[at]!.requestId, statusCode: 404 })
  expect(connection.isUpToDate).toBe(true)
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
