import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { request } from '@playwright/test'
import { NMEA0183_PORT, SERVER_PORT, SERVER_URL, TCP_STREAM_PORT, WORKER } from './ports'

const HOME = '.signalk/test'
const SEARCHES = path.resolve(HOME, 'npm-searches')
/** Lists the searches npm would not answer. */
const REFUSED = path.resolve(HOME, 'npm-refused.log')
const TEMPLATE = `${HOME}/template`
/** Where the packages are that every server starts with: this plugin, those Signal K comes with, and Signal K itself. */
const STARTS_WITH = [
  `${TEMPLATE}/config/node_modules`,
  '.signalk/server/lib/node_modules/signalk-server/node_modules',
  '.signalk/server/lib/node_modules'
]

/** Outside `test-results`, which CI uploads when a test fails. */
export const BUILD = `${HOME}/build`
/** The admin's session on this worker's server. */
export const SIGNED_IN = `${HOME}/signed-in-${WORKER}.json`
/** What this worker's server has saved of its settings. */
export const SETTINGS = `${HOME}/${WORKER}/config/settings.json`

/** Fails if any of these ports is taken, since whatever has it could be mistaken for a test server and changed by the tests. */
export async function claim(ports: number[]) {
  for (const port of ports)
    // macOS lets a server listen on every address while another has the same port on one of them, and `localhost` then reaches the other.
    for (const host of ['::', '::1', '0.0.0.0', '127.0.0.1']) {
      const probe = createServer().listen(port, host)
      try {
        await once(probe, 'listening')
      } catch (cause) {
        // A machine without IPv6 has nothing listening there either.
        if (['EADDRNOTAVAIL', 'EAFNOSUPPORT'].includes((cause as NodeJS.ErrnoException).code ?? '')) continue
        throw new Error(
          `Port ${port} is taken. If the browser tests aren't already running in this checkout, choose other ports with E2E_PORT_SLOT.`,
          { cause }
        )
      }
      probe.close()
      await once(probe, 'close')
    }
}

/** Starts a Signal K server on this worker's ports, and waits until it takes the admin's password. */
async function start(home: string, log: string, timeout: number) {
  const deadline = Date.now() + timeout
  fs.mkdirSync('test-results', { recursive: true })
  const output = fs.openSync(log, 'a')
  const server = spawn(process.execPath, ['scripts/server.mjs'], {
    // The channel closes if this process dies, which tells the server to stop.
    stdio: ['ignore', output, output, 'ipc'],
    env: {
      ...process.env,
      PORT: String(SERVER_PORT),
      NMEA0183PORT: String(NMEA0183_PORT),
      TCPSTREAMPORT: String(TCP_STREAM_PORT),
      SIGNALK_DEV_DIR: home,
      SIGNALK_DEV_PLUGINS: path.resolve('test/switch-plugin'),
      NPM_SEARCHES: SEARCHES,
      NPM_REFUSED: REFUSED,
      NPM_STARTS_WITH: JSON.stringify(STARTS_WITH.map((folder) => path.resolve(folder))),
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import ${pathToFileURL(path.resolve('test/npm-search.mjs'))}`
    }
  })
  fs.closeSync(output)
  const running = () => server.exitCode === null && server.signalCode === null
  const stop = async () => {
    if (!running()) return
    const exited = once(server, 'exit')
    server.kill('SIGTERM')
    // It can't hear that while it installs Signal K. Longer than it gives Signal K to shut down.
    const kill = setTimeout(() => server.kill('SIGKILL'), 15_000)
    await exited
    clearTimeout(kill)
  }
  const api = await request.newContext({ baseURL: SERVER_URL })
  try {
    const signedIn = async () => {
      const login = await api
        .post('/signalk/v1/auth/login', { data: { username: 'admin', password: 'admin' } })
        .catch(() => undefined)
      return login?.ok()
    }
    // The password works a moment before the server has saved it.
    while (!(await signedIn()) || !fs.existsSync(`${home}/config/security.json`)) {
      if (!running()) throw new Error(`The Signal K server stopped. Its log is in ${log}`)
      if (Date.now() > deadline) throw new Error(`The Signal K server did not get ready. Its log is in ${log}`)
      await sleep(100)
    }
    return { stop, api }
  } catch (error) {
    await api.dispose()
    await stop()
    throw error
  }
}

/** Makes the config every worker's server starts from, with security already on, and asks npm for the catalog once. */
export async function prepare() {
  const log = 'test-results/server-setup.log'
  // The first server restarts by itself after it turns security on, at a moment that can cut off a request, so the catalog is asked of a second one.
  // The time limit is long enough to install Signal K.
  const first = await start(TEMPLATE, log, 300_000)
  await first.api.dispose()
  await first.stop()
  for (const folder of STARTS_WITH)
    if (!fs.existsSync(folder)) throw new Error(`Signal K keeps no packages in ${folder}, so npm's updates would show`)
  fs.rmSync(REFUSED, { force: true })
  const { stop, api } = await start(TEMPLATE, log, 45_000)
  try {
    const store = await (await api.get('/skServer/appstore/available/', { timeout: 180_000 })).json()
    if (fs.existsSync(REFUSED))
      throw new Error(`npm refused to search for plugins:\n${fs.readFileSync(REFUSED, 'utf8')}`)
    if (!store.available?.length) throw new Error('npm returned no plugins, which the browser tests need')
  } finally {
    await api.dispose()
    await stop()
  }
}

/** Clears what the run before left. */
export const clear = () => fs.rmSync(HOME, { recursive: true, force: true })

/** Starts this worker's own server, from a clean copy of the prepared config. */
export async function startServer() {
  await claim([SERVER_PORT, NMEA0183_PORT, TCP_STREAM_PORT])
  const home = `${HOME}/${WORKER}`
  fs.rmSync(home, { recursive: true, force: true })
  fs.cpSync(TEMPLATE, home, { recursive: true, verbatimSymlinks: true })
  const { stop, api } = await start(home, `test-results/server-${WORKER}.log`, 45_000)
  await api.dispose()
  return stop
}
