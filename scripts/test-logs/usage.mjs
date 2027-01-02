// Measures the processor time and memory of processes, by kind.
import { execFile, execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import { promisify } from 'node:util'

/**
 * @typedef {object} Process
 * @property {number} pid
 * @property {number} parent
 * @property {string} id The process, even after another has taken its number
 * @property {number} own Seconds of processor time it has used
 * @property {number} ended Seconds its children used that have ended. Only Linux says.
 * @property {number} memory Bytes
 * @property {string} command
 */

const linux = process.platform === 'linux'
const unit = (name) => (linux ? Number(execFileSync('getconf', [name], { encoding: 'utf8' })) : 0)
const TICKS = unit('CLK_TCK')
const PAGE = unit('PAGESIZE')

/** Reads one process from Linux's list, or nothing if it has just ended. */
function read(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    const command = readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ')
    // The name is in brackets and can hold spaces and brackets itself.
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
    const [user, system, endedUser, endedSystem] = fields.slice(11, 15).map(Number)
    return {
      pid: Number(pid),
      parent: Number(fields[1]),
      id: `${pid}-${fields[19]}`,
      own: (user + system) / TICKS,
      ended: (endedUser + endedSystem) / TICKS,
      memory: Number(fields[21]) * PAGE,
      command
    }
  } catch {
    return undefined
  }
}

/** The seconds in a time from `ps`, such as 1-02:03:04.56 or 3:04.56. */
export function seconds(time) {
  const [clock, days = 0] = time.split('-').reverse()
  return clock.split(':').reduce((total, part) => total * 60 + Number(part), 0) + Number(days) * 86_400
}

/** @returns {Promise<Process[]>} */
export async function processes() {
  if (linux)
    return readdirSync('/proc')
      .filter((name) => /^\d+$/.test(name))
      .map(read)
      .filter((found) => found !== undefined)
  const { stdout } = await promisify(execFile)('ps', ['-axo', 'pid=,ppid=,time=,rss=,command='], {
    maxBuffer: 1024 ** 3
  })
  return stdout
    .trimEnd()
    .split('\n')
    .map((line) => {
      const [, pid, parent, time, memory, command] = line.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.*)$/)
      const numbers = { pid: Number(pid), parent: Number(parent), own: seconds(time), memory: Number(memory) * 1024 }
      return { ...numbers, id: pid, ended: 0, command }
    })
}

/** What the whole machine has used: seconds of processor time since it started, and bytes of memory now. */
export function machine() {
  const busy = os.cpus().reduce((total, { times }) => total + times.user + times.nice + times.sys + times.irq, 0)
  return { cpu: busy / 1000, memory: os.totalmem() - process.availableMemory() }
}

/** What the machine is. TEST_LOGS_MACHINE is written in place of that, for one whose details aren't for everyone. */
export const computer = () =>
  process.env.TEST_LOGS_MACHINE
    ? { processor: process.env.TEST_LOGS_MACHINE }
    : {
        processor: os.cpus()[0]?.model ?? 'unknown',
        processors: os.cpus().length,
        memory: os.totalmem(),
        system: `${os.platform()} ${os.arch()}`
      }

/**
 * Adds up processor time by kind, including that of processes that end between two looks where Linux passes it on to
 * their parent. The first look is where it starts, so time from before that isn't counted.
 */
export class Usage {
  #hasLooked = false
  /** @type {Map<string, Process & { kind: string, group?: number }>} */
  #last = new Map()
  /** Time already counted for children that ended, which their parent is about to report as its own. */
  #counted = new Map()
  /** Seconds by kind, for everything (under `undefined`) and for each group. */
  #totals = new Map([[undefined, {}]])
  #memory = new Map()
  #options

  /**
   * @param {object} options
   * @param {[string, RegExp][]} options.kinds Kinds and the commands that are one. A process that matches none is of its parent's kind.
   * @param {string} [options.group] The kind that starts a group, which holds everything it starts
   * @param {number} [options.root] Counts only this process and what it starts
   * @param {string} [options.otherwise] The kind of a process that matches none and has no parent here
   */
  constructor(options) {
    this.#options = options
  }

  /** @param {Process[]} found */
  add(found) {
    const { kinds, group, root, otherwise = 'other' } = this.#options
    const byPid = new Map(found.map((one) => [one.pid, one]))
    const placed = new Map()
    // One that is ending no longer shows its command: nothing on Linux, and its name in brackets on a Mac.
    const commandOf = (one) => (/^(\(.*\))?\s*$/.test(one.command) && this.#last.get(one.id)?.command) || one.command
    const place = (one) => {
      if (placed.has(one.pid)) return placed.get(one.pid)
      // Stops at a process that is its own parent.
      placed.set(one.pid, undefined)
      const parent = byPid.get(one.parent)
      const above = one.pid !== root && parent ? place(parent) : undefined
      if (root && one.pid !== root && !above) return undefined
      const kind = kinds.find(([, pattern]) => pattern.test(commandOf(one)))?.[0] ?? above?.kind ?? otherwise
      const where = { kind, group: kind === group ? one.pid : above?.group }
      placed.set(one.pid, where)
      return where
    }
    const now = new Map()
    for (const one of found) {
      const where = place(one)
      if (where) now.set(one.id, { ...one, command: commandOf(one), ...where })
    }
    const lastByPid = new Map([...this.#last.values()].map((one) => [one.pid, one]))
    for (const [id, gone] of this.#last)
      if (!now.has(id)) {
        const known = gone.own + gone.ended + (this.#counted.get(id) ?? 0)
        this.#counted.delete(id)
        // Its parent can have ended too, and then what started that one reports the time of both.
        let above = gone.parent
        while (!byPid.has(above) && lastByPid.has(above)) above = lastByPid.get(above).parent
        // One that outlived its parent isn't among these processes anymore, but nobody reports it yet.
        const heir = byPid.get(gone.pid)?.id !== id && byPid.get(above)?.id
        if (heir) this.#counted.set(heir, (this.#counted.get(heir) ?? 0) + known)
      }
    this.#memory = new Map([[undefined, {}]])
    for (const [id, one] of now) {
      const before = this.#last.get(id) ?? (this.#hasLooked ? undefined : one)
      const ended = one.ended - (before?.ended ?? 0)
      const known = Math.min(ended, this.#counted.get(id) ?? 0)
      if (known) this.#counted.set(id, this.#counted.get(id) - known)
      // A process that is just starting is still a copy of its parent, whose memory would count twice.
      const isStarting = !before && [byPid.get(one.parent)?.command, ''].includes(one.command.replace(/^\(.*\)$/, ''))
      const used = Math.max(0, one.own - (before?.own ?? 0)) + ended - known
      for (const key of new Set([undefined, one.group])) {
        const total = this.#totals.get(key) ?? {}
        this.#totals.set(key, { ...total, [one.kind]: (total[one.kind] ?? 0) + used })
        const memory = this.#memory.get(key) ?? {}
        this.#memory.set(key, { ...memory, [one.kind]: (memory[one.kind] ?? 0) + (isStarting ? 0 : one.memory) })
      }
    }
    this.#last = now
    this.#hasLooked = true
  }

  /** Seconds and bytes by kind, for everything or for one group. */
  of(group) {
    return { cpu: this.#totals.get(group) ?? {}, memory: this.#memory.get(group) ?? {} }
  }

  /** The groups that are running. */
  get groups() {
    return [...this.#memory.keys()].filter((group) => group !== undefined)
  }
}

export const sum = (numbers) => Object.values(numbers).reduce((total, number) => total + number, 0)

/** What each kind used between two totals. */
export const between = (before, after) =>
  Object.fromEntries(Object.entries(after).map(([kind, total]) => [kind, total - (before[kind] ?? 0)]))
