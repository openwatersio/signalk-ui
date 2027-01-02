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

/** Another address is another server, which has its own requests and tokens. */
export const addressOf = ({ host, port, useTLS }: Remote) => `${useTLS ? 'wss' : 'ws'}://${host}:${port}`

/** Kept in the browser, so the answer is found whenever someone comes back. Each connection waits for its own. */
const keyOf = (id: string, remote: Remote) => `signalk-ui.access.${id}@${addressOf(remote)}`

export function readAsked(id: string, remote: Remote): RemoteRequest | undefined {
  try {
    const asked = JSON.parse(localStorage.getItem(keyOf(id, remote)) ?? 'null') as Partial<RemoteRequest> | null
    if (typeof asked?.id === 'string' && typeof asked.at === 'number') return { id: asked.id, at: asked.at }
  } catch {
    // It can't be read, so there is nothing to wait for.
  }
}

export function saveAsked(id: string, remote: Remote, asked?: RemoteRequest) {
  try {
    if (asked) localStorage.setItem(keyOf(id, remote), JSON.stringify(asked))
    else localStorage.removeItem(keyOf(id, remote))
  } catch {
    // Without storage, it waits only while the page is open.
  }
}

/** Keeps waiting under the new name of a connection that was renamed. */
export function moveAsked(from: string, to: string, remote?: Remote) {
  const asked = remote && readAsked(from, remote)
  if (!asked) return
  saveAsked(to, remote, asked)
  saveAsked(from, remote)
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
    if (accessRequest?.permission === 'APPROVED' && accessRequest.token)
      return { is: 'approved', token: accessRequest.token }
    return { is: accessRequest?.permission === 'DENIED' ? 'denied' : 'expired' }
  }
  return { is: state !== 'PENDING' && now - at > EXPIRES_MS ? 'expired' : 'pending' }
}
