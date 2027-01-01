import { useMemo, useSyncExternalStore } from 'react'
import { useQueries, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { CONDITION_PATHS, readConditions, type Conditions } from '@/app/look'
import { cameBackWithoutLive, cameLive, needsRestartFor, wentAway, willRestart } from '@/app/waiting'
import { applyDelta, asMeta, flatten, updateMeta, type Delta, type Item, type Meta } from '@/data/model'
import { forget as forgetSeen } from '@/data/seen'
import { forgetSilent, LISTED_PATHS, SELF, updateVessels, type Vessel } from '@/data/vessels'
import { RETURN_MS } from '@/notifications/arrivals'
import { addEnded, KEPT_MS, rowOf, without, type EndedNotification } from '@/notifications/ended'
import { timeOf } from '@/notifications/ladder'
import {
  applyNotifications,
  endedIn,
  inOrder,
  limitSentence,
  needsMeta,
  subjectOf,
  type BoatNotification
} from '@/notifications/model'
import { request, ServerError } from './http'
import { queries } from './queries'
import type {
  AccessRequest,
  DebugSettings,
  HistoryProviders,
  LogLine,
  RestoreStatus,
  ServerSettings,
  Statistics,
  Status,
  Store,
  Connection as FoundConnection
} from './types'

export type ConnectionState = 'connecting' | 'open' | 'lost'
interface ServerMessage extends Delta {
  type?: string
  data?: unknown
  /** Your own boat's context, in the first message of a connection. */
  self?: string
  /** The boat's time, in the same message. */
  timestamp?: string
  /** What an answer is to. */
  requestId?: string
}

const RETRY_MS = 2000
/** The catalog can be slow to answer without the internet. */
const REFRESH_LIMIT_MS = 5000
/** A computer that is starting up can leave an attempt hanging for over a minute. */
const ATTEMPT_LIMIT_MS = 5000
/** Signal K exits 2 seconds after agreeing to restart, or 8 more if something won't stop. */
const EXIT_LIMIT_MS = 12_000
const STREAM = '/signalk/v1/stream'
const LOG_LINES = 1000
/** Live data redraws at most this often, however fast it arrives. */
const DATA_REDRAW_MS = 500
/** A busy harbor has hundreds of vessels, and nothing in their list needs to be quicker. */
const LIST_REDRAW_MS = 2000
/** How often to drop vessels that have gone silent, for when nothing else is heard to redraw the list. */
const FORGET_EVERY_MS = 60_000
/**
 * How often a vessel's whole tree is read again while only some of its paths are kept current. It is how a value the
 * boat starts to report is found, and how the rest stays no older than this.
 */
const REREAD_MS = 30_000
/** Names the question whose answer says that the server has sent every notification it had. */
const ALL_NOTIFIED = 'all-notified'

/** Something pages read that changes often. It redraws now and then, and says when its first reader comes and last goes. */
class Live<T> {
  private listeners = new Set<() => void>()
  private timer?: ReturnType<typeof setTimeout>
  /** Whether `data` is what the server says now. Until it has answered, `data` can be from the last time it was read. */
  isCurrent = false
  readers = 0

  constructor(
    public data: T,
    private collect: () => T,
    private onReaders: () => void
  ) {}

  readonly read = (notify: () => void) => {
    this.listeners.add(notify)
    this.readers++
    this.onReaders()
    return () => {
      this.listeners.delete(notify)
      this.readers--
      this.onReaders()
    }
  }

  /** Hears of changes without asking for anything to be kept current. */
  listen(notify: () => void) {
    this.listeners.add(notify)
    return () => void this.listeners.delete(notify)
  }

  /** All of it has come from this connection since it was last asked for. */
  arrived() {
    this.isCurrent = true
    this.redraw()
  }

  /** The server no longer keeps it current. */
  dropped() {
    if (!this.isCurrent) return
    this.isCurrent = false
    this.notify()
  }

  redrawSoon(ms: number) {
    this.timer ??= setTimeout(() => this.redraw(), ms)
  }

  redraw() {
    this.reset(this.collect())
  }

  reset(data: T) {
    clearTimeout(this.timer)
    this.timer = undefined
    this.data = data
    this.notify()
  }

  private notify() {
    for (const listener of this.listeners) listener()
  }
}

/** Every path of a vessel, or of the list, where a page needs them all. */
const ALL = 'all'
/** What the colors go by, which is followed on every page. */
const CONDITIONS: ReadonlySet<string> = new Set(Object.values(CONDITION_PATHS))

/** One vessel's data. */
class Feed {
  private items = new Map<string, Item>()
  private tree?: Record<string, unknown>
  /**
   * Each path's metadata as the stream sends it, with display units for whoever is signed in. The server sends it once
   * per connection and again when units change, so it is kept while no page reads the data. Its units win over the
   * tree's, which a server without SignalK/signalk-server#3475 keeps at those of the first request after it started.
   */
  private meta = new Map<string, Meta>()
  /** What has come while the tree is being read, and when. The tree can be older than it. */
  private since?: [Delta, number][]
  readonly live: Live<readonly Item[]>
  /** The paths each reader that doesn't need everything shows. */
  private some = new Map<object, readonly string[]>()

  constructor(
    readonly context: string,
    private onReaders: () => void
  ) {
    this.live = new Live<readonly Item[]>([], () => [...this.items.values()], onReaders)
  }

  /**
   * Reads it for a page that shows only these paths, which are all that is kept current for it. The rest is as the
   * server's tree had it when it was last read, which is every `REREAD_MS`.
   */
  reading(paths: readonly string[]) {
    return (notify: () => void) => {
      const reader = {}
      this.some.set(reader, paths)
      const stop = this.live.listen(notify)
      this.onReaders()
      return () => {
        stop()
        // After whoever reads next has said so: a page that shows other paths than before stops reading and starts
        // again, and with nothing read in between everything would end and start over.
        queueMicrotask(() => {
          this.some.delete(reader)
          this.onReaders()
        })
      }
    }
  }

  /** What has to be kept current: everything, these paths, or nothing while no page reads it. */
  get wanted(): typeof ALL | readonly string[] | undefined {
    if (this.live.readers) return ALL
    if (!this.some.size) return undefined
    return [...new Set([...this.some.values()].flat())].sort()
  }

  /** What the last person could see isn't for the next one. */
  reset() {
    this.items = new Map()
    this.tree = undefined
    this.meta = new Map()
    this.since = undefined
    this.live.redraw()
  }

  /** Whether changes are coming. A tree read without them is out of date as soon as it's here. */
  isFollowed = false

  /** Changes have stopped, so what is here gets old. It is current again once followed and the whole tree is read again. */
  unfollow() {
    this.isFollowed = false
    this.live.dropped()
  }

  /** A new connection is sent each path's metadata again. */
  forgetMeta() {
    this.meta = new Map()
  }

  keepMeta(delta: Delta) {
    for (const update of delta.updates ?? [])
      for (const { path, value } of update.meta ?? [])
        this.meta.set(path, updateMeta(this.meta.get(path), value, update))
  }

  apply(delta: Delta) {
    const now = Date.now()
    this.since?.push([delta, now])
    if (this.change(delta, now)) this.live.redrawSoon(DATA_REDRAW_MS)
  }

  private change(delta: Delta, at: number) {
    return applyDelta(this.items, delta, at, { newestWins: this.context !== SELF, meta: this.meta })
  }

  /** Reads the server's whole tree and starts over from it, then makes the changes that came meanwhile again. */
  async loadFrom(read: () => Promise<Record<string, unknown>>) {
    const since: [Delta, number][] = []
    this.since = since
    try {
      const tree = await read()
      if (this.since === since) this.load(tree)
      return tree
    } finally {
      if (this.since === since) this.since = undefined
    }
  }

  /**
   * Reads the whole tree again beside what is kept current. It gives way to any other read of the tree, which brings
   * the same, and is dropped when `isWanted` no longer holds once it is here. Answers with the tree only when it was
   * loaded.
   */
  async rereadFrom(read: () => Promise<Record<string, unknown>>, isWanted: () => boolean) {
    if (this.since) return undefined
    const since: [Delta, number][] = []
    this.since = since
    let limit: ReturnType<typeof setTimeout> | undefined
    try {
      // One that never answers would keep every later one from starting, and every change waiting for it.
      const late = new Promise<never>((_, reject) => {
        limit = setTimeout(() => reject(new Error('The tree took too long.')), ATTEMPT_LIMIT_MS)
      })
      const tree = await Promise.race([read(), late])
      if (this.since !== since || !isWanted()) return undefined
      this.load(tree)
      return tree
    } finally {
      clearTimeout(limit)
      if (this.since === since) this.since = undefined
    }
  }

  /**
   * Starts over from the server's whole tree, which also brings each item's description and units. A tree already loaded
   * is older than the changes since, so it does nothing.
   */
  load(tree: Record<string, unknown>) {
    if (tree === this.tree) return
    this.tree = tree
    this.items = new Map(
      flatten(tree).map((item) => {
        const displayUnits = this.meta.get(item.path)?.displayUnits
        return [item.path, displayUnits ? { ...item, meta: { ...item.meta, displayUnits } } : item]
      })
    )
    for (const [delta, at] of this.since ?? []) this.change(delta, at)
    if (this.isFollowed) this.live.arrived()
    else this.live.redraw()
  }

  /** Replaces one value's metadata, such as after saving its settings. */
  setMeta(path: string, stored: Meta) {
    const meta = asMeta(stored) ?? {}
    this.meta.set(path, meta)
    const item = this.items.get(path)
    if (!item) return
    this.items.set(path, { ...item, meta })
    this.live.redraw()
  }
}

/** The subscription behind the list of other vessels, among those named by a context. */
const LIST = 'list'

/**
 * The live connection. It keeps the cached data current, so pages read queries and never handle messages.
 * When the server comes back after being away, everything is fetched again.
 */
class Connection {
  private socket?: WebSocket
  private client?: QueryClient
  private retry?: ReturnType<typeof setTimeout>
  private listeners = new Set<() => void>()
  private logReaders = 0
  state: ConnectionState = 'connecting'
  /** Goes up each time the server has been away, is back, and has been read again. */
  returns = 0
  /** Goes up each time a connection opens, in the same moment that the notifications start over. */
  opens = 0
  log: readonly LogLine[] = []
  /**
   * Set while live data is missing, until it is known whether Signal K runs without any: since when, whether it has been
   * out of reach, and whether it was there before.
   */
  private missing?: { since: number; wentDown: boolean; wasHere: boolean }
  private isLooking = false
  private self?: string
  /** How far the boat's clock was ahead of this device's when the connection opened, in ms. */
  boatAhead = 0
  private feeds = new Map<string, Feed>()
  /** What this connection has asked to follow, by context or the list: everything, or some paths. */
  private followed = new Map<string, typeof ALL | Set<string>>()
  /** The vessels whose tree is read again now and then, because only some of their paths are kept current. */
  private rereading = new Map<string, ReturnType<typeof setInterval>>()
  private listed = new Map<string, Vessel>()
  private forgetting?: ReturnType<typeof setInterval>
  private settling?: ReturnType<typeof setTimeout>
  /** Everything else Signal K hears, kept current while a page is reading it. Undefined until it has been asked. */
  readonly vessels = new Live<readonly Vessel[] | undefined>(
    undefined,
    () => {
      forgetSilent(this.listed)
      return [...this.listed.values()]
    },
    () => this.follow()
  )
  /**
   * What decides the colors when the boat chooses them, kept current whenever connected, whatever page is showing.
   * Missing until the boat has been asked.
   */
  conditions?: Conditions
  /** The connection that is sending changes to them. */
  private followsConditions?: WebSocket
  /**
   * The changes to them that came while they were being read. A page may follow one of them already, and its change can
   * come after the server answered the read and before the answer is here, which is older.
   */
  private conditionsSince?: Delta[]
  private notified: ReadonlyMap<string, BoatNotification> = new Map()
  /** What on the boat needs someone, kept current whenever connected, whatever page is showing. */
  notifications: readonly BoatNotification[] = []
  /** What ended before anyone acknowledged it, since this page opened. */
  ended: readonly EndedNotification[] = []
  /** What was listed when the connection was lost and hasn't come back. Each may have ended, or be on its way. */
  private awaited: readonly BoatNotification[] = []
  private awaiting?: ReturnType<typeof setTimeout>
  /** Whether everything the boat already had when this page first connected is among them. */
  hasNotifications = false
  /** The same for the connection that is open now, which starts the list over. */
  isUpToDate = false

  /** Open it after signing in: the server decides what a connection may see when it opens. */
  start(client: QueryClient) {
    this.client = client
    this.state = 'connecting'
    this.missing = { since: Date.now(), wentDown: false, wasHere: false }
    this.unfollow()
    // What the last person could see isn't for the next one.
    for (const feed of this.feeds.values()) feed.reset()
    forgetSeen()
    this.listed = new Map()
    this.vessels.reset(undefined)
    this.conditions = undefined
    this.hasNotifications = false
    this.ended = []
    this.awaited = []
    this.setNotified(new Map())
    this.notify()
    this.open()
    return () => {
      clearTimeout(this.awaiting)
      clearTimeout(this.retry)
      for (const context of this.rereading.keys()) this.stopRereading(context)
      const socket = this.socket
      this.socket = undefined
      socket?.close()
    }
  }

  /**
   * Connects again, for someone who signed in again without leaving the page. The server goes on treating a connection
   * as whoever opened it. Pages keep what they show, since the server was never away.
   */
  reopen() {
    const { socket } = this
    if (!socket) return
    clearTimeout(this.retry)
    this.open()
    socket.close()
  }

  private open() {
    const url = new URL(
      `${STREAM}?subscribe=none&serverevents=all&sendMeta=all&displayUnitsOverride=true`,
      location.href
    )
    url.protocol = url.protocol.replace('http', 'ws')
    const socket = new WebSocket(url)
    this.socket = socket
    this.unfollow()
    for (const feed of this.feeds.values()) feed.forgetMeta()
    const limit = setTimeout(() => socket.close(), ATTEMPT_LIMIT_MS)
    socket.onopen = () => {
      clearTimeout(limit)
      const wasLost = this.state === 'lost'
      this.missing = undefined
      cameLive()
      // The server sends every one it has when asked, so any it dropped while away go too. Before anyone hears that it
      // is open, or what was listed when it was lost would pass for what the boat says now.
      this.opens++
      this.isUpToDate = false
      this.set('open')
      if (wasLost) void this.refresh(() => this.socket === socket && this.state === 'open')
      void this.askForConditions(socket)
      clearTimeout(this.awaiting)
      this.awaited = [...without(this.awaited, this.notifications), ...this.notifications]
      this.setNotified(new Map())
      this.subscribeToNotifications()
      // The server answers in order, so its answer to this comes after the last one it had. It changes nothing there.
      socket.send(JSON.stringify({ requestId: ALL_NOTIFIED, query: true }))
      if (this.logReaders) this.askForLog()
      this.follow()
    }
    socket.onmessage = (message: MessageEvent<string>) => {
      if (this.socket === socket) this.receive(JSON.parse(message.data) as ServerMessage)
    }
    socket.onclose = () => {
      clearTimeout(limit)
      if (this.socket !== socket) return
      clearTimeout(this.awaiting)
      this.unfollow()
      wentAway()
      if (this.state === 'open') this.missing = { since: Date.now(), wentDown: false, wasHere: true }
      this.set('lost')
      this.retry = setTimeout(() => this.open(), RETRY_MS)
      void this.lookWithoutLive()
    }
  }

  /** The server only counts as back once the pages are current, so nothing moves just as someone goes to use it. */
  private async refresh(isCurrent: () => boolean) {
    await Promise.race([
      this.client?.invalidateQueries(),
      new Promise((resolve) => setTimeout(resolve, REFRESH_LIMIT_MS))
    ])
    if (!isCurrent()) return
    this.returns++
    this.notify()
  }

  /** Call when Signal K has agreed to a restart, with when it was asked and how many returns there were by then. */
  expectRestart(asked: number, returns: number) {
    // An answer held up on the way can come after the restart it is about.
    if (this.returns !== returns) return
    willRestart(asked)
    if (this.state !== 'open') this.missing = { since: Date.now(), wentDown: false, wasHere: true }
  }

  /** Finds out whether Signal K is back without live data, which someone can turn off. Nothing then says its uptime. */
  private async lookWithoutLive() {
    const { missing } = this
    if (!missing || this.isLooking) return
    this.isLooking = true
    const isBack = await this.isBackWithoutLive(missing).finally(() => (this.isLooking = false))
    const isCurrent = () => !!this.socket && this.state === 'lost'
    if (!isBack || this.missing !== missing || !isCurrent()) return
    this.missing = undefined
    cameBackWithoutLive()
    if (missing.wasHere) await this.refresh(isCurrent)
  }

  private async isBackWithoutLive(missing: { since: number; wentDown: boolean }) {
    const statusOf = (error: unknown) => (error instanceof ServerError ? error.status : 0)
    const signal = AbortSignal.timeout(ATTEMPT_LIMIT_MS)
    // The address exists while live data is on, though it only answers a WebSocket.
    const status = await request(STREAM, { signal }).then(() => 200, statusOf)
    // A proxy in front of it answers with a 5xx while it is down.
    if (status === 0 || status >= 500) missing.wentDown = true
    // While it shuts down the address goes first, so that alone doesn't mean that it has restarted.
    if (status !== 404 || !(missing.wentDown || Date.now() - missing.since > EXIT_LIMIT_MS)) return false
    // A proxy can answer 404 too, so Signal K has to say so itself. Refusing someone who isn't an admin will do.
    return request<ServerSettings | null>('/skServer/settings', { signal }).then(
      (settings) => settings?.interfaces?.ws === false,
      (error: unknown) => [401, 403].includes(statusOf(error))
    )
  }

  private receive(message: ServerMessage) {
    // The server also sends warnings as plain text.
    if (typeof message !== 'object' || message === null) return
    if (typeof message.self === 'string') {
      this.self = message.self
      this.boatAhead = timeOf(message.timestamp) - Date.now() || 0
    }
    if ('updates' in message) {
      this.receiveDelta(message)
      return
    }
    if (message.requestId === ALL_NOTIFIED) {
      this.hasNotifications = true
      this.isUpToDate = true
      this.awaiting = setTimeout(() => this.stopAwaiting(), RETURN_MS)
      this.notify()
      return
    }
    const { type, data } = message
    const client = this.client!
    switch (type) {
      case 'PROVIDERSTATUS':
        client.setQueryData(queries.statuses.queryKey, data as Status[])
        break
      case 'APP_STORE_CHANGED': {
        const { installed, installing, updates, serverUpdate, canUpdateServer } = data as Store
        client.setQueryData(
          queries.store.queryKey,
          (store) => store && { ...store, installed, installing, updates, serverUpdate, canUpdateServer }
        )
        break
      }
      case 'ACCESS_REQUEST':
        client.setQueryData(queries.accessRequests.queryKey, data as AccessRequest[])
        break
      case 'SERVERSTATISTICS':
        client.setQueryData(queries.statistics.queryKey, data as Statistics)
        break
      case 'DEBUG_SETTINGS':
        client.setQueryData(queries.debug.queryKey, data as DebugSettings)
        break
      case 'DISCOVERY_CHANGED':
        client.setQueryData(queries.discovered.queryKey, data as FoundConnection[])
        break
      case 'RESTORESTATUS':
        client.setQueryData(queries.restore.queryKey, data as RestoreStatus)
        if ((data as RestoreStatus).state === 'Complete') needsRestartFor('Restored backup')
        break
      case 'LOG_CLEARED':
        this.log = []
        this.notify()
        break
      case 'HISTORYPROVIDERS':
        client.setQueryData(queries.history.queryKey, data as HistoryProviders)
        break
      case 'PLUGINS_CHANGED':
        void client.invalidateQueries({ queryKey: queries.plugins.queryKey })
        break
      case 'LOG':
        this.log = [...this.log.slice(1 - LOG_LINES), data as LogLine]
        this.notify()
        break
    }
  }

  private receiveDelta(delta: Delta) {
    const isSelf = !delta.context || delta.context === SELF || delta.context === this.self
    const context = isSelf ? SELF : delta.context!
    if (isSelf) {
      // Only theirs: a page that follows everything gets hundreds of others in the time a read takes.
      if (
        this.conditionsSince &&
        delta.updates?.some((update) => update.values?.some(({ path }) => CONDITIONS.has(path)))
      )
        this.conditionsSince.push(delta)
      const conditions = this.conditions && readConditions(this.conditions, delta)
      if (conditions !== this.conditions) {
        this.conditions = conditions
        this.notify()
      }
      // A notification may be showing a name or a limit that someone just changed.
      for (const { path } of delta.updates?.flatMap(({ meta }) => meta ?? []) ?? [])
        this.refreshMeta(queries.valueMeta(path).queryKey)
      // Only your own boat's. Others' arrive too while their data is being read.
      const next = applyNotifications(this.notified, delta)
      const over = next !== this.notified || this.awaited.length > 0 ? endedIn(delta) : new Map()
      if (next !== this.notified) {
        this.addEnded(
          [...this.notified.values()].filter(({ key }) => !next.has(key) && !over.get(key)?.isAcknowledged),
          Date.now()
        )
        this.ended = without(this.ended, next.values())
        this.awaited = without(this.awaited, next.values())
        this.setNotified(next)
      }
      if (this.awaited.length > 0) this.settleAwaited(over)
    } else if (this.followed.has(LIST) && updateVessels(this.listed, delta)) this.vessels.redrawSoon(LIST_REDRAW_MS)
    const feed = this.feeds.get(context)
    feed?.keepMeta(delta)
    if (this.followed.has(context)) feed?.apply(delta)
  }

  private refreshMeta(queryKey: QueryKey) {
    const state = this.client?.getQueryState(queryKey)
    if (!state) return
    const refresh = () => this.client!.invalidateQueries({ queryKey })
    // A first answer still on its way may be from before the change, and asking again would only wait for it.
    if (state.data === undefined && state.fetchStatus === 'fetching')
      void this.client!.cancelQueries({ queryKey }).then(refresh)
    else void refresh()
  }

  /** The server sends its recent log, then each new line. It only does so while a page is showing it. */
  private askForLog() {
    this.log = []
    this.socket?.send(JSON.stringify({ context: SELF, subscribe: [{ path: 'log' }] }))
  }

  readonly readLog = (notify: () => void) => {
    const stop = this.subscribe(notify)
    if (this.logReaders++ === 0 && this.state === 'open') this.askForLog()
    return () => {
      stop()
      if (--this.logReaders === 0 && this.state === 'open')
        this.socket?.send(JSON.stringify({ context: SELF, unsubscribe: [{ path: 'log' }] }))
    }
  }

  /** One vessel's data, kept current while a page is reading it. */
  feed(context: string) {
    let feed = this.feeds.get(context)
    if (!feed) this.feeds.set(context, (feed = new Feed(context, () => this.follow())))
    return feed
  }

  /**
   * Reads each one, then asks for changes. The server sends nothing for a value it doesn't have, so only reading them
   * tells a boat that doesn't say from one that hasn't answered yet.
   */
  private async askForConditions(socket: WebSocket, isSecond = false) {
    const isCurrent = () => this.socket === socket && this.state === 'open'
    if (!isCurrent()) return
    const since: Delta[] = []
    this.conditionsSince = since
    const read = await Promise.all(
      Object.entries(CONDITION_PATHS).map(async ([key, path]) => {
        try {
          const url = `/signalk/v1/api/vessels/self/${path.replaceAll('.', '/')}/value`
          return { [key]: await request(url, { signal: AbortSignal.timeout(ATTEMPT_LIMIT_MS) }) }
        } catch (error) {
          // The boat doesn't say, or won't say to this person. Anything it said before the server went away is kept,
          // because a server that has just started answers the same way until it hears the value again.
          if (error instanceof ServerError && [401, 403, 404].includes(error.status)) return {}
          return undefined
        }
      })
    )
    if (this.conditionsSince === since) this.conditionsSince = undefined
    if (!isCurrent()) return
    // An answer that didn't come says nothing about the boat, so the colors stay as they are until one does.
    if (read.includes(undefined)) {
      setTimeout(() => void this.askForConditions(socket, isSecond), RETRY_MS)
      return
    }
    const answered = Object.assign({}, this.conditions, ...read) as Conditions
    this.conditions = since.reduce(readConditions, answered)
    this.notify()
    if (this.followsConditions !== socket) {
      this.followsConditions = socket
      this.subscribeToConditions()
    }
    // What came meanwhile is most likely newer than the answer, but needn't be: what a subscription starts with is
    // each source's last value, in an order of the server's own. Only another read says which it is.
    // By what they say: a display's mode can be an object, which is a new one each time it comes.
    // Once, which settles the order. Sources that keep saying different things would have it asked without end.
    if (!isSecond && JSON.stringify(this.conditions) !== JSON.stringify(answered))
      void this.askForConditions(socket, true)
  }

  private subscribeToConditions() {
    // A path a page already follows would come twice.
    const paths = [...CONDITIONS].filter((path) => !this.follows(SELF, [path]))
    if (!paths.length) return
    this.socket?.send(JSON.stringify({ context: SELF, subscribe: paths.map((path) => ({ path, policy: 'instant' })) }))
  }

  private subscribeToNotifications() {
    this.socket?.send(JSON.stringify({ context: SELF, subscribe: [{ path: 'notifications.*', policy: 'instant' }] }))
  }

  /** An instrument can take a while to repeat itself after a restart. What is still missing by now has ended. */
  private stopAwaiting() {
    this.addEnded(this.awaited)
    this.awaited = []
    this.notify()
  }

  /** The server repeats the last it heard of each, which for one that is over can say that someone acknowledged it. */
  private settleAwaited(over: ReturnType<typeof endedIn>) {
    const settled = this.awaited.filter(({ key }) => over.has(key))
    if (settled.length === 0) return
    this.awaited = this.awaited.filter(({ key }) => !over.has(key))
    this.addEnded(settled.filter(({ key }) => !over.get(key)!.isAcknowledged))
    this.notify()
  }

  private addEnded(gone: readonly BoatNotification[], endedAt?: number) {
    const before = this.ended
    this.ended = addEnded(before, gone, endedAt)
    const added = this.ended.filter((n) => !before.includes(n))
    // Not by the time each has, since a boat's computer can be days out until it has GPS.
    if (added.length > 0)
      setTimeout(() => {
        this.ended = this.ended.filter((n) => !added.includes(n))
        this.notify()
      }, KEPT_MS)
  }

  /** Takes these off this device's list of what ended. */
  forgetEnded(these: readonly EndedNotification[]) {
    const rows = these.map(rowOf)
    this.ended = this.ended.filter((n) => !rows.includes(rowOf(n)))
    this.notify()
  }

  private setNotified(next: ReadonlyMap<string, BoatNotification>) {
    if (next === this.notified) return
    this.notified = next
    this.notifications = inOrder(next.values())
    this.notify()
  }

  /**
   * Asks for what pages are reading and this connection doesn't follow yet. The server can only end every subscription
   * at once, so one that is no longer read goes on until nothing is.
   */
  private follow() {
    if (!this.vessels.readers) {
      clearInterval(this.forgetting)
      this.forgetting = undefined
    } else
      this.forgetting ??= setInterval(() => {
        // Nothing has been asked for yet, so an empty list would say there are none.
        if (this.vessels.data) this.vessels.redraw()
      }, FORGET_EVERY_MS)
    if (this.state !== 'open') return
    const wanted = new Map<string, typeof ALL | readonly string[]>()
    for (const feed of this.feeds.values()) if (feed.wanted) wanted.set(feed.context, feed.wanted)
    if (this.vessels.readers) wanted.set(LIST, ALL)
    const had = new Map(this.followed)
    // Asking for everything on top of some paths would send those twice, and the server can't end the wider one alone.
    const startsOver = [...wanted].some(([name, paths]) => had.has(name) && (had.get(name) === ALL) !== (paths === ALL))
    if ((!wanted.size && had.size) || startsOver) {
      // The only unsubscribe the server accepts for data. Anything else ends the connection.
      this.socket?.send(JSON.stringify({ context: '*', unsubscribe: [{ path: '*' }] }))
      if (startsOver) {
        // What is still wanted is asked for again below. The rest is no longer kept current.
        for (const name of had.keys()) {
          if (wanted.has(name)) continue
          if (name === LIST) this.vessels.dropped()
          else this.feeds.get(name)?.unfollow()
        }
        this.followed = new Map()
      } else this.unfollow()
      // It ends every subscription, so the one the colors rely on starts again.
      if (this.followsConditions === this.socket) this.subscribeToConditions()
      this.subscribeToNotifications()
    }
    for (const [name, paths] of wanted) {
      const followed = this.followed.get(name)
      if (followed === ALL) continue
      const missing = paths === ALL ? [] : paths.filter((path) => !followed?.has(path))
      if (followed && !missing.length) continue
      this.followed.set(name, paths === ALL ? ALL : new Set([...(followed ?? []), ...missing]))
      // Every update, as it happens. The server's ways to send fewer each lose something: a minimum period drops the
      // last reading of a burst, and a fixed period drops a reading that comes just before a change to its metadata.
      const rows = (
        paths === ALL ? (name === LIST ? LISTED_PATHS : ['*']) : missing.filter((path) => !this.isCondition(name, path))
      ).map((path) => ({ path, policy: 'instant' }))
      if (rows.length) this.socket?.send(JSON.stringify({ context: name === LIST ? '*' : name, subscribe: rows }))
      if (name === LIST) {
        // What starts over is sent again by the server, to the list that is here.
        if (had.has(LIST)) continue
        this.listed = new Map()
        // Soon even if nothing comes, because the server says nothing when there are no others.
        this.settling = setTimeout(() => this.vessels.arrived(), DATA_REDRAW_MS)
        continue
      }
      // Fewer paths than before were all current already.
      if (had.get(name) === ALL) continue
      const feed = this.feeds.get(name)!
      feed.isFollowed = true
      // More than before: what was not kept current is as old as the tree it came from, until the tree is read again.
      feed.live.dropped()
      // A tree from the last time it was followed can hold values the server has let go of, and changes don't say so.
      // One being read now is new enough.
      void this.client?.invalidateQueries({ queryKey: queries.vesselData(name).queryKey }, { cancelRefetch: false })
    }
    for (const feed of this.feeds.values()) {
      const isPart = Array.isArray(wanted.get(feed.context))
      const timer = this.rereading.get(feed.context)
      if (isPart && !timer)
        this.rereading.set(
          feed.context,
          setInterval(() => void this.reread(feed), REREAD_MS)
        )
      else if (!isPart && timer) this.stopRereading(feed.context)
    }
  }

  /** Whether the subscription the colors rely on already sends this path of your own boat. */
  private isCondition(context: string, path: string) {
    return context === SELF && this.followsConditions === this.socket && CONDITIONS.has(path)
  }

  /** Whether the server has been asked to keep these paths of a vessel current. */
  follows(context: string, paths: readonly string[]) {
    const followed = this.followed.get(context)
    return followed === ALL || (!!followed && paths.every((path) => followed.has(path)))
  }

  /**
   * Reads a vessel's whole tree again, for the pages that keep only some of its paths current. Not as a query's fetch,
   * which would say the data is being read anew: what a page shows stays current throughout.
   */
  private async reread(feed: Feed) {
    const query = queries.vesselData(feed.context)
    const { socket } = this
    // An answer for whoever was signed in when it was asked isn't for the next person, and one that comes after
    // everything was asked for is older than what is here.
    const isWanted = () => this.socket === socket && this.rereading.has(feed.context)
    try {
      const tree = await feed.rereadFrom(query.read, isWanted)
      // Pages get the tree they read from the query. One that was removed belonged to whoever signed out.
      if (tree && this.client?.getQueryState(query.queryKey)) this.client.setQueryData(query.queryKey, tree)
    } catch {
      // The next one may get through. With the server away, the connection says so.
    }
  }

  private stopRereading(context: string) {
    clearInterval(this.rereading.get(context))
    this.rereading.delete(context)
  }

  private unfollow() {
    this.followed = new Map()
    for (const context of this.rereading.keys()) this.stopRereading(context)
    clearTimeout(this.settling)
    this.vessels.dropped()
    for (const feed of this.feeds.values()) feed.unfollow()
  }

  readonly subscribe = (notify: () => void) => {
    this.listeners.add(notify)
    return () => this.listeners.delete(notify)
  }

  private set(state: ConnectionState) {
    this.state = state
    this.notify()
  }
  private notify() {
    for (const listener of this.listeners) listener()
  }
}

export const connection = new Connection()
export const useConnectionState = () => useSyncExternalStore(connection.subscribe, () => connection.state)
export const useServerLog = () => useSyncExternalStore(connection.readLog, () => connection.log)
const useLive = <T>(live: Live<T>) => ({
  data: useSyncExternalStore(live.read, () => live.data),
  isCurrent: useSyncExternalStore(live.read, () => live.isCurrent)
})
/**
 * A vessel's data, all of it kept current, or only `paths` for a page that shows no more than those. An empty list
 * keeps nothing current. `isCurrent` is about what was asked for: with `paths`, it says nothing of the rest.
 */
export function useLiveData(context: string, paths?: readonly string[]) {
  const feed = connection.feed(context)
  // As text, so a list that is made again with the same paths in it reads on.
  const asked = paths && [...new Set(paths)].sort().join('\n')
  const [read, isCurrent] = useMemo(() => {
    if (asked === undefined) return [feed.live.read, () => feed.live.isCurrent]
    const list = asked ? asked.split('\n') : []
    // Paths that are new to a page are asked for after it is drawn with them, and are as old as the tree until then.
    return [feed.reading(list), () => feed.live.isCurrent && connection.follows(context, list)]
  }, [feed, context, asked])
  return { data: useSyncExternalStore(read, () => feed.live.data), isCurrent: useSyncExternalStore(read, isCurrent) }
}
/** Everything Signal K hears besides your own boat. The data is undefined until it has answered. */
export const useVessels = () => useLive(connection.vessels)
export const useConnectionOpens = () => useSyncExternalStore(connection.subscribe, () => connection.opens)
/** False until the notifications the boat already had have come. */
export const useHasBoatNotifications = () =>
  useSyncExternalStore(connection.subscribe, () => connection.hasNotifications)
/** Whether the list has everything the boat has now. False again after the connection was lost, until it comes. */
export const useIsBoatUpToDate = () => useSyncExternalStore(connection.subscribe, () => connection.isUpToDate)
/** What on the boat needs someone, each with what its headline takes from the metadata of the value it's about. */
export const useBoatNotifications = () =>
  useNamed(useSyncExternalStore(connection.subscribe, () => connection.notifications))
/** What ended before anyone acknowledged it, since this page opened. */
export const useEndedNotifications = () => useNamed(useSyncExternalStore(connection.subscribe, () => connection.ended))
function useNamed<T extends BoatNotification>(notifications: readonly T[]): readonly T[] {
  const subjects = useMemo(() => [...new Set(notifications.filter(needsMeta).map(subjectOf))], [notifications])
  const metas = useQueries({ queries: subjects.map(queries.valueMeta), combine: dataOf })
  // The same list until something in it changes.
  return useMemo(() => {
    if (!metas.some(Boolean)) return notifications
    const metaOf = new Map(subjects.map((subject, index) => [subject, metas[index]]))
    return notifications.map((n) => {
      const meta = needsMeta(n) && metaOf.get(subjectOf(n))
      if (!meta) return n
      // Signal K stores whatever it is given.
      const name = typeof meta.displayName === 'string' ? meta.displayName.trim() : ''
      return { ...n, name: name || undefined, sentence: limitSentence(n, meta) }
    })
  }, [notifications, subjects, metas])
}
const dataOf = <T>(results: { data: T }[]) => results.map(({ data }) => data)
