#!/usr/bin/env node
// Measures what each page costs the browser while a busy boat streams to it: CPU time of the whole browser as a share
// of one core, and counts that don't depend on the machine. It builds this checkout, and starts a Signal K server of
// its own with the boat in scripts/perf/busy-boat. See docs/performance.md.
//
//   npm run perf
//   npm run perf -- home-24-widgets data --browser webkit --seconds 60
//   npm run perf -- home-24-widgets --renders             which React components render, and how often
//   npm run perf -- home-24-widgets --css '* { transition: none !important }'
//   npm run perf -- --ui http://localhost:4173/ui/        a UI someone else serves, in front of this script's server
//   npm run perf -- plugins --no-status                   without the boat's plugin saying how it is doing each second
//   npm run perf -- home-default --crew                   signed in as someone who isn't an admin
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { chromium, webkit } from '@playwright/test'
import { build, preview } from 'vite'

const SERVER_PORT = 3391
const UI_PORT = 3392
const SERVER = `http://localhost:${SERVER_PORT}`
const HOME = '.signalk/perf'
/** How long a page is left alone before it is measured, so loading isn't counted. */
const SETTLE_MS = 10_000

const widget = (type, extra, size) => ({
  type: 'widget',
  id: Math.random().toString(16).slice(2, 14),
  widget: type,
  ...(size && { size }),
  ...extra
})
const value = (at) => ({ paths: { value: { path: at } } })
const NUMBERS = [
  'navigation.speedOverGround',
  'navigation.courseOverGroundTrue',
  'navigation.headingTrue',
  'environment.depth.belowTransducer',
  'environment.wind.speedApparent',
  'environment.wind.angleApparent',
  'navigation.speedThroughWater',
  'steering.rudderAngle'
]
const GAUGES = [
  'propulsion.port.revolutions',
  'propulsion.starboard.revolutions',
  'environment.wind.speedTrue',
  'navigation.speedOverGround'
]
const MANY = [
  ...NUMBERS.map((at) => widget('number', value(at))),
  ...GAUGES.map((at) => widget('gauge', value(at), '1x1')),
  ...['house', 'start', 'bow', 'aux'].map((name) => widget('battery', { root: `electrical.batteries.${name}` })),
  ...['fuel.port', 'fuel.starboard', 'freshWater.bow', 'freshWater.stern'].map((name) =>
    widget('tank', { root: `tanks.${name}` })
  ),
  ...['port', 'starboard'].map((name) => widget('engine', { root: `propulsion.${name}` })),
  ...['electrical.batteries.house.capacity.stateOfCharge', 'performance.polarSpeedRatio'].map((at) =>
    widget('bar', value(at))
  )
]
const lines = {
  value: { path: 'navigation.speedOverGround' },
  value2: { path: 'navigation.speedThroughWater' },
  value3: { path: 'performance.velocityMadeGood' }
}
const GRAPHS = [
  widget('graph', { paths: lines }, '2x2'),
  widget('graph', value('environment.depth.belowTransducer'), '2x1'),
  widget('graph', value('environment.wind.speedApparent'), '2x1'),
  ...NUMBERS.slice(0, 3).map((at) => widget('number', value(at)))
]
/** The same graphs going back five minutes, which are drawn again the most often. */
const SHORT = GRAPHS.map((each) => (each.widget === 'graph' ? { ...each, options: { span: 300 } } : each))
const dashboard = (items, background, spacing) => ({
  pages: [{ id: 'perf', name: 'Perf', items, spacing }],
  ...(background && { background })
})
const NO_PHOTO = { kind: 'none' }
const CREW = { username: 'crew', password: 'crew-of-the-busy-boat' }

/** Each page measured: what Home holds first, and the address. One with a `url` is the stock admin UI's. */
const SCENARIOS = {
  'home-default': { home: {}, address: '#/' },
  'home-24-widgets': { home: dashboard(MANY), address: '#/' },
  'home-24-no-photo': { home: dashboard(MANY, NO_PHOTO), address: '#/' },
  'home-24-touching': { home: dashboard(MANY, undefined, 'none'), address: '#/' },
  'home-1-widget': { home: dashboard([widget('number', value(NUMBERS[0]))], NO_PHOTO), address: '#/' },
  'home-empty': { home: dashboard([], NO_PHOTO), address: '#/' },
  'home-graphs': { home: dashboard(GRAPHS, NO_PHOTO), address: '#/' },
  'home-graphs-5-min': { home: dashboard(SHORT, NO_PHOTO), address: '#/' },
  data: { home: {}, address: '#/data' },
  'data-one-value': { home: {}, address: '#/data/navigation/speedOverGround' },
  notifications: { home: {}, address: '#/notifications' },
  settings: { home: {}, address: '#/settings' },
  plugins: { home: {}, address: '#/plugins' },
  'plugins-add': { home: {}, address: '#/plugins/add' },
  'plugins-add-all': { home: {}, address: '#/plugins/add/all' },
  'stock-data-browser': { url: `${SERVER}/admin/#/databrowser` },
  'stock-dashboard': { url: `${SERVER}/admin/#/dashboard` }
}

const usage = `Usage: npm run perf -- [page]... [--browser chromium|webkit] [--seconds 30] [--renders] [--css rules] [--ui url] [--no-status] [--crew]
Pages: ${Object.keys(SCENARIOS).join(', ')}`
function fail(message) {
  console.error(`${message}\n${usage}`)
  process.exit(1)
}
let args
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      browser: { type: 'string', default: 'chromium' },
      seconds: { type: 'string', default: '30' },
      renders: { type: 'boolean', default: false },
      css: { type: 'string' },
      ui: { type: 'string' },
      'no-status': { type: 'boolean', default: false },
      crew: { type: 'boolean', default: false }
    }
  })
} catch (error) {
  fail(error.message)
}
const { positionals: asked, values: options } = args
const unknown = asked.filter((name) => !(name in SCENARIOS))
if (unknown.length) fail(`No page is called ${unknown.join(' or ')}.`)
if (!['chromium', 'webkit'].includes(options.browser)) fail(`There is no browser called ${options.browser}.`)
const seconds = Number(options.seconds)
if (!Number.isFinite(seconds) || seconds <= 0) fail('--seconds takes a number above 0.')
const isChromium = options.browser === 'chromium'

/**
 * Counts every commit and which components rendered in it, the way React's own tools find out. It runs in the page,
 * before React loads. Component names need a build that keeps them, which `--renders` makes.
 */
function countRenders() {
  const counts = (window.__renders = { commits: 0, components: {} })
  // Function and class components, and those wrapped in forwardRef or memo.
  const isComponent = (tag) => [0, 1, 11, 14, 15].includes(tag)
  const nameOf = ({ type }) =>
    type?.displayName || type?.name || type?.render?.name || type?.type?.displayName || type?.type?.name || 'Anonymous'
  const count = (fiber) => (counts.components[nameOf(fiber)] = (counts.components[nameOf(fiber)] ?? 0) + 1)
  const mount = (fiber) => {
    if (isComponent(fiber.tag)) count(fiber)
    for (let child = fiber.child; child; child = child.sibling) mount(child)
  }
  const update = (next, last) => {
    // The first flag is set on a component whose function ran.
    if (isComponent(next.tag) && next.flags & 1) count(next)
    // A subtree React skipped keeps the same child.
    if (next.child !== last.child)
      for (let child = next.child; child; child = child.sibling)
        if (child.alternate) update(child, child.alternate)
        else mount(child)
  }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers: new Map(),
    inject: () => 1,
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    onCommitFiberRoot(_id, root) {
      counts.commits++
      if (root.current.alternate) update(root.current, root.current.alternate)
      else mount(root.current)
    }
  }
}

/** CPU seconds used so far by each kind of process the browser has. */
function cpuOf(rootPid) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,time=,args='], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+([\d:.]+)\s+(.*)$/))
    .filter(Boolean)
    .map(([, pid, ppid, time, command]) => ({
      pid: Number(pid),
      ppid: Number(ppid),
      cpu: time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0),
      command
    }))
  let mine
  // WebKit's processes are started by the system, not by the browser, so they are known by where they are installed.
  if (!isChromium) mine = rows.filter(({ command }) => /ms-playwright\/webkit|Playwright\.app/.test(command))
  else {
    const ids = new Set([rootPid])
    for (let grew = true; grew;) {
      grew = false
      for (const { pid, ppid } of rows) if (ids.has(ppid) && !ids.has(pid)) grew = !!ids.add(pid)
    }
    mine = rows.filter(({ pid }) => ids.has(pid))
  }
  const by = {}
  for (const { cpu, command } of mine) {
    const kind = /--type=([\w-]+)/.exec(command)?.[1] ?? /WebContent|GPU|Networking/.exec(command)?.[0] ?? 'browser'
    by[kind] = (by[kind] ?? 0) + cpu
  }
  return by
}

async function startServer() {
  const server = spawn(process.execPath, ['scripts/server.mjs'], {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    env: {
      ...process.env,
      PORT: String(SERVER_PORT),
      NMEA0183PORT: '10391',
      TCPSTREAMPORT: '8391',
      SIGNALK_DEV_DIR: HOME,
      SIGNALK_DEV_PLUGINS: path.resolve('scripts/perf/busy-boat'),
      ...(options['no-status'] && { PERF_STATUS: 'off' })
    }
  })
  const signIn = () =>
    fetch(`${SERVER}/signalk/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin' })
    }).then(
      (response) => response.ok,
      () => false
    )
  const stop = async () => {
    if (server.exitCode !== null || server.signalCode !== null) return
    const exited = once(server, 'exit')
    server.kill('SIGTERM')
    await exited
  }
  // Long enough to install Signal K the first time.
  const deadline = Date.now() + 300_000
  const ready = async () => {
    while (!(await signIn())) {
      if (server.exitCode !== null || server.signalCode !== null) throw new Error('The Signal K server stopped.')
      if (Date.now() > deadline) throw new Error('The Signal K server did not get ready.')
      await sleep(500)
    }
  }
  try {
    await ready()
    // The first start turns security on and restarts, and the boat's values take a moment to all arrive.
    await sleep(5000)
    await ready()
  } catch (error) {
    // Left running, it would keep its ports and the boat's timers.
    await stop()
    throw error
  }
  return stop
}

async function measure(browser, rootPid, name, ui) {
  const scenario = SCENARIOS[name]
  const context = await browser.newContext({ viewport: { width: 1440, height: 800 }, deviceScaleFactor: 2 })
  try {
    const base = scenario.url ? SERVER : new URL(ui).origin
    const login = await context.request.post(`${base}/signalk/v1/auth/login`, {
      data: { username: 'admin', password: 'admin' }
    })
    if (!login.ok()) throw new Error(`Could not sign in: ${login.status()}`)
    if (scenario.home)
      for (const scope of ['user', 'global']) {
        const address = `${base}/signalk/v1/applicationData/${scope}/signalk-ui/1.0.0/home`
        const saved = await context.request.post(address, { data: scenario.home })
        if (!saved.ok()) throw new Error(`Could not save Home: ${saved.status()}`)
      }
    if (options.crew) {
      // The server refuses to add someone it already has, which is as good.
      await context.request.post(`${base}/skServer/security/users/${CREW.username}`, {
        data: { userId: CREW.username, password: CREW.password, type: 'readonly' }
      })
      const crew = await context.request.post(`${base}/signalk/v1/auth/login`, { data: CREW })
      if (!crew.ok()) throw new Error(`Could not sign in as crew: ${crew.status()}`)
    }
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(String(error).slice(0, 200)))
    const countsRenders = options.renders && !scenario.url
    if (countsRenders) await page.addInitScript(countRenders)
    let messages = 0
    page.on('websocket', (socket) => socket.on('framereceived', () => messages++))
    await page.goto(scenario.url ?? `${ui}${scenario.address}`)
    if (options.css) await page.addStyleTag({ content: options.css })
    await sleep(SETTLE_MS)
    // Only Chromium says what its main thread did.
    const cdp = isChromium ? await context.newCDPSession(page) : undefined
    await cdp?.send('Performance.enable')
    const counters = async () =>
      cdp ? Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])) : {}
    // How often something on the page is moving, looked at ten times a second.
    await page.evaluate(() => {
      const looks = (window.__moving = { all: 0, moving: 0 })
      setInterval(() => {
        looks.all++
        if (document.getAnimations().some(({ playState }) => playState === 'running')) looks.moving++
      }, 100)
    })
    // Each stretch of 50 ms or more in which the page could not answer a tap. Only Chromium reports them.
    await page.evaluate(() => {
      window.__long = []
      if (PerformanceObserver.supportedEntryTypes.includes('longtask'))
        new PerformanceObserver((list) =>
          window.__long.push(...list.getEntries().map((entry) => entry.duration))
        ).observe({
          type: 'longtask'
        })
    })
    if (countsRenders) await page.evaluate(() => Object.assign(window.__renders, { commits: 0, components: {} }))
    const [counted, cpu, received, started] = [await counters(), cpuOf(rootPid), messages, Date.now()]
    await sleep(seconds * 1000)
    const elapsed = (Date.now() - started) / 1000
    const [cpuNow, countedNow] = [cpuOf(rootPid), await counters()]
    const each = (now, then) => Math.round((((now ?? 0) - (then ?? 0)) / elapsed) * 10) / 10
    const percent = (now, then) => Math.round((((now ?? 0) - (then ?? 0)) / elapsed) * 1000) / 10
    const moving = await page.evaluate(() => window.__moving)
    const long = await page.evaluate(() => window.__long)
    const result = {
      page: name,
      cpu: percent(
        Object.values(cpuNow).reduce((sum, used) => sum + used, 0),
        Object.values(cpu).reduce((sum, used) => sum + used, 0)
      ),
      ...Object.fromEntries(Object.keys(cpuNow).map((kind) => [kind, percent(cpuNow[kind], cpu[kind])])),
      messages: each(messages, received),
      moving: `${Math.round((moving.moving / Math.max(1, moving.all)) * 100)}%`,
      ...(cdp && {
        mainThread: percent(countedNow.TaskDuration, counted.TaskDuration),
        longTasks: each(long.length, 0),
        longestMs: Math.round(Math.max(0, ...long)),
        layouts: each(countedNow.LayoutCount, counted.LayoutCount),
        styles: each(countedNow.RecalcStyleCount, counted.RecalcStyleCount),
        heapMB: Math.round(countedNow.JSHeapUsedSize / 1e5) / 10,
        nodes: countedNow.Nodes
      })
    }
    if (countsRenders) {
      const { commits, components } = await page.evaluate(() => window.__renders)
      result.commits = Math.round((commits / elapsed) * 10) / 10
      result.renders = Math.round(Object.values(components).reduce((sum, count) => sum + count, 0) / elapsed)
      result.most = Object.entries(components)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 12)
        .map(([component, count]) => `${component} ${Math.round((count / elapsed) * 10) / 10}`)
        .join(', ')
    }
    if (errors.length) result.errors = errors.join(' | ')
    return result
  } finally {
    await context.close()
  }
}

let stopServer
let served
let launched
try {
  let ui = options.ui
  if (!ui) {
    // Names are kept for counting renders, which changes nothing else that is measured here by much.
    await build({ logLevel: 'error', build: { outDir: `${HOME}/build`, emptyOutDir: true, minify: !options.renders } })
    process.env.SIGNALK_URL = SERVER
    served = await preview({
      logLevel: 'error',
      build: { outDir: `${HOME}/build` },
      preview: { port: UI_PORT, strictPort: true, open: false }
    })
    ui = `http://localhost:${UI_PORT}/ui/`
  }
  stopServer = await startServer()
  const type = isChromium ? chromium : webkit
  // With a window, as people have it. Without one a browser draws another way.
  launched = await type.launchServer({ headless: false, args: isChromium ? ['--window-size=1440,900'] : [] })
  const browser = await type.connect(launched.wsEndpoint())
  const results = []
  for (const name of asked.length ? asked : Object.keys(SCENARIOS)) {
    const result = await measure(browser, launched.process().pid, name, ui)
    results.push(result)
    const { most, errors, ...row } = result
    console.log(JSON.stringify(row))
    if (most) console.log(`  renders a second: ${most}`)
    if (errors) console.log(`  errors: ${errors}`)
  }
  await browser.close()
  console.table(results.map(({ most: _most, errors: _errors, ...row }) => row))
} finally {
  await launched?.close()
  await served?.close()
  await stopServer?.()
}
