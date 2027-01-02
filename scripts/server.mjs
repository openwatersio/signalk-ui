// A local Signal K server for development, kept in .signalk/ and filled with sample data.
// Like a boat's service manager, it starts the server again whenever the server exits.
//
//   npm run server                     sign in as admin / admin
//   npm run server -- --no-security    security off, which also means it can't restart itself
//   PORT=3001 npm run server
//   SIGNALK_DEV_NAME=Aurora npm run server    names a new boat
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const security = !process.argv.includes('--no-security')
const port = process.env.PORT ?? '3000'
const home = path.resolve(root, process.env.SIGNALK_DEV_DIR ?? '.signalk')
const serverDir = path.join(root, '.signalk/server')
const configDir = path.join(home, security ? 'config' : 'config-no-security')
const bin = path.join(serverDir, 'node_modules/signalk-server/bin/signalk-server')

// Dependabot raises the version in a pull request of its own, so a new release can't break the tests of any other change.
const wanted = path.join(root, 'test/signalk-server')
const lock = fs.readFileSync(path.join(wanted, 'package-lock.json'), 'utf8')
// Written last, so an installation that was cut off doesn't count.
const installed = path.join(serverDir, 'installed.json')
if (!fs.existsSync(installed) || fs.readFileSync(installed, 'utf8') !== lock) {
  console.log('Installing signalk-server into .signalk/server…')
  fs.rmSync(serverDir, { recursive: true, force: true })
  fs.cpSync(wanted, serverDir, { recursive: true })
  // The lockfile keeps what the server comes with inside the server's folder, as on a boat, which is where it looks for plugins.
  // The .npmrc beside it is what makes npm write it that way.
  execFileSync('npm', ['ci'], { cwd: serverDir, stdio: 'inherit' })
  fs.writeFileSync(installed, lock)
}
if (!fs.existsSync(path.join(configDir, 'package.json'))) {
  fs.mkdirSync(path.join(configDir, 'node_modules'), { recursive: true })
  fs.writeFileSync(path.join(configDir, 'package.json'), '{"private":true,"dependencies":{}}')
  const name = process.env.SIGNALK_DEV_NAME
  const deltas = [{ context: 'vessels.self', updates: [{ values: [{ path: '', value: { name } }] }] }]
  const file = path.join(configDir, 'baseDeltas.json')
  if (name && !fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(deltas))
}

let child
let stopping = false
function stop(signal) {
  stopping = true
  // Between restarts there is no server to wait for.
  if (!child || child.exitCode !== null || child.signalCode !== null) process.exit(0)
  child.kill(signal)
  // A server that is busy shutting down must not keep its port.
  setTimeout(() => child.kill('SIGKILL'), 10_000)
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop)
// Sent when whatever started this over an IPC channel, such as the browser tests, is gone.
process.on('disconnect', () => stop('SIGTERM'))

/**
 * This checkout is installed as the plugin it is, so its server side runs too. The pages still come from `npm run dev`.
 * Installing another plugin makes npm remove it, as something the config's package.json doesn't list, so it is put
 * back before every start.
 */
function link(name = 'signalk-ui', folder = root) {
  const plugin = path.join(configDir, 'node_modules', name)
  // A link left by a checkout that has moved points nowhere, and one from another checkout runs the wrong code.
  if (fs.lstatSync(plugin, { throwIfNoEntry: false })?.isSymbolicLink()) {
    if (fs.readlinkSync(plugin) === folder) return
    fs.unlinkSync(plugin)
  }
  if (fs.existsSync(plugin)) return
  // A scoped package is a folder down.
  fs.mkdirSync(path.dirname(plugin), { recursive: true })
  fs.symlinkSync(folder, plugin, 'dir')
}

/** Plugins the browser tests bring for their own servers, each a folder named after its package. */
const others = (process.env.SIGNALK_DEV_PLUGINS ?? '').split(path.delimiter).filter(Boolean)

function start() {
  link()
  for (const folder of others) link(JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')).name, folder)
  const started = Date.now()
  child = spawn(process.execPath, [bin, '-c', configDir, '--sample-nmea0183-data'], {
    cwd: serverDir,
    stdio: 'inherit',
    env: { ...process.env, PORT: port, EXTERNALPORT: port }
  })
  // For restarting it by hand, which security being off takes: `kill $(cat .signalk/server.pid)`.
  fs.writeFileSync(path.join(home, 'server.pid'), String(child.pid))
  child.on('exit', (code) => {
    if (stopping) process.exit(0)
    if (code && Date.now() - started < 3000) {
      console.error(`The server exited right away with code ${code}.`)
      process.exit(1)
    }
    console.log('Server exited. Starting it again…')
    setTimeout(start, 1000)
  })
}
start()

// A server whose security was turned off stays that way, with its users kept.
if (security && !['security.json', 'security.json.disabled'].some((f) => fs.existsSync(path.join(configDir, f)))) {
  const url = `http://localhost:${port}/skServer`
  while (!(await fetch(`${url}/loginStatus`).catch(() => null))?.ok) await new Promise((r) => setTimeout(r, 500))
  const res = await fetch(`${url}/enableSecurity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'admin', password: 'admin', type: 'admin' })
  })
  console.log(res.ok ? 'Security is on. Sign in as admin / admin.' : `Could not turn on security: ${await res.text()}`)
  child.kill('SIGTERM')
}
