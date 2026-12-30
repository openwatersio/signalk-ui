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
const work = path.resolve(process.argv[2] ?? '')
if (!process.argv[2]) throw new Error('usage: node scripts/plugin-report/schemas.mjs <work dir>')
if (!process.env.CI && !process.argv.includes('--here'))
  throw new Error('This installs and runs plugins. Run it in CI, or pass --here on a machine that may be thrown away.')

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
await run('npm', [
  'install',
  '--global',
  '--prefix',
  serverDir,
  '--no-audit',
  '--no-fund',
  `signalk-server@${lock.server}`
])

const status = []
for (const { name, version, integrity } of lock.plugins) {
  const entry = { name, version, status: 'not installed' }
  status.push(entry)
  try {
    // Install scripts stay off: a schema doesn't need what they build, and they are one more thing that runs.
    const flags = ['--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund', '--save-exact']
    await run('npm', ['install', ...flags, `${name}@${version}`], { cwd: configDir, maxBuffer: 1 << 26 })
    const installed = JSON.parse(fs.readFileSync(path.join(configDir, 'package-lock.json'), 'utf8')).packages
    const got = installed[`node_modules/${name}`]?.integrity
    if (got !== integrity) {
      entry.why = `npm gave ${got}, and plugins.json pins ${integrity}`
      await run('npm', ['uninstall', '--no-audit', '--no-fund', name], { cwd: configDir }).catch(() => {})
      continue
    }
    entry.status = 'not loaded'
  } catch (error) {
    entry.why = lastLine(error)
  }
  console.log(`${name}@${version}: ${entry.status === 'not loaded' ? 'installed' : `not installed: ${entry.why}`}`)
}

const bin = path.join(serverDir, 'lib/node_modules/signalk-server/bin/signalk-server')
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
    if (same >= 5) return plugins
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
      entry.why = serverLog
        .find((line) => line.includes(entry.name) && /error|fail|cannot|not/i.test(line))
        ?.slice(0, 300)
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
