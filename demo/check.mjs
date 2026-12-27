// Checks that the demo at an address serves the UI in dist/, and reaches Signal K through it.
// Usage: node demo/check.mjs https://signalk-ui-demo.example.workers.dev
import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'

const demo = process.argv[2]
const LIMIT_MS = 60_000
const get = (path, headers) => fetch(new URL(path, demo), { headers, signal: AbortSignal.timeout(10_000) })

const built = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')
const script = /src="\.\/(assets\/[^"]+\.js)"/.exec(built)?.[1]
if (!script) throw new Error('dist/index.html loads no script')

const checks = {
  'serves this build': async () => (await (await get('/')).text()) === built,
  'serves its script': async () => (await get(`/ui/${script}`)).headers.get('content-type')?.includes('javascript'),
  'lists the photos': async () => (await (await get('/signalk-ui/backgrounds')).json()).photos.length > 0,
  'reads from Signal K': async () => 'name' in (await (await get('/skServer/vessel')).json()),
  'signs visitors in': async () => {
    const cookies = (await get('/skServer/loginStatus')).headers.getSetCookie().map((each) => each.split(';')[0])
    const again = await get('/skServer/loginStatus', { cookie: cookies.join('; ') })
    // New cookies would mean that Signal K didn't know the first ones.
    return cookies.length > 0 && !again.headers.getSetCookie().length && (await again.json()).status === 'loggedIn'
  },
  'hears from Signal K': () =>
    new Promise((resolve, reject) => {
      const socket = new WebSocket(new URL('/signalk/v1/stream?subscribe=none', demo).href.replace(/^http/, 'ws'))
      const limit = setTimeout(() => finish(reject, new Error('no greeting')), 10_000)
      const finish = (settle, value) => {
        clearTimeout(limit)
        socket.close()
        settle(value)
      }
      socket.onmessage = ({ data }) => finish(resolve, data)
      socket.onerror = () => finish(reject, new Error('no connection'))
    }).then((greeting) => 'self' in JSON.parse(greeting))
}

// A new version takes a few seconds to reach every Cloudflare location.
const until = Date.now() + LIMIT_MS
const passes = async (check) => {
  for (;;) {
    const problem = await check().then(
      (isRight) => (isRight ? undefined : 'wrong answer'),
      (error) => error.message
    )
    if (!problem || Date.now() > until) return problem
    await wait(2000)
  }
}

await Promise.all(
  Object.entries(checks).map(async ([name, check]) => {
    const problem = await passes(check)
    console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`)
    if (problem) process.exitCode = 1
  })
)
