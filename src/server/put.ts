import { request, ServerError } from './http'

/** What Signal K says of a write: done, or still going with an address to ask again. */
interface Reply {
  state?: string
  statusCode?: number
  message?: string
  href?: string
}

/** How long to leave it before asking how a write that is still going went. */
export const ASK_AGAIN_MS = 1000

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason as Error)
    })
  })

/**
 * Writes a value to one of the boat's own paths, and comes back when whatever takes the write says it is done. Signal K
 * answers at once where it can, and otherwise with the address of the request, which is asked until it is over. One
 * that failed throws with what Signal K said about it.
 */
export async function putValue(path: string, value: unknown, signal?: AbortSignal): Promise<void> {
  const address = `/signalk/v1/api/vessels/self/${path.split('.').map(encodeURIComponent).join('/')}`
  let reply = await request<Reply>(address, { method: 'PUT', body: { value }, signal })
  while (reply.state === 'PENDING' && reply.href) {
    await pause(ASK_AGAIN_MS, signal)
    reply = await request<Reply>(reply.href, { signal })
  }
  const { statusCode = 200, message } = reply
  // Whatever took the write doesn't always say why it failed.
  if (statusCode >= 400) throw new ServerError(statusCode, message ?? '')
}
