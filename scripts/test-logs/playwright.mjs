// Writes the logs of the browser tests. See log.mjs.
import path from 'node:path'
import { Log } from './log.mjs'

/** The page that the tests get is served by the process that runs them, so it counts as `tests`. */
const KINDS = [
  ['tests', /workerProcessEntry/],
  ['Signal K', /scripts\/server\.mjs/],
  ['browser', /ms-playwright|headless.shell|chrom(e|ium)\b/i]
]

const round = (milliseconds) => Math.round(milliseconds) / 1000

/** Every step and the ones inside it, with how deep each is. */
const flat = (steps, depth = 0) =>
  steps.flatMap(({ title, category, duration, location, steps: inside }) => [
    {
      // Without what a test typed or opened.
      title: category === 'pw:api' ? title.replace(/\s*["'`].*$/s, '') : title.slice(0, 120),
      category,
      seconds: round(duration),
      depth,
      at: location && `${path.basename(location.file)}:${location.line}`
    },
    ...flat(inside, depth + 1)
  ])

/** @implements {import('@playwright/test/reporter').Reporter} */
export default class {
  #log = new Log('browser', { root: process.pid, group: 'tests', otherwise: 'Playwright', kinds: KINDS })

  // Naming the tests isn't a run.
  #isRun = !process.argv.includes('--list')
  #summary

  /** @param {{ summary?: string }} [options] See {@link Log.end}. */
  constructor({ summary } = {}) {
    this.#summary = summary
  }

  printsToStdio = () => false

  onBegin(config) {
    if (!this.#isRun) return
    // Building the UI and preparing the servers came first.
    this.#log.start({ workers: config.workers, setup: Math.round(process.uptime()) })
  }

  onTestEnd(test, result) {
    const [, project, file, ...names] = test.titlePath()
    // Left by test/server.ts.
    const note = result.annotations.find(({ type }) => type === 'process')
    this.#log.test(
      {
        title: names.join(' › '),
        file,
        line: test.location.line,
        project,
        result: result.status,
        retry: result.retry,
        worker: result.parallelIndex,
        seconds: round(result.duration),
        steps: flat(result.steps)
      },
      result.startTime,
      note && Number(note.description)
    )
  }

  onEnd = ({ status }) => (this.#isRun ? this.#log.end(status, 'Browser tests', this.#summary) : undefined)
}
