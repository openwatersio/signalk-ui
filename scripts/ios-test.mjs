// Runs the iPhone tests you name, on two servers and a simulator of their own that are gone afterwards.
//
//   npm run test:ios -- testTwoBoats
//   npm run test:ios -- testTwoBoats testAnswering
//
// CI runs all of them. A simulator takes a lot of memory, so this one is only there while the tests run.
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const root = path.resolve(import.meta.dirname, '..')
const folder = path.join(root, 'ios/SignalKUITests')
const result = path.join(root, 'test-results/ios.xcresult')
const phone = 'iPhone 18 Pro'
/** The simulators' names end with the process that made them. */
const prefix = 'signalk-ui test '

/** The names of the tests in some Swift, with what xcodebuild calls them. */
export function testsIn(swift) {
  const tests = new Map()
  let suite
  for (const [, type, test] of swift.matchAll(/class (\w+): XCTestCase|func (test\w+)\(\)/g)) {
    if (type) suite = type
    else tests.set(test, `SignalKUITests/${suite}/${test}`)
  }
  return tests
}

/** The simulators that a run left behind, because it was stopped before it could remove them. */
export const leftOver = (devices, isRunning) =>
  devices.filter(({ name }) => name.startsWith(prefix) && !isRunning(Number(name.slice(prefix.length))))

function isRunning(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

const read = async (...command) => (await promisify(execFile)('xcrun', command)).stdout
const freePort = () =>
  new Promise((done, failed) => {
    const server = net.createServer().on('error', failed)
    server.listen(0, () => {
      const { port } = server.address()
      server.close(() => done(port))
    })
  })

async function main(names) {
  const tests = testsIn(
    fs
      .readdirSync(folder)
      .filter((file) => file.endsWith('.swift'))
      .map((file) => fs.readFileSync(path.join(folder, file), 'utf8'))
      .join('\n')
  )
  const unknown = names.filter((name) => !tests.has(name))
  if (!names.length || unknown.length) {
    if (unknown.length) console.error(`There is no test called ${unknown.join(' or ')}.`)
    console.error(
      `Name at least one of these, as in "npm run test:ios -- testTwoBoats":\n${[...tests.keys()].join('\n')}`
    )
    return 2
  }

  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'signalk-ui-ios-'))
  const children = new Set()
  let device
  let isStopping = false

  const start = (command, args, options) => {
    if (isStopping) throw new Error('Stopped.')
    const child = spawn(command, args, { cwd: root, ...options })
    children.add(child)
    child.ended = new Promise((done, failed) => child.on('error', failed).on('exit', (code) => done(code ?? 1)))
    child.ended.catch(() => {}).finally(() => children.delete(child))
    return child
  }
  const xcodebuild = (...args) =>
    start(
      'xcodebuild',
      [...args, '-project', 'ios/SignalK.xcodeproj', '-scheme', 'SignalK', '-destination', `id=${device}`],
      {
        stdio: 'inherit',
        env: { ...process.env, TEST_RUNNER_SIGNALK_TEST_SERVERS: addresses.join() }
      }
    ).ended

  const addresses = []
  async function serve(name) {
    const port = await freePort()
    const log = path.join(home, `${name}.log`)
    const out = fs.openSync(log, 'w')
    const env = { ...process.env, PORT: String(port), SIGNALK_DEV_NAME: name, SIGNALK_DEV_DIR: path.join(home, name) }
    const child = start(process.execPath, ['scripts/server.mjs'], { env, stdio: ['ignore', out, out] })
    fs.closeSync(out)
    // Ready once security is on, which takes a restart.
    const isReady = () =>
      fetch(`http://localhost:${port}/skServer/loginStatus`, { signal: AbortSignal.timeout(5000) })
        .then((answer) => answer.json())
        .then((status) => status.authenticationRequired === true)
        .catch(() => false)
    for (let tries = 0; !(await isReady()); tries++) {
      if (tries === 180 || !children.has(child))
        throw new Error(`${name} did not start.\n${fs.readFileSync(log, 'utf8')}`)
      await sleep(1000)
    }
    addresses.push(`http://localhost:${port}`)
  }

  async function cleanUp() {
    isStopping = true
    const running = [...children]
    for (const child of running) child.kill()
    await Promise.allSettled(running.map((child) => child.ended))
    if (device) {
      await read('simctl', 'shutdown', device).catch(() => {})
      await read('simctl', 'delete', device)
    }
    fs.rmSync(home, { recursive: true, force: true })
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.on(signal, () => {
      if (!isStopping) cleanUp().finally(() => process.exit(1))
    })

  try {
    const { devices } = JSON.parse(await read('simctl', 'list', 'devices', '--json'))
    for (const { udid } of leftOver(Object.values(devices).flat(), isRunning)) {
      await read('simctl', 'shutdown', udid).catch(() => {})
      await read('simctl', 'delete', udid)
    }
    device = (await read('simctl', 'create', prefix + process.pid, phone)).trim()

    // The first server can have to install Signal K, which the second then finds. Nothing starts the simulator yet.
    const servers = serve('Aurora').then(() => serve('Wren'))
    const [built] = await Promise.all([xcodebuild('build-for-testing', '-quiet'), servers])
    if (built) return built

    fs.rmSync(result, { recursive: true, force: true })
    const only = names.map((name) => `-only-testing:${tests.get(name)}`)
    const failed = await xcodebuild(
      'test-without-building',
      ...only,
      '-resultBundlePath',
      result,
      '-parallel-testing-enabled',
      'NO'
    )
    console.log(`The result is in ${path.relative(process.cwd(), result)}`)
    if (failed) return failed
    // One that is skipped has tested nothing.
    const summary = JSON.parse(await read('xcresulttool', 'get', 'test-results', 'summary', '--path', result))
    if (summary.passedTests === names.length) return 0
    console.error(`Only ${summary.passedTests} of ${names.length} ran.`)
    return 1
  } finally {
    if (!isStopping) await cleanUp()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  process.exitCode = await main(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    return 1
  })
