import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { applyDelta, flatten, type Item, type Meta } from '@/data/model'
import { queries } from './queries'
import type {
  AccessRequest,
  DebugSettings,
  HistoryProviders,
  LogLine,
  RestoreStatus,
  Statistics,
  Status,
  Store
} from './types'

export type ConnectionState = 'connecting' | 'open' | 'lost'
interface ServerMessage {
  type?: string
  data?: unknown
  updates?: Parameters<typeof applyDelta>[1]['updates']
}

const RETRY_MS = 2000
/** The catalog can be slow to answer without the internet. */
const REFRESH_LIMIT_MS = 5000
/** A computer that is starting up can leave an attempt hanging for over a minute. */
const ATTEMPT_LIMIT_MS = 5000
const LOG_LINES = 1000
/** Live data redraws at most this often, however fast it arrives. */
const DATA_REDRAW_MS = 500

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
  log: readonly LogLine[] = []
  private dataReaders = 0
  private dataListeners = new Set<() => void>()
  private dataRedraw?: ReturnType<typeof setTimeout>
  private items = new Map<string, Item>()
  /** The boat's data, kept current while a page is reading it. */
  data: readonly Item[] = []

  /** Open it after signing in: the server decides what a connection may see when it opens. */
  start(client: QueryClient) {
    this.client = client
    this.state = 'connecting'
    // What the last person could see isn't for the next one.
    this.items = new Map()
    this.data = []
    this.open()
    return () => {
      clearTimeout(this.retry)
      const socket = this.socket
      this.socket = undefined
      socket?.close()
    }
  }

  private open() {
    const url = new URL('/signalk/v1/stream?subscribe=none&serverevents=all', location.href)
    url.protocol = url.protocol.replace('http', 'ws')
    const socket = new WebSocket(url)
    this.socket = socket
    const limit = setTimeout(() => socket.close(), ATTEMPT_LIMIT_MS)
    socket.onopen = () => {
      clearTimeout(limit)
      const wasLost = this.state === 'lost'
      this.set('open')
      if (wasLost) void this.refresh(socket)
      if (this.logReaders) this.askForLog()
      if (this.dataReaders) this.askForData()
    }
    socket.onmessage = (message: MessageEvent<string>) => {
      if (this.socket === socket) this.receive(JSON.parse(message.data) as ServerMessage)
    }
    socket.onclose = () => {
      clearTimeout(limit)
      if (this.socket !== socket) return
      this.set('lost')
      this.retry = setTimeout(() => this.open(), RETRY_MS)
    }
  }

  /** The server only counts as back once the pages are current, so nothing moves just as someone goes to use it. */
  private async refresh(socket: WebSocket) {
    await Promise.race([
      this.client?.invalidateQueries(),
      new Promise((resolve) => setTimeout(resolve, REFRESH_LIMIT_MS))
    ])
    if (this.socket !== socket || this.state !== 'open') return
    this.returns++
    this.notify()
  }

  private receive(message: ServerMessage) {
    // The server also sends warnings as plain text.
    if (typeof message !== 'object' || message === null) return
    if ('updates' in message) {
      if (this.dataReaders && applyDelta(this.items, message)) this.redrawData()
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
      case 'RESTORESTATUS':
        client.setQueryData(queries.restore.queryKey, data as RestoreStatus)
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

  /** The server sends its recent log, then each new line. It only does so while a page is showing it. */
  private askForLog() {
    this.log = []
    this.socket?.send(JSON.stringify({ context: 'vessels.self', subscribe: [{ path: 'log' }] }))
  }

  readonly readLog = (notify: () => void) => {
    const stop = this.subscribe(notify)
    if (this.logReaders++ === 0 && this.state === 'open') this.askForLog()
    return () => {
      stop()
      if (--this.logReaders === 0 && this.state === 'open')
        this.socket?.send(JSON.stringify({ context: 'vessels.self', unsubscribe: [{ path: 'log' }] }))
    }
  }

  /** Starts over from the server's whole tree, which also brings each item's description and units. */
  loadData(tree: Record<string, unknown>) {
    this.items = new Map(flatten(tree).map((item) => [item.path, item]))
    this.data = [...this.items.values()]
    for (const listener of this.dataListeners) listener()
  }

  /** Replaces one value's metadata, such as after saving its settings. A meta update from the server only adds fields. */
  setMeta(path: string, meta: Meta) {
    const item = this.items.get(path)
    if (!item) return
    this.items.set(path, { ...item, meta })
    this.data = [...this.items.values()]
    for (const listener of this.dataListeners) listener()
  }

  private askForData() {
    this.socket?.send(
      JSON.stringify({
        context: 'vessels.self',
        // Every update, as it happens. A period would resend old values, which hides a source that has stopped, and a
        // minimum period applies to the whole stream, which drops most paths.
        subscribe: [{ path: '*', policy: 'instant' }]
      })
    )
  }

  private redrawData() {
    if (this.dataRedraw) return
    this.dataRedraw = setTimeout(() => {
      this.dataRedraw = undefined
      this.data = [...this.items.values()]
      for (const listener of this.dataListeners) listener()
    }, DATA_REDRAW_MS)
  }

  readonly readData = (notify: () => void) => {
    this.dataListeners.add(notify)
    if (this.dataReaders++ === 0 && this.state === 'open') this.askForData()
    return () => {
      this.dataListeners.delete(notify)
      if (--this.dataReaders === 0 && this.state === 'open')
        // The only unsubscribe the server accepts for data. Anything else ends the connection.
        this.socket?.send(JSON.stringify({ context: '*', unsubscribe: [{ path: '*' }] }))
    }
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
export const useLiveData = () => useSyncExternalStore(connection.readData, () => connection.data)
