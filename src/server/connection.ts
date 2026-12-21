import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { queries } from './queries'
import type { AccessRequest, DebugSettings, LogLine, RestoreStatus, Statistics, Status, Store } from './types'

export type ConnectionState = 'connecting' | 'open' | 'lost'
interface ServerMessage {
  type?: string
  data?: unknown
}

const RETRY_MS = 2000
/** The catalog can be slow to answer without the internet. */
const REFRESH_LIMIT_MS = 5000
/** A computer that is starting up can leave an attempt hanging for over a minute. */
const ATTEMPT_LIMIT_MS = 5000
const LOG_LINES = 1000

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

  /** Open it after signing in: the server decides what a connection may see when it opens. */
  start(client: QueryClient) {
    this.client = client
    this.state = 'connecting'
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

  private receive({ type, data }: ServerMessage) {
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
