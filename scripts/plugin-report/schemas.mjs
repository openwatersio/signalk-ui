// Installs the plugins that plugins.json pins into a Signal K server, starts it, and writes down the settings schema
// each one gives the server. This runs other people's code, so it is for a throwaway machine such as a CI runner.
//
// usage: node scripts/plugin-report/schemas.mjs <work dir>
//
// Writes <work dir>/schemas/<plugin>.json for each plugin that loaded, and <work dir>/status.json for all of them.
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** Ends the whole run, where going on would start a server with a package nobody pinned. */
class Stop extends Error {}
// A mistyped option would otherwise be the folder the plugins go into.
const folders = process.argv.slice(2).filter((each) => each !== '--here')
const [folder] = folders
if (folders.length !== 1 || folder.startsWith('-'))
  throw new Error('usage: node scripts/plugin-report/schemas.mjs <work dir> [--here]')
const work = path.resolve(folder)
// The plugins are other people's code. A runner of our own is in CI too, so that alone doesn't say where this is. The
// workflow passes on what its runner says, and stops on a runner of our own before it gets here.
const isOnGithubsRunner = process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted'
if (!isOnGithubsRunner && !process.argv.includes('--here'))
  throw new Error(
    'This installs and runs published plugins, which is other people’s code. It runs only in CI on a GitHub-hosted ' +
      'runner. Pass --here on a machine that may be thrown away.'
  )

const lock = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'plugins.json'), 'utf8'))
const serverDir = path.join(work, 'server')
const configDir = path.join(work, 'config')
const outDir = path.join(work, 'schemas')
const port = process.env.PORT ?? '3999'
const lastLine = (error) =>
  String(error?.stderr || error?.message || error)
    .trim()
    .split('\n')
    .slice(-3)
    .join(' ')
    .slice(0, 300)

for (const dir of [serverDir, configDir, outDir]) fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(path.join(configDir, 'package.json'), '{"private":true,"dependencies":{}}')
/** The hash the registry gives for a version. Asked before anything is unpacked, so a wrong package never reaches the disk. */
async function published(name, version) {
  const { stdout } = await run('npm', ['view', `${name}@${version}`, 'dist.integrity'])
  return stdout.trim()
}

/** The hash npm recorded for what it installed. */
function installed(dir, name) {
  const file = path.join(dir, 'package-lock.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')).packages[`node_modules/${name}`]?.integrity
}

// Install scripts stay off everywhere: a schema doesn't need what they build, and they are one more thing that runs.
const flags = ['--ignore-scripts', '--no-audit', '--no-fund', '--save-exact']

if ((await published('signalk-server', lock.server.version)) !== lock.server.integrity)
  throw new Error('signalk-server is not the package plugins.json pins.')
fs.writeFileSync(path.join(serverDir, 'package.json'), '{"private":true,"dependencies":{}}')
await run('npm', ['install', ...flags, `signalk-server@${lock.server.version}`], { cwd: serverDir, maxBuffer: 1 << 26 })
if (installed(serverDir, 'signalk-server') !== lock.server.integrity)
  throw new Error('npm installed another signalk-server than plugins.json pins.')

const status = []
for (const { name, version, integrity } of lock.plugins) {
  const entry = { name, version, status: 'not installed' }
  status.push(entry)
  try {
    const offered = await published(name, version)
    if (offered !== integrity) {
      entry.why = `npm offers ${offered}, and plugins.json pins ${integrity}`
    } else {
      const options = { cwd: configDir, maxBuffer: 1 << 26 }
      await run('npm', ['install', ...flags, '--legacy-peer-deps', `${name}@${version}`], options)
      // Something other than what was pinned is on the disk, and the server would run it.
      if (installed(configDir, name) !== integrity)
        throw new Stop(`npm installed another ${name} than plugins.json pins.`)
      entry.status = 'not loaded'
    }
  } catch (error) {
    if (error instanceof Stop) throw error
    entry.why = lastLine(error)
  }
  console.log(`${name}@${version}: ${entry.status === 'not loaded' ? 'installed' : `not installed: ${entry.why}`}`)
}

// A later install can move an earlier package, so everything is checked once more before any of it runs.
if (installed(serverDir, 'signalk-server') !== lock.server.integrity)
  throw new Stop('signalk-server changed on the disk.')
for (const entry of status) {
  if (entry.status !== 'not loaded') continue
  const pinned = lock.plugins.find((plugin) => plugin.name === entry.name).integrity
  if (installed(configDir, entry.name) !== pinned) throw new Stop(`${entry.name} changed on the disk.`)
}

const bin = path.join(serverDir, 'node_modules/signalk-server/bin/signalk-server')
const log = fs.createWriteStream(path.join(work, 'server.log'))
const server = spawn(process.execPath, [bin, '-c', configDir], {
  cwd: serverDir,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: port, EXTERNALPORT: port }
})
server.stdout.pipe(log)
server.stderr.pipe(log)
let exited
server.on('exit', (code) => (exited = code ?? 1))

/** The plugins the server lists, once the list has stopped growing: plugins register as they load. */
async function listed() {
  const until = Date.now() + 10 * 60_000
  let last = -1
  let same = 0
  while (Date.now() < until && exited === undefined) {
    await new Promise((resolve) => setTimeout(resolve, 3000))
    const response = await fetch(`http://localhost:${port}/skServer/plugins`).catch(() => null)
    if (!response?.ok) continue
    const plugins = await response.json()
    same = plugins.length === last ? same + 1 : 0
    last = plugins.length
    if (same >= 10) return plugins
  }
  throw new Error(exited === undefined ? 'The server never listed its plugins.' : `The server exited with ${exited}.`)
}

try {
  const plugins = await listed()
  const byPackage = new Map(plugins.map((plugin) => [plugin.packageName, plugin]))
  const serverLog = fs.readFileSync(path.join(work, 'server.log'), 'utf8').split('\n')
  for (const entry of status) {
    if (entry.status !== 'not loaded') continue
    const plugin = byPackage.get(entry.name)
    if (!plugin) {
      const about = serverLog.find((line) => line.includes(entry.name) && /error|failed|cannot find/i.test(line))
      entry.why = about?.slice(0, 300) ?? 'the server did not list it'
      continue
    }
    // The server can load a copy of its own in place of the pinned one.
    if (plugin.version !== entry.version) {
      entry.why = `the server loaded version ${plugin.version}`
      continue
    }
    entry.status = 'read'
    const file = `${entry.name.replace(/^@/, '').replace('/', '__')}.json`
    const { schema, uiSchema } = plugin
    fs.writeFileSync(
      path.join(outDir, file),
      JSON.stringify({ package: entry.name, version: entry.version, schema, uiSchema })
    )
  }
} finally {
  server.kill('SIGTERM')
  setTimeout(() => server.kill('SIGKILL'), 10_000).unref()
  fs.writeFileSync(path.join(work, 'status.json'), JSON.stringify(status, null, 1))
}
const count = (wanted) => status.filter((entry) => entry.status === wanted).length
console.log(`read ${count('read')}, not loaded ${count('not loaded')}, not installed ${count('not installed')}`)
