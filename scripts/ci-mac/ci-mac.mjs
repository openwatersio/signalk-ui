// Runs iOS jobs on a Mac of ours, each in its own copy of a virtual Mac. See docs/native/ci-mac.md.
import { execFile, execFileSync, spawn } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { createConnection, createServer } from 'node:net'
import { homedir, networkInterfaces } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

const HOME = join(homedir(), '.config/ci-mac')
const LOGS = join(homedir(), 'Library/Logs/ci-mac')
const SERVICE = 'io.openwaters.ci-mac'
const PLIST = join(homedir(), 'Library/LaunchAgents', `${SERVICE}.plist`)
/** Every copy's name starts with this, so leftovers can be found and deleted. */
const COPY = 'ci-mac-job-'

export const DEFAULTS = {
  repo: 'openwatersio/signalk-ui',
  /** The runner group that lets in one workflow on main and nothing else. */
  group: 'ios-ci',
  /** Tells apart Macs that share the work. */
  name: 'mac-1',
  tart: 'tart',
  tartHome: join(homedir(), '.tart'),
  base: 'ci-mac-base',
  /** The folder softnet is in. Tart looks for it on the PATH. */
  softnet: '/usr/local/libexec/ci-mac',
  /** The most memory everything on this Mac may use, together, before the virtual Mac is stopped. */
  limitMB: 50_000,
  /** What a virtual Mac takes, and what must stay free beyond that for everything else to grow into. */
  copyMB: 8_700,
  spareMB: 4_000,
  diskGB: 40
}

const log = (...words) => console.log(new Date().toISOString(), ...words)

/**
 * Whether a run is one we do here: main's own commit, or a pull request that a person opened from a branch in this
 * repository. A fork can call its branch main too, so the branch alone says nothing. ios-app.yml checks this again.
 */
export function isOurs(each, repo) {
  if (each.head_repository?.full_name !== repo) return false
  if (each.event === 'pull_request') return each.path === '.github/workflows/native.yml' && each.actor?.type === 'User'
  return (
    each.head_branch === 'main' &&
    ['push', 'schedule', 'workflow_dispatch'].includes(each.event) &&
    ['.github/workflows/native.yml', '.github/workflows/nightly.yml'].includes(each.path)
  )
}

/**
 * What a run can want a Mac for. `asks` is the job that waits to hear from one, and `runs` the job that then goes to
 * it. Must match native.yml and nightly.yml.
 */
export const WORK = {
  upload: { asks: 'Find a Mac to upload', runs: 'Upload on our Mac', suffix: '-upload' },
  test: { asks: 'Find a Mac', runs: 'iOS app on our Mac', suffix: '' },
  /** The second try, for a test that ended without a result. */
  again: { asks: 'Find a Mac again', runs: 'iOS app again on our Mac', suffix: '-again' }
}

/** The name a run waits for, and the label its job asks for. */
export const labelFor = (each, work = 'test') => `ci-mac-${each.id}-${each.run_attempt}${WORK[work].suffix}`

/** Whether a run is still waiting to hear from a Mac. */
export const isAsking = (jobs, work = 'test') =>
  jobs.some((job) => job.name.endsWith(WORK[work].asks) && ['queued', 'in_progress'].includes(job.status))

/** Whether a run was promised a Mac, and its job has none. It waits a day for one, so it can't be left. */
export const isPromised = (jobs, work = 'test') =>
  jobs.some((job) => job.name.includes(WORK[work].runs) && job.status === 'queued')

/** Whether a step of a run's first try failed, which another try could hide. A step that was cut short has not. */
export const hasFailed = (jobs) =>
  jobs.some((job) => job.name.includes(WORK.test.runs) && job.steps?.some((step) => step.conclusion === 'failure'))

/** Reads `top -stats pid,mem`, whose sizes look like 812K, 1024M+ or 2G. */
export function readTop(top) {
  const lines = top.split('\n')
  const heading = lines.findIndex((line) => /^PID\s+MEM\s*$/.test(line))
  const processes = lines.slice(heading + 1).filter((line) => line.trim())
  if (heading < 0 || !processes.length) throw new Error('Could not read how much memory is in use.')
  return processes.map((line) => {
    const found = line.match(/^\s*(\d+)\*?\s+([\d.]+)([BKMG])[+-]?\s*$/)
    if (!found) throw new Error(`Could not read how much memory is in use: ${line}`)
    const mb = Number(found[2]) * { B: 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 }[found[3]]
    return { pid: Number(found[1]), mb }
  })
}

export const totalMB = (processes) => Math.round(processes.reduce((total, { mb }) => total + mb, 0))

// A simulator is about 200 small processes, each in a group of its own.
const SIMULATOR = /\/CoreSimulator(\.framework)?\/|\.SimulatorRuntime|\/Simulator\.app\/|^\(?launchd_sim\)?$/

/**
 * Adds up memory by process group, which is usually one command and everything it started. All simulators count as
 * one group. `ps` is what `ps -axo pid=,pgid=,comm=` prints. The largest comes first, named after its largest process.
 */
export function groupMemory(processes, ps) {
  const known = new Map()
  for (const line of ps.split('\n')) {
    const found = line.match(/^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/)
    if (!found) continue
    const [, pid, group, path] = found
    const simulator = SIMULATOR.test(path) && 'simulators'
    known.set(Number(pid), { group: simulator || Number(group), name: simulator || basename(path) })
  }
  const groups = new Map()
  for (const { pid, mb } of [...processes].sort((a, b) => b.mb - a.mb)) {
    // `ps` leaves out the kernel, and whatever ended since. That can't share a key with a group that has its number.
    const { group, name } = known.get(pid) ?? { group: `process ${pid}`, name: pid ? `process ${pid}` : 'kernel_task' }
    const sum = groups.get(group) ?? { group, pid, name, mb: 0, count: 0 }
    groups.set(group, { ...sum, mb: sum.mb + mb, count: sum.count + 1 })
  }
  return [...groups.values()].sort((a, b) => b.mb - a.mb)
}

/** Says what a group uses, and what it used `before`, if that is known, so that what grew stands out. */
export function describeGroup({ group, name, mb, count }, before, folder) {
  const then = before?.find((each) => each.group === group)
  const about = [
    before ? `${Math.round(then?.mb ?? 0)} MB at the start` : 'unknown at the start',
    ...(count > 1 ? [`${count} processes`] : []),
    ...(folder && folder !== '/' ? [`in ${folder}`] : [])
  ]
  return `${name} ${Math.round(mb)} MB (${about.join(', ')})`
}

/** Why a virtual Mac can't start now, or nothing if it can. */
export function noRoom({ usedMB, freeGB }, config) {
  const most = config.limitMB - config.copyMB - config.spareMB
  if (usedMB > most) return `${usedMB} MB of memory is in use, and the most is ${most} MB`
  if (!(freeGB >= config.diskGB)) return `${freeGB} GB of disk is free, and it needs ${config.diskGB} GB`
}

/** What softnet blocks: this Mac and every private network, except for looking up names. */
export const softnetArguments = [
  '--net-softnet',
  '--net-softnet-block=@host,10.0.0.0/8,100.64.0.0/10,169.254.0.0/16,172.16.0.0/12,192.168.0.0/16',
  '--net-softnet-allow=out proto udp @host port 53,out proto tcp @host port 53'
]

function readConfig() {
  const file = join(HOME, 'config.json')
  const config = { ...DEFAULTS, ...(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}) }
  if (config.base.startsWith(COPY)) throw new Error(`The base can't be called ${config.base}: those are deleted.`)
  return config
}

const memory = async () => readTop((await run('/usr/bin/top', ['-l', '1', '-stats', 'pid,mem'])).stdout)

async function byGroup(processes) {
  const { stdout } = await run('/bin/ps', ['-axo', 'pid=,pgid=,comm='], {
    maxBuffer: 16 * 1024 * 1024,
    timeout: 30_000
  })
  return groupMemory(processes, stdout)
}

/** The folder a process works in, which tells one node or java from another. Nothing if it can't be read. */
async function folderOf(pid) {
  const args = ['-a', '-d', 'cwd', '-p', `${pid}`, '-Fn']
  const { stdout } = await run('/usr/sbin/lsof', args, { timeout: 5000 }).catch(() => ({ stdout: '' }))
  return stdout.match(/^n(.+)$/m)?.[1]
}

/** Writes down what uses the most memory. */
async function logMemory(processes, before) {
  const most = (await byGroup(processes)).slice(0, 8)
  const folders = await Promise.all(most.map(({ group, pid }) => group !== 'simulators' && folderOf(pid)))
  log(`Using the most: ${most.map((each, index) => describeGroup(each, before, folders[index])).join('; ')}.`)
}

async function measure(config) {
  const [processes, { stdout: disk }] = await Promise.all([memory(), run('/bin/df', ['-g', config.tartHome])])
  return { usedMB: totalMB(processes), freeGB: Number(disk.trim().split('\n').at(-1).split(/\s+/)[3]) }
}

/** The copy that is running, so that stopping this program stops it too. */
let current

/** One virtual Mac, from its copy being made to its being deleted. */
class Copy {
  constructor(config, label) {
    this.config = config
    this.name = COPY + label
    this.env = { ...process.env, TART_HOME: config.tartHome, PATH: `${config.softnet}:${process.env.PATH}` }
  }

  tart(...args) {
    return run(this.config.tart, args, { env: this.env, maxBuffer: 64 * 1024 * 1024 })
  }

  async start({ open = false } = {}) {
    current = this
    await this.tart('clone', this.config.base, this.name)
    const args = ['run', '--no-graphics', '--no-audio', '--no-clipboard', ...(open ? [] : softnetArguments), this.name]
    this.process = spawn(this.config.tart, args, { env: this.env, stdio: ['ignore', 'pipe', 'pipe'] })
    let said = ''
    for (const stream of [this.process.stdout, this.process.stderr]) stream.on('data', (data) => (said += data))
    this.ended = new Promise((done) => {
      this.process.on('error', (error) => done(`tart did not start: ${error.message}`))
      this.process.on('exit', (code) => done(`the virtual Mac ended (${code}). ${said.trim()}`))
    })
    this.watch().catch((error) => log(`Could not stop ${this.name}: ${error.message}`))
    const until = Date.now() + 120_000
    while (Date.now() < until) {
      const ended = await Promise.race([this.ended, sleep(1000)])
      if (ended) throw new Error(ended)
      try {
        await this.tart('exec', this.name, 'true')
        return
      } catch {
        // Not up yet.
      }
    }
    throw new Error('The virtual Mac did not start within 2 minutes.')
  }

  /** Stops the virtual Mac before other work on this Mac runs out of memory. */
  async watch() {
    this.peakMB = 0
    let failed = 0
    /** What used the memory at the start. Only for the log, so nothing here waits for it. */
    let before
    while (!this.gone) {
      await sleep(3000)
      if (this.gone) return
      try {
        const processes = await memory()
        const used = totalMB(processes)
        failed = 0
        before ??= byGroup(processes).catch(() => undefined)
        this.peakMB = Math.max(this.peakMB, used)
        if (used <= this.config.limitMB || this.gone) continue
        log(`${used} MB of memory is in use. Stopping ${this.name}.`)
        // Not waited for, because the memory is needed now.
        before
          .then((then) => logMemory(processes, then))
          .catch((error) => log(`Could not tell what uses the memory: ${error.message}`))
      } catch (error) {
        if (++failed < 5 || this.gone) continue
        log(`Stopping ${this.name}, because nothing is watching the memory. ${error.message}`)
      }
      this.stopped = true
      // Lets the runner tell GitHub, which otherwise waits a long time for it.
      const told = this.tart('exec', this.name, 'pkill', '-INT', '-f', 'Runner.Listener').then(() => sleep(5000))
      await Promise.race([told.catch(() => {}), sleep(8000)])
      return this.delete()
    }
  }

  /** Runs a command in the virtual Mac, and passes on each line it prints. */
  exec(command, { input = '', onLine = () => {} } = {}) {
    return new Promise((done, failed) => {
      const args = ['exec', '-i', this.name, 'bash', '-lc', command]
      const child = spawn(this.config.tart, args, { env: this.env, stdio: ['pipe', 'pipe', 'pipe'] })
      let rest = ''
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (data) => {
          const lines = (rest + data).split('\n')
          rest = lines.pop()
          for (const line of lines) onLine(line)
        })
      child.stdin.on('error', () => {})
      child.stdin.end(input)
      child.on('error', failed)
      child.on('close', (code) => {
        if (rest) onLine(rest)
        // It has no code when a signal ended it.
        done(code ?? 1)
      })
    })
  }

  async delete() {
    this.gone = true
    await this.tart('stop', '--timeout', '5', this.name).catch(() => {})
    this.process?.kill('SIGKILL')
    for (let tries = 0; ; tries++) {
      try {
        const { stdout } = await this.tart('list', '--quiet', '--source', 'local')
        if (!stdout.split('\n').includes(this.name)) return
        await this.tart('delete', this.name)
      } catch (error) {
        if (tries === 10) throw error
        await sleep(1000)
      }
    }
  }
}

/** Whether something answers at an address, tried from this Mac. */
function answers(host, port) {
  return new Promise((done) => {
    const socket = createConnection({ host, port, timeout: 2000 })
    const finish = (yes) => {
      socket.destroy()
      done(yes)
    }
    socket
      .on('connect', () => finish(true))
      .on('error', () => finish(false))
      .on('timeout', () => finish(false))
  })
}

/** This Mac's own addresses, and its router's. */
function homeAddresses() {
  const route = execFileSync('/sbin/route', ['-n', 'get', 'default'], { encoding: 'utf8' })
  const own = Object.values(networkInterfaces()).flat()
  return [
    route.match(/gateway: (\S+)/)?.[1],
    ...own.filter((each) => !each.internal && !each.address.startsWith('fe80')).map((each) => each.address)
  ]
}

/**
 * Tries this Mac and the home network from inside a virtual Mac. It only counts places that answer this Mac, because one
 * where nothing listens looks blocked either way.
 */
export async function checkNetwork(copy, addresses = homeAddresses(), answersHere = answers) {
  let gateway = ''
  await copy.exec("route -n get default | awk '/gateway/ {print $2}'", { onLine: (line) => (gateway ||= line.trim()) })
  const known = [...new Set([gateway, ...addresses].filter(Boolean))]
  const tried = known.flatMap((host) => [22, 80, 443, 445, 5900].map((port) => ({ host, port })))
  const answered = await Promise.all(tried.map(({ host, port }) => answersHere(host, port)))
  const places = tried.filter((_, index) => answered[index])

  const reach = async (host, port) => {
    let answer
    // It says how it went itself, because tart's own failures look the same as a refused connection.
    const command = `nc -z -G 3 -w 3 ${host} ${port}; echo "nc ended with $?"`
    await copy.exec(command, { onLine: (line) => (answer = line.match(/^nc ended with ([01])$/)?.[1] ?? answer) })
    if (!answer) throw new Error(`Could not try ${host}:${port} from the virtual Mac.`)
    return answer === '0'
  }
  const results = await Promise.all(
    places.map(async ({ host, port }) => ({ place: `${host}:${port}`, reached: await reach(host, port) }))
  )
  // Tried the same way, so that a virtual Mac that can't reach anything doesn't pass for one that is blocked.
  const internet = await reach('api.github.com', 443)
  // The virtual Mac's own way out, and somewhere else.
  const enough = places.some(({ host }) => host === gateway) && places.some(({ host }) => host !== gateway)
  return { results, internet, enough, safe: enough && internet && results.every(({ reached }) => !reached) }
}

function report({ results, internet, enough, safe }) {
  for (const { place, reached } of results) log(reached ? 'REACHED' : 'blocked', place)
  log(internet ? 'internet works' : 'NO INTERNET')
  if (!enough) log('Too few places on this Mac and its network answered for this to prove anything.')
  log(safe ? 'The network block works.' : 'The network block does NOT work.')
}

export class GitHub {
  constructor(config, token) {
    this.config = config
    this.token = token
    this.seen = new Map()
  }

  async call(method, path, body) {
    const seen = method === 'GET' ? this.seen.get(path) : undefined
    const response = await fetch(`https://api.github.com/${path}`, {
      method,
      signal: AbortSignal.timeout(20_000),
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${this.token}`,
        'user-agent': 'ci-mac',
        // An answer that has not changed does not count against the token's hourly limit.
        ...(seen && { 'if-none-match': seen.etag })
      },
      body: body && JSON.stringify(body)
    })
    if (response.status === 304) return seen.answer
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${(await response.text()).slice(0, 200)}`)
    const answer = response.status === 204 ? undefined : await response.json()
    if (method === 'GET') {
      if (this.seen.size > 500) this.seen.clear()
      this.seen.set(path, { etag: response.headers.get('etag'), answer })
    }
    return answer
  }

  get org() {
    return this.config.repo.split('/')[0]
  }

  async jobs(each) {
    const path = `repos/${this.config.repo}/actions/runs/${each.id}/attempts/${each.run_attempt}/jobs?per_page=100`
    return (await this.call('GET', path)).jobs
  }

  /**
   * What needs a Mac: uploads first, then the oldest. `tries` counts how often this one has tried each, and `stopped`
   * has the labels whose last try it stopped itself, with whether the job had begun. Only those get another: one that
   * ran out of time would again.
   */
  async waiting(tries, stopped = new Map()) {
    const path = `repos/${this.config.repo}/actions/runs?per_page=100&status=`
    const pages = [await this.call('GET', `${path}in_progress`), await this.call('GET', `${path}queued`)]
    const runs = pages.flatMap((page) => page.workflow_runs).filter((each) => isOurs(each, this.config.repo))
    const found = []
    // One can change from queued to in progress between the two requests.
    for (const each of new Map(runs.map((one) => [one.id, one])).values()) {
      const jobs = await this.jobs(each)
      for (const work of Object.keys(WORK)) {
        const label = labelFor(each, work)
        const tried = tries.get(label) ?? 0
        const allowed = work !== 'again' || (stopped.get(labelFor(each)) && !hasFailed(jobs))
        // Stopped before it could promise anything, so the run is still asking. That leaves a try for keeping a promise.
        const unanswered = !tried || (tried < 2 && stopped.has(label))
        if (tried < 3 && (isPromised(jobs, work) || (isAsking(jobs, work) && unanswered && allowed)))
          found.push({ each, work, label })
      }
    }
    return found.sort((a, b) => (b.work === 'upload') - (a.work === 'upload') || a.each.id - b.each.id)
  }

  /** Registers a runner that takes one job with this label, and gives what it needs to start. */
  async register(label) {
    const { runner_groups: groups } = await this.call('GET', `orgs/${this.org}/actions/runner-groups?per_page=100`)
    const group = groups.find(({ name }) => name === this.config.group)
    if (!group) throw new Error(`There is no runner group called ${this.config.group}.`)
    // The group is what keeps strangers' code away, so don't rely on nobody ever having changed it.
    const allowed = `${this.config.repo}/.github/workflows/ios-app.yml@refs/heads/main`
    if (!group.restricted_to_workflows || group.selected_workflows.join() !== allowed)
      throw new Error(`The runner group ${this.config.group} has to be limited to ${allowed}.`)
    return this.call('POST', `orgs/${this.org}/actions/runners/generate-jitconfig`, {
      // GitHub refuses a name it still knows, which a second try would have.
      name: `${this.config.name}-${label}-${Date.now().toString(36)}`,
      runner_group_id: group.id,
      labels: [label]
    })
  }

  async unregister(id) {
    await this.call('DELETE', `orgs/${this.org}/actions/runners/${id}`).catch((error) => {
      if (!error.message.includes(': 404')) log(error.message)
    })
  }

  /** Always a success, because one left pending would hold up a pull request if this program went away. */
  say({ each }, context, description) {
    const status = { state: 'success', context, description }
    return this.call('POST', `repos/${this.config.repo}/statuses/${each.head_sha}`, status)
  }

  /** Tells the waiting run that its Mac is ready. find.sh waits for this. */
  ready(one) {
    return this.say(one, one.label, 'A Mac is ready for this')
  }

  /** Tells it that this Mac has to finish something first. */
  inLine(one) {
    return this.say(one, `${one.label}-line`, 'In line for our Mac')
  }
}

/** Tells runs that they are in line, again and again, so that they notice when this Mac goes away. */
export class Line {
  constructor(github) {
    this.github = github
    this.told = new Map()
  }

  /** `waiting` is what still needs a Mac, and `taken` the label of what this Mac is doing. */
  async update(waiting, taken, now = Date.now()) {
    for (const one of waiting) {
      if (one.label === taken || now - (this.told.get(one.label) ?? 0) < 3 * 60_000) continue
      await this.github.inLine(one)
      this.told.set(one.label, now)
    }
  }
}

async function takeJob(config, github, one, stopped) {
  const { each, work, label } = one
  const copy = new Copy(config, label)
  let runner
  let started = false
  stopped.delete(label)
  try {
    await copy.start()
    const network = await checkNetwork(copy)
    if (!network.safe) {
      report(network)
      throw new Error('Not starting a runner without the network block.')
    }
    const registered = await github.register(label)
    runner = registered.runner

    let said = Promise.resolve()
    /** Ends when the run no longer needs this Mac, or its job has taken longer than it is allowed to. */
    async function unwanted() {
      const until = Date.now() + 10 * 60_000
      // Twice in a row, because its job only appears a moment after the run has stopped asking.
      for (let without = 0; without < 2 && Date.now() < until && !copy.gone;) {
        await sleep(30_000)
        if (started) return sleep(65 * 60_000, 'took too long', { ref: false })
        const jobs = await github.jobs(each).catch((error) => log(error.message))
        if (!jobs) continue
        const here = jobs.some((job) => job.runner_name === runner.name && job.status === 'in_progress')
        without = here || isAsking(jobs, work) || isPromised(jobs, work) ? 0 : without + 1
      }
      return started ? sleep(65 * 60_000, 'took too long', { ref: false }) : 'got no job'
    }
    const finished = copy.exec(
      'read -r ACTIONS_RUNNER_INPUT_JITCONFIG; export ACTIONS_RUNNER_INPUT_JITCONFIG; cd ~/actions-runner && ./run.sh',
      {
        input: `${registered.encoded_jit_config}\n`,
        onLine(line) {
          log(`[${label}]`, line)
          if (line.includes('Listening for Jobs')) said = github.ready(one).catch((error) => log(error.message))
          if (line.includes('Running job')) started = true
        }
      }
    )
    const outcome = await Promise.race([finished, copy.ended, unwanted()])
    await said
    log(`${label} ended (${outcome}). Memory in use peaked at ${copy.peakMB} MB.`)
    await saveDiagnostics(copy, label)
  } finally {
    if (copy.stopped) stopped.set(label, started)
    if (runner) await github.unregister(runner.id)
    await copy.delete()
  }
}

/** GitHub keeps no logs of the runner itself, and the copy is about to go. */
async function saveDiagnostics(copy, label) {
  if (copy.gone) return
  try {
    const { stdout } = await copy.tart(
      'exec',
      copy.name,
      'bash',
      '-c',
      'cd ~/actions-runner/_diag && tail -n 2000 Runner_*.log'
    )
    mkdirSync(LOGS, { recursive: true })
    writeFileSync(join(LOGS, `${label}.log`), stdout)
    const old = readdirSync(LOGS)
      .filter((file) => file.startsWith('ci-mac-'))
      .map((file) => join(LOGS, file))
      .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs)
      .slice(0, -20)
    for (const file of old) rmSync(file)
  } catch (error) {
    log(`Could not save the runner's log: ${error.message}`)
  }
}

/**
 * Keeps to one virtual Mac at a time. Only one program can listen on a port, and macOS frees it however that program
 * ends, so nothing is left behind to clear up.
 */
function lock() {
  return new Promise((done, failed) => {
    const server = createServer()
    server.on('error', () => failed(new Error('ci-mac is already running.')))
    server.listen({ host: '127.0.0.1', port: 47_913, exclusive: true }, done)
  })
}

/** Deletes what a restart or a crash left behind. */
async function cleanUp(config) {
  const leftovers = new Copy(config, '')
  const { stdout } = await leftovers.tart('list', '--quiet', '--source', 'local')
  for (const name of stdout.split('\n').filter((each) => each.startsWith(COPY))) {
    log(`Deleting ${name}, left from before.`)
    const copy = new Copy(config, name.slice(COPY.length))
    await copy.delete()
  }
}

async function serve(config) {
  await lock()
  const github = new GitHub(config, readFileSync(join(HOME, 'token'), 'utf8').trim())
  log(`Waiting for iOS jobs from ${config.repo}.`)
  const line = new Line(github)
  const tries = new Map()
  const stopped = new Map()
  /** The label of what this Mac is doing, and whether it is still busy with it. */
  let taken
  let busy = false
  let clean = false
  let last
  for (;;) {
    try {
      // Also after each job, in case its copy could not be deleted. After a restart, the disk may still be on its way.
      if (!clean && !busy) await cleanUp(config)
      if (!busy) clean = true
      const waiting = existsSync(join(HOME, 'paused')) ? [] : await github.waiting(tries, stopped)
      const next = busy ? undefined : waiting[0]
      if (next) {
        const reason = noRoom(await measure(config), config)
        if (reason && last !== next.label + 'busy') log(`Leaving ${next.label} for now: ${reason}.`)
        if (reason) last = next.label + 'busy'
        else {
          tries.set(next.label, (tries.get(next.label) ?? 0) + 1)
          log(`Taking ${next.label}.`)
          clean = false
          busy = true
          taken = next.label
          // Not waited for, so that what comes in meanwhile hears that it is in line.
          takeJob(config, github, next, stopped)
            .catch(async (error) => {
              log(error.message)
              taken = undefined
              // The run may be one that has to be tried again, and starting a virtual Mac over and over helps nobody.
              await sleep(5 * 60_000)
            })
            .finally(() => {
              busy = false
              taken = undefined
            })
        }
      }
      await line.update(waiting, taken)
    } catch (error) {
      if (error.message !== last) log(error.message)
      last = error.message
    }
    // While it is busy, nothing here is waiting for a quick answer, and the token has an hourly limit.
    await sleep(busy ? 60_000 : 15_000)
  }
}

/** Runs one command in a fresh copy, with the folder it is run from, and GitHub not involved. */
async function tryOut(config, folder, script, open) {
  const reason = noRoom(await measure(config), config)
  if (reason) throw new Error(`No room: ${reason}.`)
  const copy = new Copy(config, 'try')
  const began = Date.now()
  try {
    await copy.start({ open })
    log(`Started in ${Math.round((Date.now() - began) / 1000)} seconds.`)
    const source = execFileSync('git', ['-C', folder, 'archive', 'HEAD'], { maxBuffer: 1024 ** 3 })
    // Unpacking straight from the pipe breaks it, because tar reads slower than tart sends.
    const unpack = 'cat > ~/src.tar && mkdir -p ~/src && tar xf ~/src.tar -C ~/src'
    // Tart 2.43 sometimes drops the connection while it sends this much. The few KB that a job gets arrive every time.
    for (let tries = 1; await copy.exec(unpack, { input: source, onLine: (line) => log(line) }); tries++)
      if (tries === 5 || copy.gone) throw new Error('Could not copy the source into the virtual Mac.')
    const code = await copy.exec(`cd ~/src\n${readFileSync(script, 'utf8')}`, { onLine: (line) => console.log(line) })
    log(
      `Ended with ${code} after ${Math.round((Date.now() - began) / 1000)} seconds. Memory peaked at ${copy.peakMB} MB.`
    )
    process.exitCode = code || (copy.gone ? 1 : 0)
  } finally {
    await copy.delete()
  }
}

async function check(config, open) {
  const reason = noRoom(await measure(config), config)
  if (reason) throw new Error(`No room: ${reason}.`)
  const copy = new Copy(config, 'check')
  try {
    await copy.start({ open })
    const network = await checkNetwork(copy)
    report(network)
    process.exitCode = network.safe ? 0 : 1
  } finally {
    await copy.delete()
  }
}

/** Starts this program now and whenever you log in, from its own copy, so that changes to a checkout don't reach it. */
function install() {
  const program = join(homedir(), '.local/share/ci-mac/ci-mac.mjs')
  mkdirSync(join(program, '..'), { recursive: true })
  mkdirSync(LOGS, { recursive: true })
  if (fileURLToPath(import.meta.url) !== program) copyFileSync(fileURLToPath(import.meta.url), program)
  const strings = [process.execPath, program, 'serve'].map((each) => `<string>${each}</string>`).join('')
  writeFileSync(
    PLIST,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${SERVICE}</string>
<key>ProgramArguments</key><array>${strings}</array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ExitTimeOut</key><integer>60</integer>
<key>StandardOutPath</key><string>${LOGS}/service.log</string>
<key>StandardErrorPath</key><string>${LOGS}/service.log</string>
</dict></plist>
`
  )
  stop()
  execFileSync('/bin/launchctl', ['bootstrap', `gui/${process.getuid()}`, PLIST])
  log(`Running. It writes to ${LOGS}/service.log.`)
}

function stop() {
  try {
    execFileSync('/bin/launchctl', ['bootout', `gui/${process.getuid()}/${SERVICE}`], { stdio: 'ignore' })
  } catch {
    // It was not running.
  }
}

function uninstall() {
  stop()
  rmSync(PLIST, { force: true })
}

async function main([command, ...rest]) {
  const config = readConfig()
  const open = rest.includes('--without-network-block')
  const args = rest.filter((each) => !each.startsWith('--'))
  if (command === 'serve') return serve(config)
  if (command === 'install') return install()
  if (command === 'uninstall') return uninstall()
  if (command === 'room') {
    const now = await measure(config)
    return console.log(JSON.stringify(now), noRoom(now, config) ?? 'There is room.')
  }
  if (!['check', 'try'].includes(command))
    throw new Error('Use install, uninstall, serve, check, room, or try <folder> <script>.')
  await lock()
  await cleanUp(config)
  if (command === 'check') return check(config, open)
  return tryOut(config, resolve(args[0]), resolve(args[1]), open)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, async () => {
      await current?.delete().catch(() => {})
      process.exit(1)
    })
  main(process.argv.slice(2)).then(
    () => process.exit(),
    (error) => {
      log(error.message)
      process.exit(1)
    }
  )
}
