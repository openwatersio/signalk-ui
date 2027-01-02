import { afterEach, describe, expect, it, vi } from 'vitest'
import { NOT_AN_ANSWER, request, ServerError } from './http'

afterEach(() => vi.unstubAllGlobals())
const JSON_TYPE = { 'Content-Type': 'application/json; charset=utf-8' }
// How Signal K labels a bare line of text, and how anything labels a page.
const HTML_TYPE = { 'Content-Type': 'text/html; charset=utf-8' }
const answers = (body: string, init?: ResponseInit) => vi.stubGlobal('fetch', async () => new Response(body, init))

describe('request', () => {
  it('gives what Signal K answered to a read', async () => {
    answers('[{"id":"a"}]', { headers: JSON_TYPE })
    expect(await request('/skServer/plugins')).toEqual([{ id: 'a' }])
    // A value that Signal K has stored is what it is, even when it looks like a page.
    answers('"<html> Bay"', { headers: JSON_TYPE })
    expect(await request('/signalk/v1/api/vessels/self/name')).toBe('<html> Bay')
  })

  it.each([
    [401, 'Unauthorized', {}, 'You’re signed out.'],
    [401, 'bad auth token', {}, 'You’re signed out.'],
    [
      401,
      "You do not have permission to view this resource, <a href='/admin/#/login'>Please Login</a>",
      {},
      'You don’t have permission.'
    ],
    [401, '{"message":"Invalid username/password"}', JSON_TYPE, 'Invalid username/password'],
    // What the newer APIs answer a change with, to someone signed in who may not make it and to someone who isn't.
    [403, '{"state":"FAILED","statusCode":403,"message":"Unauthorised"}', JSON_TYPE, 'You don’t have permission.'],
    [403, '{"message":"Unauthorized"}', JSON_TYPE, 'You don’t have permission.'],
    [403, 'Security already enabled', {}, 'Security already enabled'],
    [500, '{"message":"Unauthorized"}', JSON_TYPE, 'Unauthorized']
  ])('says a refusal with status %i and %s in words for a person', async (status, body, headers, said) => {
    answers(body, { status, headers })
    const failed = await request('/skServer/plugins').catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(ServerError)
    expect((failed as ServerError).status).toBe(status)
    expect((failed as ServerError).message).toBe(said)
  })

  it('gives the line of text that Signal K answers some saves with', async () => {
    answers('Connection updated', { headers: HTML_TYPE })
    expect(await request('/skServer/providers/a', { method: 'PUT', body: {} })).toBe('Connection updated')
  })

  it.each([
    ['a web page', '<!DOCTYPE html><html><body>Sign in</body></html>', HTML_TYPE],
    ['a page that opens with something else', '<div>Sign in</div>', HTML_TYPE],
    ['text', 'Please sign in', { 'Content-Type': 'text/plain' }],
    ['nothing that says what it is', '[]', undefined]
  ])('fails a read that was answered with %s', async (_, body, headers) => {
    vi.stubGlobal('fetch', async () => {
      const response = new Response(body, { status: 200, headers })
      if (!headers) response.headers.delete('Content-Type')
      return response
    })
    const failed = await request('/skServer/plugins').catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(ServerError)
    expect((failed as ServerError).message).toBe(NOT_AN_ANSWER)
    expect((failed as ServerError).status).toBe(200)
  })

  it('fails a save whose answer isn’t what Signal K says when it is done', async () => {
    const save = () =>
      request('/skServer/providers/a', { method: 'PUT', isAnswer: (data) => data === 'Connection updated' })
    answers('<!DOCTYPE html><html><body>Sign in</body></html>', { headers: HTML_TYPE })
    await expect(save()).rejects.toMatchObject({ status: 200, message: NOT_AN_ANSWER })
    answers('Connection updated', { headers: { 'Content-Type': 'text/plain' } })
    expect(await save()).toBe('Connection updated')
    answers('Unable to save to settings file', { status: 500 })
    await expect(save()).rejects.toMatchObject({ status: 500, message: 'Unable to save to settings file' })
  })

  it('says what Signal K said when it refuses', async () => {
    answers('<!DOCTYPE html><html><body><pre>Cannot GET /x</pre></body></html>', {
      status: 404,
      statusText: 'Not Found',
      headers: HTML_TYPE
    })
    await expect(request('/x')).rejects.toMatchObject({ status: 404, message: 'Not Found' })
  })
})
