import { NOT_AN_ANSWER, request, ServerError } from './http'

/** What Signal K says of a write: done, or still going with an address to ask again. */
interface Reply {
  state?: string
  statusCode?: number
  message?: string
  href?: string
}

/** How long to leave it before asking how a write that is still going went, and the longest that grows to. */
export const ASK_AGAIN_MS = 1000
export const ASK_AGAIN_AT_MOST_MS = 15_000

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(signal!.reason as Error)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal?.addEventListener('abort', stop, { once: true })
  })

/** A reply as Signal K gives one. Anything else came from something in between, and says nothing of the write. */
function read(reply: unknown): Reply {
  const { state, statusCode, href } = (reply && typeof reply === 'object' ? reply : {}) as Reply
  const isOver = state === 'COMPLETED' && typeof statusCode === 'number'
  if (!isOver && !(state === 'PENDING' && typeof href === 'string')) throw new ServerError(0, NOT_AN_ANSWER)
  return reply as Reply
}

/**
 * Writes a value to one of the boat's own paths, and comes back when whatever takes the write says it is done. Signal K
 * answers at once where it can, and otherwise with the address of the request, which is asked until it is over, less
 * and less often. One that failed throws with what Signal K said about it. No source is named: Signal K
 * knows whatever takes a write by a name of its own, which the source of a reading doesn't give.
 */
export async function putValue(path: string, value: unknown, signal?: AbortSignal): Promise<void> {
  const address = `/signalk/v1/api/vessels/self/${path.split('.').map(encodeURIComponent).join('/')}`
  let reply = read(await request(address, { method: 'PUT', body: { value }, signal }))
  for (let wait = ASK_AGAIN_MS; reply.state === 'PENDING'; wait = Math.min(2 * wait, ASK_AGAIN_AT_MOST_MS)) {
    await pause(wait, signal)
    reply = read(await request(reply.href!, { signal }))
  }
  // Whatever took the write doesn't always say why it failed.
  if (reply.statusCode! >= 400) throw new ServerError(reply.statusCode!, reply.message ?? '')
}
