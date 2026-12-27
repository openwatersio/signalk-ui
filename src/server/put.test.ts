import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOT_AN_ANSWER } from './http'
import { ASK_AGAIN_AT_MOST_MS, ASK_AGAIN_MS, putValue } from './put'

const PATH = 'electrical.switches.anchorLight.state'
const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Answers each request with the next reply, and keeps what was asked. */
function answers(...replies: Response[]) {
  const asked: { url: string; method?: string; body?: unknown }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    asked.push({ url, method: init.method, body: init.body && JSON.parse(init.body as string) })
    return replies.shift()!
  })
  return asked
}

describe('putValue', () => {
  it('writes the value to the path on the boat itself', async () => {
    const asked = answers(json({ state: 'COMPLETED', statusCode: 200 }))
    await putValue(PATH, true)
    expect(asked).toEqual([
      {
        url: '/signalk/v1/api/vessels/self/electrical/switches/anchorLight/state',
        method: 'PUT',
        body: { value: true }
      }
    ])
  })

  it('asks how a write that is still going went, until it is over', async () => {
    const href = '/signalk/v1/requests/abc'
    const asked = answers(
      json({ state: 'PENDING', statusCode: 202, href }, 202),
      json({ state: 'PENDING', statusCode: 202, href }),
      json({ state: 'COMPLETED', statusCode: 200, href })
    )
    const done = putValue(PATH, true)
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS - 1)
    expect(asked).toHaveLength(1)
    // Less often each time.
    await vi.advanceTimersByTimeAsync(1 + 2 * ASK_AGAIN_MS - 1)
    expect(asked).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    await done
    expect(asked.slice(1).map(({ url, method }) => [url, method])).toEqual([
      [href, 'GET'],
      [href, 'GET']
    ])
  })

  it('fails with what Signal K says when nothing takes the write', async () => {
    answers(json({ state: 'COMPLETED', statusCode: 405, message: `PUT not supported for ${PATH}` }, 405))
    await expect(putValue(PATH, true)).rejects.toMatchObject({
      status: 405,
      message: `PUT not supported for ${PATH}`
    })
  })

  it('fails when a write that was still going ends badly, with or without a reason', async () => {
    const href = '/signalk/v1/requests/abc'
    answers(
      json({ state: 'PENDING', statusCode: 202, href }, 202),
      json({ state: 'COMPLETED', statusCode: 502, message: 'The relay did not answer', href })
    )
    const failed = putValue(PATH, true).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS)
    expect(await failed).toMatchObject({ status: 502, message: 'The relay did not answer' })
    answers(json({ state: 'PENDING', statusCode: 202, href }, 202), json({ state: 'COMPLETED', statusCode: 502, href }))
    const silent = putValue(PATH, true).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS)
    expect(await silent).toMatchObject({ status: 502, message: '' })
  })

  it('names the source the write is for, when one was chosen', async () => {
    const asked = answers(json({ state: 'COMPLETED', statusCode: 200 }))
    await putValue(PATH, false, 'relayB')
    expect(asked[0]!.body).toEqual({ value: false, source: 'relayB' })
  })

  it('never asks more than four times a minute, however long a write takes', async () => {
    const href = '/signalk/v1/requests/abc'
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url)
      return json({ state: 'PENDING', statusCode: 202, href }, 202)
    })
    const control = new AbortController()
    const going = putValue(PATH, true, undefined, control.signal).catch(() => undefined)
    await vi.advanceTimersByTimeAsync(31 * 1000)
    const before = asked.length
    await vi.advanceTimersByTimeAsync(4 * ASK_AGAIN_AT_MOST_MS)
    expect(asked.length - before).toBe(4)
    control.abort()
    await going
  })

  it.each([
    ['a web page', new Response('<!DOCTYPE html><html><body>Sign in</body></html>')],
    ['nothing about the write', json({})],
    ['an error of someone else’s', json({ error: 'relay unavailable' })],
    ['a write still going with nowhere to ask about it', json({ state: 'PENDING', statusCode: 202 }, 202)]
  ])('fails when the answer is %s', async (_, reply) => {
    answers(reply)
    await expect(putValue(PATH, true)).rejects.toMatchObject({ message: NOT_AN_ANSWER })
  })

  it('stops asking when nobody is waiting any more', async () => {
    const asked = answers(json({ state: 'PENDING', statusCode: 202, href: '/signalk/v1/requests/abc' }, 202))
    const control = new AbortController()
    const stopped = putValue(PATH, true, undefined, control.signal).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS / 2)
    control.abort()
    expect(await stopped).toBeInstanceOf(Error)
    await vi.advanceTimersByTimeAsync(5 * ASK_AGAIN_MS)
    expect(asked).toHaveLength(1)
  })
})
