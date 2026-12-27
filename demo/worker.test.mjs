// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker from './worker.mjs'

const DEMO = 'https://signalk-ui-demo.example.workers.dev'
const ask = (path, init) => worker.fetch(new Request(DEMO + path, init))
const sent = () => {
  const [target, init] = fetch.mock.calls[0]
  return { url: target.url ?? target, request: target, init }
}

beforeEach(() =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('from the server'))
  )
)
afterEach(() => vi.unstubAllGlobals())

it('opens the UI', async () => {
  const response = await ask('/')
  expect(response.status).toBe(302)
  expect(response.headers.get('location')).toBe(`${DEMO}/ui/`)
})

it('passes everything else to the demo server as it came', async () => {
  const response = await ask('/signalk/v1/auth/login?a=b%20c', {
    method: 'POST',
    headers: { cookie: 'JAUTHENTICATION=x' },
    body: '{"username":"demo"}'
  })
  expect(await response.text()).toBe('from the server')
  const { url, request, init } = sent()
  expect(url).toBe('https://demo.signalk.org/signalk/v1/auth/login?a=b%20c')
  expect(request.method).toBe('POST')
  expect(request.headers.get('cookie')).toBe('JAUTHENTICATION=x')
  expect(await request.text()).toBe('{"username":"demo"}')
  // The browser has to follow a redirect itself, or the page's address would be wrong.
  expect(init.redirect).toBe('manual')
})

it('reaches no other server, whatever the path', async () => {
  for (const path of ['//example.com/', '/\\example.com/', '/@example.com', '/https://example.com/']) {
    fetch.mockClear()
    await ask(path)
    expect(new URL(sent().url).host, path).toBe('demo.signalk.org')
  }
})

it('keeps the port it runs on locally to itself', async () => {
  await worker.fetch(new Request('http://localhost:8787/signalk'))
  expect(sent().url).toBe('https://demo.signalk.org/signalk')
})

it('lists the photos without where they come from', async () => {
  const { photos } = await (await ask('/signalk-ui/backgrounds')).json()
  expect(photos.length).toBeGreaterThan(0)
  expect(photos.every((photo) => !photo.kept && !('src' in photo))).toBe(true)
  expect(fetch).not.toHaveBeenCalled()
})

it('sends the browser to Pexels for a photo, in the size asked for', async () => {
  const { photos } = await (await ask('/signalk-ui/backgrounds')).json()
  const source = async (file) => {
    const response = await ask(`/signalk-ui/backgrounds/${file}`)
    expect(response.status).toBe(302)
    return response.headers.get('location')
  }
  expect(await source(`${photos[0].id}.jpg`)).toMatch(/^https:\/\/images\.pexels\.com\/.*w=2400$/)
  expect(await source(`${photos[0].id}.small.jpg`)).toMatch(/^https:\/\/images\.pexels\.com\/.*w=480$/)
  expect(fetch).not.toHaveBeenCalled()
})
