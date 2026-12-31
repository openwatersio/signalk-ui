// Writes the logs of one run of a test suite, in test-logs/<suite>:
//
//   run.json          the run: its result, time, use and machine
//   tests.jsonl       a line for each test, written as it ends
//   resources.jsonl   a line for each second, with what each kind of process used
//
// CI uploads them, and anyone can read them there, so they never hold a command, a setting or an error's text.
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { between, computer, machine, processes, sum, Usage } from './usage.mjs'

const round = (number, digits = 2) => Number(number.toFixed(digits))
const MB = 1024 ** 2
const each = (numbers, change) =>
  Object.fromEntries(Object.entries(numbers).map(([kind, number]) => [kind, change(number)]))

export const duration = (seconds) =>
  seconds < 60 ? `${round(seconds, 1)}s` : `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`

/** Text that a table on GitHub shows as it is. */
const cell = (text) => text.replace(/[\\`*_[\]<>|&#@]/g, (character) => `&#${character.charCodeAt(0)};`)

/** For a test that had the machine to itself, so all that was used while it ran was for it. */
export const ALL = 'all'

export class Log {
  #folder
  #run
  #usage
  #began = Date.now()
  #line
  #peak = { machine: 0 }
  #tests = []
  /** What each group had used at each look, to work out what one test used. */
  #looks = new Map()
  #looking = Promise.resolve()
  #timer
  #problem

  /**
   * @param {string} suite The folder's name
   * @param {object} options Which processes to measure. See {@link Usage}.
   */
  constructor(suite, options) {
    this.#folder = `test-logs/${suite}`
    this.#usage = new Usage(options)
    this.#run = {
      suite,
      commit: process.env.GITHUB_SHA,
      began: new Date(this.#began).toISOString(),
      result: 'unfinished',
      machine: computer()
    }
  }

  start(about = {}) {
    Object.assign(this.#run, about)
    rmSync(this.#folder, { recursive: true, force: true })
    mkdirSync(this.#folder, { recursive: true })
    this.#save()
    this.#line = { time: performance.now(), cpu: {}, machine: machine().cpu }
    this.#began = Date.now()
    this.look(true)
    this.#timer = setInterval(() => this.look(true), 1000)
  }

  #save = () => writeFileSync(`${this.#folder}/run.json`, `${JSON.stringify(this.#run, null, 2)}\n`)
  #append = (file, value) => appendFileSync(`${this.#folder}/${file}.jsonl`, `${JSON.stringify(value)}\n`)

  /** A run never fails because its logs did. */
  #queue() {
    this.#looking = this.#looking.catch((error) => {
      this.#problem ??= error
    })
    return this.#looking
  }

  /** Measures now, and writes a line about it if asked to. */
  look(write = false) {
    this.#looking = this.#looking.then(async () => {
      const time = Date.now()
      this.#usage.add(await processes())
      const all = machine()
      for (const group of [ALL, ...this.#usage.groups]) {
        const { cpu, memory } = this.#usage.of(group === ALL ? undefined : group)
        const looks = this.#looks.get(group) ?? []
        // A simulator's hundreds of processes share most of their memory, so only the machine knows how much that is.
        looks.push({ time, cpu, memory: group === ALL ? all.memory : sum(memory) })
        this.#looks.set(group, looks)
      }
      const { cpu, memory } = this.#usage.of()
      this.#peak.machine = Math.max(this.#peak.machine, all.memory)
      for (const [kind, bytes] of Object.entries(memory)) this.#peak[kind] = Math.max(this.#peak[kind] ?? 0, bytes)
      if (!write) return
      this.#append('resources', {
        time: round((time - this.#began) / 1000),
        cpu: each(between(this.#line.cpu, cpu), round),
        memory: each(memory, (bytes) => Math.round(bytes / MB)),
        machine: { cpu: round(all.cpu - this.#line.machine), memory: Math.round(all.memory / MB) }
      })
      this.#line = { ...this.#line, cpu, machine: all.cpu }
    })
    return this.#queue()
  }

  /** What a group used between two times, in milliseconds since 1970. */
  #used(group, from, to) {
    const looks = this.#looks.get(group)
    if (!looks) return undefined
    const at = (time) => {
      const next = looks.findIndex((look) => look.time >= time)
      if (next === -1) return looks.at(-1).cpu
      if (next === 0) return looks[0].cpu
      const [before, after] = looks.slice(next - 1, next + 1)
      const part = (time - before.time) / (after.time - before.time)
      return Object.fromEntries(
        Object.entries(after.cpu).map(([kind, total]) => {
          const had = before.cpu[kind] ?? 0
          return [kind, had + (total - had) * part]
        })
      )
    }
    const during = looks.filter(({ time }, index) => time >= from && (time <= to || looks[index - 1]?.time < to))
    return {
      cpu: each(between(at(from), at(to)), round),
      memory: Math.round(Math.max(0, ...during.map(({ memory }) => memory)) / MB)
    }
  }

  /**
   * Adds a test that has just ended. What it used is counted from its end back, because its time leaves out the server
   * that a worker starts before its first test.
   * @param {object} test
   * @param {Date} [began]
   * @param {number | typeof ALL} [group] The process that ran it, if only that one and what it started were for this test
   */
  test(test, began, group) {
    const ended = Date.now()
    const line = () => {
      const { steps, ...about } = test
      const start = began && round((began.getTime() - this.#began) / 1000)
      const used = group && this.#used(group, ended - test.seconds * 1000, ended)
      this.#tests.push(about)
      this.#append('tests', { ...about, start, ...used, steps })
    }
    if (!group) return line()
    this.look()
    this.#looking = this.#looking.then(line)
    this.#queue()
  }

  /**
   * Finishes the files.
   * @param {string} result
   * @param {string} title
   * @param {string} [summary] A file to add a summary of the run to, such as the one GitHub shows on the run's page
   */
  async end(result, title, summary) {
    // Whatever comes before the tests can fail too.
    if (!this.#line) this.start()
    clearInterval(this.#timer)
    const time = (Date.now() - this.#began) / 1000
    await this.look(true)
    if (this.#problem) console.warn(`The test logs are incomplete: ${this.#problem.message}`)
    const { cpu } = this.#usage.of()
    const { machine: used, ...peak } = this.#peak
    Object.assign(this.#run, {
      result,
      seconds: round(time),
      tests: this.#tests.length,
      cpu: each(cpu, round),
      peakMemory: each({ ...peak, machine: used }, (bytes) => Math.round(bytes / MB))
    })
    this.#save()
    if (summary) appendFileSync(summary, this.#summary(title))
  }

  #summary(title) {
    const { result, seconds, cpu, peakMemory, machine: on } = this.#run
    const slowest = this.#tests.toSorted((a, b) => b.seconds - a.seconds).slice(0, 10)
    const total = this.#tests.reduce((all, test) => all + test.seconds, 0)
    const kinds = Object.keys(cpu).toSorted((a, b) => cpu[b] - cpu[a])
    return [
      `### ${title}: ${result} in ${duration(seconds)}`,
      '',
      `${this.#tests.length} tests took ${duration(total)} in all, on ${on.processors ? `${on.processors} × ` : ''}${cell(on.processor)}.`,
      '',
      '| Process | Processor time | Most memory |',
      '| --- | ---: | ---: |',
      ...kinds.map((kind) => `| ${kind} | ${duration(cpu[kind])} | ${peakMemory[kind]} MB |`),
      `| The whole machine | | ${peakMemory.machine} MB |`,
      '',
      '| Slowest tests | Time |',
      '| --- | ---: |',
      ...slowest.map((test) => `| ${cell(test.title)} | ${duration(test.seconds)} |`),
      '',
      ''
    ].join('\n')
  }
}
