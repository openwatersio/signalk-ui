import { afterEach, describe, expect, it, vi } from 'vitest'
import { NOT_AN_ANSWER, request, ServerError } from './http'

afterEach(() => vi.unstubAllGlobals())
const answers = (body: string, init?: ResponseInit) => vi.stubGlobal('fetch', async () => new Response(body, init))

describe('request', () => {
  it('gives what Signal K answered, as data or as plain text', async () => {
    answers('[{"id":"a"}]')
    expect(await request('/skServer/plugins')).toEqual([{ id: 'a' }])
    answers('Restarting...')
    expect(await request('/skServer/restart', { method: 'PUT' })).toBe('Restarting...')
    // Text that only has a tag in it is still text.
    answers('<b>saved</b>')
    expect(await request('/skServer/security/config')).toBe('<b>saved</b>')
    // A value that Signal K has stored is what it is, even when it looks like a page.
    answers('"<html> Bay"')
    expect(await request('/signalk/v1/api/vessels/self/name')).toBe('<html> Bay')
  })

  it.each([
    '<!DOCTYPE html><html><body>Sign in</body></html>',
    '\n  <!doctype html>\n<title>Sign in</title>',
    '<html lang="en"><head></head></html>',
    '<HTML><BODY>Login</BODY></HTML>',
    '<!-- gateway -->\n<!DOCTYPE html><html><title>Sign in</title></html>',
    '<?xml version="1.0"?>\n<!DOCTYPE html><html></html>',
    '<head><meta http-equiv="refresh" content="0;url=/login"></head>',
    '<script>location = "/login"</script>'
  ])('fails a read that a web page answered in place of Signal K', async (page) => {
    answers(page, { status: 200, headers: { 'Content-Type': 'text/html' } })
    const failed = await request('/skServer/plugins').catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(ServerError)
    expect((failed as ServerError).message).toBe(NOT_AN_ANSWER)
    expect((failed as ServerError).status).toBe(200)
  })

  it('reads past any number of comments without slowing down', async () => {
    const comments = '<!-- a -->\n'.repeat(5000)
    answers(`${comments}<div>not a page that is known</div>`)
    const before = performance.now()
    expect(await request('/skServer/plugins')).toContain('<div>')
    expect(performance.now() - before).toBeLessThan(1000)
    answers(`${comments}<html></html>`)
    await expect(request('/skServer/plugins')).rejects.toMatchObject({ message: NOT_AN_ANSWER })
    // A comment that never ends isn't a page.
    answers('<!-- <html>')
    expect(await request('/skServer/plugins')).toBe('<!-- <html>')
  })

  it('says what Signal K said when it refuses', async () => {
    answers('<!DOCTYPE html><html><body><pre>Cannot GET /x</pre></body></html>', {
      status: 404,
      statusText: 'Not Found'
    })
    await expect(request('/x')).rejects.toMatchObject({ status: 404, message: 'Not Found' })
  })
})
