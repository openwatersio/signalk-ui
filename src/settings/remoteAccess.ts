import type { Connection } from '@/server/types'
import type { ConnectionForm } from './connections'

/** Another Signal K server, as the server's requests to it want it. */
export interface Remote {
  host: string
  port: number | string
  useTLS: boolean
  selfsignedcert?: boolean
}

/** Only these two send what lets them in, and only with an address is there a server to ask. */
export function remoteOf({ type, kind, host, port, selfsignedcert }: ConnectionForm): Remote | undefined {
  if (type !== 'SignalK' || !isWebSocket(kind) || !host || !port) return
  return {
    host: String(host),
    port: port as number,
    useTLS: kind === 'wss',
    ...(selfsignedcert !== undefined && { selfsignedcert: !!selfsignedcert })
  }
}

export const isWebSocket = (kind: unknown) => kind === 'ws' || kind === 'wss'
export const tokenOf = (c: Connection) => (c.options?.token as string | undefined) || undefined

/** The other server drops a request after an hour, or a quarter of one more. */
const EXPIRES_MS = 75 * 60_000

export interface RemoteRequest {
  id: string
  at: number
}

/** Kept in the browser, so the answer is found whenever someone comes back. By address, since a connection can be renamed. */
const keyOf = ({ host, port }: Remote) => `signalk-ui.access.${host}:${port}`

export function readAsked(remote: Remote): RemoteRequest | undefined {
  try {
    const asked = JSON.parse(localStorage.getItem(keyOf(remote)) ?? 'null') as RemoteRequest | null
    return asked ?? undefined
  } catch {
    return undefined
  }
}

export function saveAsked(remote: Remote, asked?: RemoteRequest) {
  try {
    if (asked) localStorage.setItem(keyOf(remote), JSON.stringify(asked))
    else localStorage.removeItem(keyOf(remote))
  } catch {
    // Without storage, it waits only while the page is open.
  }
}

export interface AccessReply {
  state: string
  requestId?: string
  error?: string
  accessRequest?: { permission?: string; token?: string }
}

export type Answer = { is: 'pending' } | { is: 'approved'; token: string } | { is: 'denied' } | { is: 'expired' }

/** A request the other server no longer knows looks like one that couldn't be sent, so only time tells that it is gone. */
export function answerOf({ state, accessRequest }: AccessReply, { at }: RemoteRequest, now = Date.now()): Answer {
  if (state === 'COMPLETED') {
    if (accessRequest?.token) return { is: 'approved', token: accessRequest.token }
    return { is: accessRequest?.permission === 'DENIED' ? 'denied' : 'expired' }
  }
  return { is: state !== 'PENDING' && now - at > EXPIRES_MS ? 'expired' : 'pending' }
}
